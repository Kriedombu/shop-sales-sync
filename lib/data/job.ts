// SC-4 작업 상세 서랍 · SC-4.1 사건 줄 쪽의 읽기(docs/spec/screens.md SC-4 · 먼저 순서 8 · 8-E)
// - 작업 머리 · 재개 지점 · 단계별 진행(REQ-38) · 페이지별 결과 · 같은 실행의 작업들(서랍 안 고르기)
// - 사건 줄: 추적 칸 아홉(발생 시각 · 요청 ID · 고객사 ID · 작업 ID · 임대 번호 · 사건 · 오류 유형 · 재시도 · 복구 시각) — 오래된 것이 위
// - 데이터 접근 층은 고객사 인자를 받지 않고 세션의 DB만 쓴다 — 다른 고객사의 작업 ID는 「없음」(E14)
import type { Session } from "../auth/session-core"
import { MAX_ATTEMPTS } from "../collect/config.mjs"
import { BRAND_NAME } from "../db/brand.mjs"
import { isUuid } from "../ops/common"

export const EVENTS_PAGE_SIZE = 50

export type JobStatus =
  "queued" | "running" | "retry_wait" | "done" | "failed_final" | "cancelled"

export type StepState = "todo" | "now" | "done" | "error"

export type JobDetail = {
  id: string
  triggerId: string | null
  /** 실행을 넣은 요청 ID(「깨웠다」 기록) */
  requestId: string | null
  kind: string
  status: JobStatus
  source: string
  sourceCode: string
  brand: string
  accountId: string
  windowFrom: string
  windowTo: string
  attempts: number
  maxAttempts: number
  /** 앞서 끝내 실패한 횟수 · 마지막 오류 꼴 — 다시 돌리기 · 다시 연결이 attempts를 0으로 되살려도 사건 줄에 남은 것(R-343) */
  pastFinal: { n: number; lastError: string | null }
  leaseNo: number
  nextRunAt: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  pagesDone: number
  fetched: number
  inserted: number
  deduped: number
  lastError: string | null
  cursor: Record<string, unknown>
  cancelRequested: boolean
  acked: { by: string; at: string } | null
  steps: { id: "auth" | "fetch" | "merge"; state: StepState }[]
  pages: {
    n: number
    fetched: number
    inserted: number
    deduped: number
    at: string
    error: string | null
    /** 이 페이지에서 넘어간 일(인증 갱신 · 일부 구간 · 커서 만료 · 요청 안 재시도 등) */
    notes: string[]
  }[]
  /** 같은 실행의 작업(곳 · 브랜드 · 상태) — 서랍에서 옮겨 보기 */
  siblings: { id: string; where: string; status: JobStatus }[]
}

/** 단계별 진행(REQ-38): 인증 → 가져오기 → 정리 · 집계. 실패는 받은 페이지가 없으면 인증, 있으면 가져오기에서 */
export function stepsOf(
  status: JobStatus,
  pagesDone: number,
): JobDetail["steps"] {
  const s = (a: StepState, b: StepState, c: StepState) => [
    { id: "auth" as const, state: a },
    { id: "fetch" as const, state: b },
    { id: "merge" as const, state: c },
  ]
  switch (status) {
    case "queued":
      return s("todo", "todo", "todo")
    case "running":
      return pagesDone === 0
        ? s("now", "todo", "todo")
        : s("done", "now", "todo")
    case "done":
      return s("done", "done", "done")
    case "retry_wait":
    case "failed_final":
    case "cancelled":
      return pagesDone === 0
        ? s("error", "todo", "todo")
        : s("done", "error", "todo")
  }
}

type JobRaw = {
  id: string
  trigger_id: string | null
  request_id: string | null
  kind: string
  status: JobStatus
  source: string
  source_code: string
  brand: string
  account_id: string
  window_from: Date
  window_to: Date
  attempts: number
  lease_no: number
  next_run_at: Date
  created_at: Date
  started_at: Date | null
  finished_at: Date | null
  pages_done: number
  fetched: number
  inserted: number
  deduped: number
  last_error_type: string | null
  cursor: Record<string, unknown> | null
  cancel_requested_at: Date | null
  acked_at: Date | null
  acked_by: string | null
}

const iso = (d: Date | null) => (d ? d.toISOString() : null)

export async function getJobDetail(
  s: Pick<Session, "db">,
  id: string,
): Promise<JobDetail | null> {
  if (!isUuid(id)) return null
  const [j] = await s.db.$queryRawUnsafe<JobRaw[]>(
    `SELECT j.id::text, j.trigger_id::text, t.request_id, j.kind::text, j.status::text AS status,
       s.display_name AS source, s.code AS source_code, ${BRAND_NAME} AS brand, j.account_id::text,
       j.window_from, j.window_to, j.attempts, j.lease_no, j.next_run_at, j.created_at, j.started_at, j.finished_at,
       j.pages_done, j.fetched, j.inserted, j.deduped, j.last_error_type, j.cursor, j.cancel_requested_at,
       j.acked_at, ao.display_name AS acked_by
     FROM collect_job j
     JOIN source_account a ON a.id = j.account_id
     JOIN source s ON s.code = a.source_code
     LEFT JOIN brand b ON b.id = a.brand_id
     LEFT JOIN trigger_log t ON t.id = j.trigger_id
     LEFT JOIN operator ao ON ao.id = j.acked_by
     WHERE j.id = $1::uuid`,
    id,
  )
  if (!j) return null
  const pages = await s.db.$queryRawUnsafe<
    {
      type: string
      at: Date
      err: string | null
      fetched: number | null
      inserted: number | null
      deduped: number | null
      notes: string[] | null
    }[]
  >(
    `SELECT type::text, occurred_at AS at, error_type AS err,
       (detail->>'fetched')::int AS fetched, (detail->>'inserted')::int AS inserted, (detail->>'deduped')::int AS deduped,
       detail->'notes' AS notes
     FROM job_event WHERE job_id = $1::uuid AND type IN ('page_done', 'retry_scheduled', 'failed_final')
     ORDER BY occurred_at, id`,
    id,
  )
  const siblings = j.trigger_id
    ? await s.db.$queryRawUnsafe<
        { id: string; source: string; brand: string; status: JobStatus }[]
      >(
        `SELECT j.id::text, s.display_name AS source, ${BRAND_NAME} AS brand, j.status::text AS status
         FROM collect_job j
         JOIN source_account a ON a.id = j.account_id
         JOIN source s ON s.code = a.source_code
         LEFT JOIN brand b ON b.id = a.brand_id
         WHERE j.trigger_id = $1::uuid ORDER BY s.code, b.id`,
        j.trigger_id,
      )
    : []
  let n = 0
  return {
    id: j.id,
    triggerId: j.trigger_id,
    requestId: j.request_id,
    kind: j.kind,
    status: j.status,
    source: j.source,
    sourceCode: j.source_code,
    brand: j.brand,
    accountId: j.account_id,
    windowFrom: j.window_from.toISOString(),
    windowTo: j.window_to.toISOString(),
    attempts: j.attempts,
    maxAttempts: MAX_ATTEMPTS,
    pastFinal: {
      n: pages.filter((p) => p.type === "failed_final").length,
      lastError: pages.findLast((p) => p.type === "failed_final")?.err ?? null,
    },
    leaseNo: j.lease_no,
    nextRunAt: j.status === "retry_wait" ? iso(j.next_run_at) : null,
    createdAt: j.created_at.toISOString(),
    startedAt: iso(j.started_at),
    finishedAt: iso(j.finished_at),
    pagesDone: j.pages_done,
    fetched: j.fetched,
    inserted: j.inserted,
    deduped: j.deduped,
    lastError: j.last_error_type,
    cursor: j.cursor ?? {},
    cancelRequested: j.cancel_requested_at !== null,
    acked: j.acked_at
      ? { by: j.acked_by ?? "", at: j.acked_at.toISOString() }
      : null,
    steps: stepsOf(j.status, j.pages_done),
    // 페이지마다 한 줄 + 실패(재시도 예약 · 끝내 실패)는 그 다음 페이지 번호로 한 줄
    pages: pages.map((p) =>
      p.type === "page_done"
        ? {
            n: ++n,
            fetched: p.fetched ?? 0,
            inserted: p.inserted ?? 0,
            deduped: p.deduped ?? 0,
            at: p.at.toISOString(),
            error: null,
            notes: Array.isArray(p.notes) ? p.notes : [],
          }
        : {
            n: n + 1,
            fetched: 0,
            inserted: 0,
            deduped: 0,
            at: p.at.toISOString(),
            error: p.err ?? p.type,
            notes: [],
          },
    ),
    siblings: siblings.map((x) => ({
      id: x.id,
      where: `${x.source} · ${x.brand}`,
      status: x.status,
    })),
  }
}

export const EVENT_GROUPS = ["fail", "retry", "page", "people"] as const
export type EventGroup = (typeof EVENT_GROUPS)[number]

/** 사건 종류 묶음(SC-4.1 거르기) */
export const EVENT_GROUP_TYPES: Record<EventGroup, string[]> = {
  fail: [
    "failed_final",
    "stale_write_rejected",
    "lease_expired",
    "conflict",
    "possible_gap",
    "auto_paused",
  ],
  retry: ["retry_scheduled", "yielded", "recovered", "rerun"],
  page: ["claimed", "page_done", "file_rows", "done"],
  people: ["cancel_requested", "cancelled", "rerun", "acked"],
}

export type EventFilter = {
  page: number
  group: EventGroup | "all"
  /** 오류 유형(정확히) */
  error: string
  /** 요청 ID(정확히) */
  q: string
}

const one = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? ""

export function eventFilterOf(
  sp: Record<string, string | string[] | undefined>,
): EventFilter {
  const n = Number(one(sp.page))
  const g = one(sp.group)
  return {
    page: Number.isInteger(n) && n > 1 ? n : 1,
    group: (EVENT_GROUPS as readonly string[]).includes(g)
      ? (g as EventGroup)
      : "all",
    error: one(sp.error).trim().slice(0, 40),
    q: one(sp.q).trim().slice(0, 80),
  }
}

export function eventSearch(f: Partial<EventFilter>) {
  const p = new URLSearchParams()
  if (f.group && f.group !== "all") p.set("group", f.group)
  if (f.error) p.set("error", f.error)
  if (f.q) p.set("q", f.q)
  if (f.page && f.page > 1) p.set("page", String(f.page))
  const s = p.toString()
  return s ? `?${s}` : ""
}

export type EventRow = {
  id: string
  at: string
  requestId: string
  tenant: string
  jobId: string
  leaseNo: number
  type: string
  errorType: string | null
  attempts: number
  recoveredAt: string | null
  detail: Record<string, unknown>
}

export type EventsPage = {
  rows: EventRow[]
  total: number
  page: number
  filter: EventFilter
  /** 이 작업에 남은 오류 유형(거르기 고르기 항목) */
  errors: string[]
}

const WHERE = `job_id = $1::uuid
  AND ($2::text[] IS NULL OR type::text = ANY($2::text[]))
  AND ($3 = '' OR error_type = $3)
  AND ($4 = '' OR request_id = $4)`

/** 사건 줄 — 한 쪽 50줄 · 오래된 것이 위(한 실행 로그 꼴) */
export async function listEvents(
  s: Pick<Session, "db">,
  jobId: string,
  filter: EventFilter,
): Promise<EventsPage> {
  const types = filter.group === "all" ? null : EVENT_GROUP_TYPES[filter.group]
  const args = [jobId, types, filter.error, filter.q] as const
  const [c] = await s.db.$queryRawUnsafe<{ n: number }[]>(
    `SELECT count(*)::int AS n FROM job_event WHERE ${WHERE}`,
    ...args,
  )
  const total = c?.n ?? 0
  const last = Math.max(1, Math.ceil(total / EVENTS_PAGE_SIZE))
  const page = Math.min(filter.page, last)
  const rows = await s.db.$queryRawUnsafe<
    {
      id: string
      at: Date
      request_id: string
      tenant: string
      job_id: string
      lease_no: number
      type: string
      error_type: string | null
      attempts: number
      recovered_at: Date | null
      detail: Record<string, unknown> | null
    }[]
  >(
    `SELECT id::text, occurred_at AS at, request_id, tenant, job_id::text, lease_no, type::text, error_type,
       attempts, recovered_at, detail
     FROM job_event WHERE ${WHERE}
     ORDER BY occurred_at, id LIMIT ${EVENTS_PAGE_SIZE} OFFSET $5`,
    ...args,
    (page - 1) * EVENTS_PAGE_SIZE,
  )
  const errs = await s.db.$queryRawUnsafe<{ e: string }[]>(
    `SELECT DISTINCT error_type AS e FROM job_event WHERE job_id = $1::uuid AND error_type IS NOT NULL ORDER BY 1`,
    jobId,
  )
  return {
    rows: rows.map((r) => ({
      id: r.id,
      at: r.at.toISOString(),
      requestId: r.request_id,
      tenant: r.tenant,
      jobId: r.job_id,
      leaseNo: r.lease_no,
      type: r.type,
      errorType: r.error_type,
      attempts: r.attempts,
      recoveredAt: iso(r.recovered_at),
      detail: r.detail ?? {},
    })),
    total,
    page,
    filter: { ...filter, page },
    errors: errs.map((x) => x.e),
  }
}

/** 내려받기(결정 8-5 ①) — 같은 거르기의 모든 줄(쪽 나눔 없음) */
export async function allEvents(
  s: Pick<Session, "db">,
  jobId: string,
  filter: Omit<EventFilter, "page">,
): Promise<EventRow[]> {
  const first = await listEvents(s, jobId, { ...filter, page: 1 })
  if (first.total <= EVENTS_PAGE_SIZE) return first.rows
  const out = [...first.rows]
  for (let p = 2; out.length < first.total; p++)
    out.push(...(await listEvents(s, jobId, { ...filter, page: p })).rows)
  return out
}
