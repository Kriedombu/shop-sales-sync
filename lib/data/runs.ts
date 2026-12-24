// SC-3 수집 로그의 실행 목록 · 오늘 실행 막대 · 머리 경고(docs/spec/screens.md SC-3 · 먼저 순서 8)
// - 실행 줄 = 작업을 넣은 「깨웠다」 기록(trigger_log) 하나와 그 작업들(collect_job)의 합. 다시 돌리기는 원래 실행의
//   작업을 되살리므로 따로 실행 줄을 만들지 않고 사람 행동 줄로 보인다(REQ-46)
// - 사람 행동 줄 = operator_action 가운데 수집 · 연결에 닿는 것(누가 · 언제 · 무엇). 계기 거르기 「사람 행동」으로 모아 본다
// - 데이터 접근 층은 고객사 인자를 받지 않고 세션의 DB만 쓴다 — 다른 고객사의 줄은 내 DB에 없다(E14)
// - 화면 · 내려받기가 같은 함수를 쓴다(결정 8-5 ① — 화면 표와 파일이 어긋나지 않게)
import { dateTimeText } from "kriedombu-ui"
import { addDays, isDay, kstDay, kstStart } from "../collect/time.mjs"
import { FAULT_SOURCES } from "../faults/catalog.mjs"
import { BRAND_NAME } from "../db/brand.mjs"
import type { Session } from "../auth/session-core"
import { IN_FLIGHT_MS } from "./jobs"

export const RUNS_PAGE_SIZE = 20

export const RUN_TRIGGERS = [
  "cron",
  "manual",
  "recollect",
  "resync",
  "file",
  "action",
] as const
export type RunTrigger = (typeof RUN_TRIGGERS)[number]

export const RUN_STATES = [
  "running",
  "wait",
  "ok",
  "partial",
  "fail",
  "cancelled",
  "later",
  "none",
] as const
export type RunState = (typeof RUN_STATES)[number]

/** 사람 행동 줄로 보이는 기록 종류(수집 · 연결에 닿는 것). 수집을 넣은 기록(collect.*)은 그 실행 줄의 계기로 보인다 */
export const ACTION_KINDS = [
  "job.rerun",
  "job.ack",
  "check.ack",
  "run.cancel",
  "source.pause",
  "source.resume",
  "source.threshold",
  "source.reconnect",
  "source.connect",
  "source.auto_paused",
  "source.secret",
  "file.upload",
  "file.rows",
  "fault.set",
  "fault.clear",
] as const
export type ActionKind = (typeof ACTION_KINDS)[number]

export type RunFilter = {
  page: number
  trigger: RunTrigger | "all"
  status: RunState | "all"
  /** 실행 ID 앞부분 · 요청 ID */
  q: string
  /** 뒤 순서 14(운영 지표에서 걸어 옴): 그 곳의 작업이 든 실행만 — "" 전체 */
  source: string
  /** 끝내 실패 작업(source가 있으면 그 곳의)이 든 실행만 */
  failed: boolean
  /** 실행을 받은 한국 날짜(끝 포함) — 둘 다 있을 때만 · "" 없음 */
  from: string
  to: string
}

/** 거르기 없음(견본 · 시험) */
export const RUN_FILTER_ALL: RunFilter = {
  page: 1,
  trigger: "all",
  status: "all",
  q: "",
  source: "",
  failed: false,
  from: "",
  to: "",
}

/** 실행 목록 기간 거르기의 한도(내려받기와 같음) */
export const RUNS_RANGE_MAX_DAYS = 92

export type RunRow =
  | {
      type: "run"
      id: string
      at: string
      trigger: Exclude<RunTrigger, "action">
      who: string | null
      jobs: number
      fetched: number
      inserted: number
      deduped: number
      /** 늦게 온 옛 판(원본에만 남기고 집계는 그대로 — F08) */
      stale: number
      retries: number
      /** 다시 돌리기 전에 끝내 실패한 횟수(지금 끝내 실패인 작업의 그 실패는 뺌 · R-350 — 다시 돌리면 「실패 횟수」가 0이 되어 실패가 목록에서 사라졌음) */
      pastFinal: number
      /** 끝났으면 받은 때부터 마지막 작업이 끝난 때까지, 도는 중이면 지금까지(ms) */
      tookMs: number
      state: RunState
      /** 기다리거나 받는 중인 작업 수(취소할 수 있는 것) */
      open: number
      /** 서랍으로 열 대표 작업 — 가장 나쁜 상태(끝내 실패 > 재시도 대기 > 받는 중 > 기다림 > 취소 > 끝) · 작업 0개면 null */
      jobId: string | null
    }
  | {
      type: "action"
      id: string
      at: string
      who: string
      kind: ActionKind
      /** 곳 · 브랜드(없으면 null) */
      target: string | null
      detail: Record<string, unknown>
    }

export type RunsPage = {
  rows: RunRow[]
  total: number
  page: number
  filter: RunFilter
}

const one = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? ""

/** 주소(?page · trigger · status · q · source · failed · from · to) → 거르기. 모르는 값 · 틀린 기간은 그 거르기만 뺌 */
export function runFilterOf(
  sp: Record<string, string | string[] | undefined>,
  today = kstDay(Date.now()),
): RunFilter {
  const n = Number(one(sp.page))
  const t = one(sp.trigger)
  const st = one(sp.status)
  const src = one(sp.source)
  const f = one(sp.from)
  const to = one(sp.to)
  const okRange =
    isDay(f) &&
    isDay(to) &&
    f <= to &&
    to <= today &&
    addDays(f, RUNS_RANGE_MAX_DAYS - 1) >= to
  return {
    page: Number.isInteger(n) && n > 1 ? n : 1,
    trigger: (RUN_TRIGGERS as readonly string[]).includes(t)
      ? (t as RunTrigger)
      : "all",
    status: (RUN_STATES as readonly string[]).includes(st)
      ? (st as RunState)
      : "all",
    q: one(sp.q).trim().slice(0, 80),
    source: FAULT_SOURCES.some((x) => x.code === src) ? src : "",
    failed: one(sp.failed) === "1",
    from: okRange ? f : "",
    to: okRange ? to : "",
  }
}

/** 거르기 → 주소 뒤(쪽 번호 포함 · 기본값은 뺌) */
export function runSearch(f: Partial<RunFilter>) {
  const p = new URLSearchParams()
  if (f.trigger && f.trigger !== "all") p.set("trigger", f.trigger)
  if (f.status && f.status !== "all") p.set("status", f.status)
  if (f.q) p.set("q", f.q)
  if (f.source) p.set("source", f.source)
  if (f.failed) p.set("failed", "1")
  if (f.from && f.to) {
    p.set("from", f.from)
    p.set("to", f.to)
  }
  if (f.page && f.page > 1) p.set("page", String(f.page))
  const s = p.toString()
  return s ? `?${s}` : ""
}

// 작업 0개(겹친 예약 · 고른 곳이 모두 멈춤 — E01 · E33)는 「작업 없음」 · 예산이 끝나 내려놓은 작업은 「다음 실행 대기」(E04)
const STATE_SQL = `CASE
  WHEN jobs = 0 THEN 'none'
  WHEN active > 0 THEN 'running'
  WHEN waiting > 0 THEN 'wait'
  WHEN later > 0 THEN 'later'
  WHEN failed = 0 AND cancelled = 0 THEN 'ok'
  WHEN done = 0 AND cancelled = 0 THEN 'fail'
  WHEN failed = 0 THEN 'cancelled'
  ELSE 'partial' END`

/** 작업 하나가 다시 돌리기 전에 끝내 실패한 횟수 — 지금 끝내 실패면 그 실패는 뺌(실행 목록 · 연결 기록 · R-350) */
export const PAST_FINAL_SQL = `((SELECT count(*) FROM job_event e WHERE e.job_id = j.id AND e.type = 'failed_final')
  - (j.status = 'failed_final')::int)`

// $1 사람 행동 종류 · $2 계기('all' | 종류 | 'action') · $3 상태('all' | 상태) · $4 ID 검색('' | 앞부분) · $5 시작 · $6 끝(시각 · null이면 끝없음)
// · $7 곳('' 전체) · $8 끝내 실패만 — 둘 중 하나라도 걸리면 그 작업이 든 실행 줄만(사람 행동 줄은 뺌 · 뒤 순서 14)
const ROWS_SQL = `
WITH runs AS (
  SELECT t.id::text AS id, t.request_id, t.received_at AS at, t.kind::text AS trigger, o.display_name AS who,
    count(j.id)::int AS jobs,
    coalesce(sum(j.fetched), 0)::int AS fetched, coalesce(sum(j.inserted), 0)::int AS inserted,
    coalesce(sum(j.deduped), 0)::int AS deduped, coalesce(sum(j.stale), 0)::int AS stale,
    coalesce(sum(j.attempts), 0)::int AS retries,
    coalesce(sum(${PAST_FINAL_SQL}), 0)::int AS past_final,
    count(*) FILTER (WHERE j.status = 'running' OR (j.status = 'queued' AND j.started_at IS NULL
      AND t.received_at > clock_timestamp() - make_interval(secs => ${IN_FLIGHT_MS / 1000}::float8)))::int AS active,
    count(*) FILTER (WHERE j.status = 'queued' AND NOT (j.started_at IS NULL
      AND t.received_at > clock_timestamp() - make_interval(secs => ${IN_FLIGHT_MS / 1000}::float8)))::int AS later,
    count(*) FILTER (WHERE j.status = 'retry_wait')::int AS waiting,
    count(*) FILTER (WHERE j.status = 'done')::int AS done,
    count(*) FILTER (WHERE j.status = 'failed_final')::int AS failed,
    count(*) FILTER (WHERE j.status = 'cancelled')::int AS cancelled,
    max(j.finished_at) AS finished_at,
    (array_agg(j.id::text ORDER BY CASE j.status WHEN 'failed_final' THEN 0 WHEN 'retry_wait' THEN 1
      WHEN 'running' THEN 2 WHEN 'queued' THEN 3 WHEN 'cancelled' THEN 4 ELSE 5 END, j.id))[1] AS job_id
  FROM trigger_log t
  LEFT JOIN collect_job j ON j.trigger_id = t.id
  LEFT JOIN operator o ON o.id = t.operator_id
  -- 다시 돌리기의 기록은 제 작업이 없고(원래 실행의 작업을 되살림) 사람 행동 줄로 보인다
  WHERE t.kind <> 'rerun' AND t.received_at >= coalesce($5::timestamptz, '-infinity') AND t.received_at < coalesce($6::timestamptz, 'infinity')
  GROUP BY t.id, o.display_name
),
x AS (
  SELECT 'run' AS type, id, request_id, at, trigger, who, jobs, fetched, inserted, deduped, stale, retries, past_final,
    (extract(epoch FROM (CASE WHEN active > 0 THEN clock_timestamp() ELSE coalesce(finished_at, at) END) - at) * 1000)::bigint AS took_ms,
    ${STATE_SQL} AS state, active + waiting + later AS open, job_id,
    NULL::text AS kind, NULL::text AS target, NULL::jsonb AS detail
  FROM runs
  UNION ALL
  SELECT 'action', a.id::text, a.request_id, a.occurred_at, 'action', o.display_name, 0, 0, 0, 0, 0, 0, 0, 0::bigint, NULL, 0,
    NULL, a.kind, s.display_name || coalesce(' · ' || b.name, ''), a.detail
  FROM operator_action a
  JOIN operator o ON o.id = a.operator_id
  LEFT JOIN collect_job j ON j.id::text = a.detail->>'jobId'
  LEFT JOIN source_account sa ON sa.id::text = coalesce(a.detail->>'accountId', j.account_id::text)
  LEFT JOIN source s ON s.code = coalesce(sa.source_code, a.detail->>'source')
  LEFT JOIN brand b ON b.id = sa.brand_id
  WHERE a.kind = ANY($1::text[])
    AND a.occurred_at >= coalesce($5::timestamptz, '-infinity') AND a.occurred_at < coalesce($6::timestamptz, 'infinity')
)
SELECT * FROM x
WHERE ($2 = 'all' OR trigger = $2)
  AND ($3 = 'all' OR state = $3)
  AND ($4 = '' OR (type = 'run' AND (id LIKE lower($4) || '%' OR request_id = $4)))
  AND (($7 = '' AND NOT $8::boolean) OR (type = 'run' AND id IN (
    SELECT j2.trigger_id::text FROM collect_job j2 JOIN source_account a2 ON a2.id = j2.account_id
    WHERE j2.trigger_id IS NOT NULL AND ($7 = '' OR a2.source_code = $7) AND (NOT $8::boolean OR j2.status = 'failed_final'))))`

type Raw = {
  type: "run" | "action"
  id: string
  at: Date
  trigger: string
  who: string | null
  jobs: number
  fetched: number
  inserted: number
  deduped: number
  stale: number
  retries: number
  past_final: number
  took_ms: bigint | number
  state: RunState | null
  open: number
  job_id: string | null
  kind: string | null
  target: string | null
  detail: Record<string, unknown> | null
}

function rowOf(r: Raw): RunRow {
  if (r.type === "action")
    return {
      type: "action",
      id: r.id,
      at: r.at.toISOString(),
      who: r.who ?? "",
      kind: r.kind as ActionKind,
      target: r.target,
      detail: r.detail ?? {},
    }
  return {
    type: "run",
    id: r.id,
    at: r.at.toISOString(),
    trigger: r.trigger as Exclude<RunTrigger, "action">,
    who: r.who,
    jobs: r.jobs,
    fetched: r.fetched,
    inserted: r.inserted,
    deduped: r.deduped,
    stale: r.stale,
    retries: r.retries,
    pastFinal: r.past_final,
    tookMs: Math.max(0, Number(r.took_ms)),
    state: r.state as RunState,
    open: r.open,
    jobId: r.job_id,
  }
}

/** 실행 목록 한 쪽(최근 것부터 20줄). 쪽 번호가 끝을 넘으면 마지막 쪽 */
export async function listRuns(
  s: Pick<Session, "db">,
  filter: RunFilter,
): Promise<RunsPage> {
  const args = [
    [...ACTION_KINDS],
    filter.trigger,
    filter.status,
    filter.q,
    filter.from ? new Date(kstStart(filter.from)) : null,
    filter.to ? new Date(kstStart(filter.to) + 86_400_000) : null,
    filter.source,
    filter.failed,
  ]
  const [c] = await s.db.$queryRawUnsafe<{ n: number }[]>(
    `SELECT count(*)::int AS n FROM (${ROWS_SQL}) y`,
    ...args,
  )
  const total = c?.n ?? 0
  const last = Math.max(1, Math.ceil(total / RUNS_PAGE_SIZE))
  const page = Math.min(filter.page, last)
  const rows = await s.db.$queryRawUnsafe<Raw[]>(
    `${ROWS_SQL} ORDER BY at DESC, type DESC, id DESC LIMIT ${RUNS_PAGE_SIZE} OFFSET $9`,
    ...args,
    (page - 1) * RUNS_PAGE_SIZE,
  )
  return { rows: rows.map(rowOf), total, page, filter: { ...filter, page } }
}

/** 내려받기(결정 8-5 ①) — 같은 거르기 · 기간(한국 날짜 from-to)의 모든 줄. 쪽 나눔 없음 */
export async function allRuns(
  s: Pick<Session, "db">,
  filter: Omit<RunFilter, "page">,
  range: { from: string; to: string },
): Promise<RunRow[]> {
  const to = new Date(kstStart(range.to) + 86_400_000)
  const rows = await s.db.$queryRawUnsafe<Raw[]>(
    `${ROWS_SQL} ORDER BY at DESC, type DESC, id DESC`,
    [...ACTION_KINDS],
    filter.trigger,
    filter.status,
    filter.q,
    new Date(kstStart(range.from)),
    to,
    filter.source,
    filter.failed,
  )
  return rows.map(rowOf)
}

export type HourBar = {
  /** 두 시간 칸의 시작 시(00 · 02 · … · 22) */
  hour: string
  jobs: number
  /** 그 칸의 가장 나쁜 결과 — 끝내 실패 > 재시도 대기 · 취소 > 도는 중 > 끝 */
  tone: "danger" | "warning" | "accent" | "success" | null
}

/** 오늘(한국 날짜) 넣은 작업 수를 두 시간 칸으로(시안 B 「오늘 실행」 — 간트 부품이 없어 막대로 가깝게 · P6-1) */
export async function todayHours(
  s: Pick<Session, "db">,
  now = Date.now(),
): Promise<HourBar[]> {
  const from = new Date(kstStart(kstDay(now)))
  const rows = await s.db.$queryRawUnsafe<
    { h: number; n: number; f: boolean; w: boolean; r: boolean }[]
  >(
    `SELECT (extract(hour FROM created_at AT TIME ZONE 'Asia/Seoul')::int / 2) * 2 AS h, count(*)::int AS n,
       bool_or(status = 'failed_final') AS f, bool_or(status IN ('retry_wait', 'cancelled')) AS w,
       bool_or(status IN ('queued', 'running')) AS r
     FROM collect_job WHERE created_at >= $1 GROUP BY 1`,
    from,
  )
  const by = new Map(rows.map((r) => [r.h, r]))
  return Array.from({ length: 12 }, (_, i) => {
    const r = by.get(i * 2)
    return {
      hour: String(i * 2).padStart(2, "0"),
      jobs: r?.n ?? 0,
      tone: !r
        ? null
        : r.f
          ? "danger"
          : r.w
            ? "warning"
            : r.r
              ? "accent"
              : "success",
    }
  })
}

/** 다음 예약 시각 — 한국 06시 · 18시(api.md 「예약 실행 주소」) */
export function nextSchedule(now = Date.now()): string {
  const today = kstDay(now)
  const slots = [6, 18, 30].map((h) => kstStart(today) + h * 3600_000)
  return new Date(slots.find((t) => t > now) as number).toISOString()
}

export type CollectAlerts = {
  /** 확인하지 않은 끝내 실패 작업 수와 가장 최근 것의 곳 · 브랜드 · 오류 종류 */
  failed: {
    count: number
    where: string | null
    error: string | null
    /** 가장 최근 것의 작업 ID(띠의 「작업 상세」 링크) */
    jobId: string | null
  }
  /** 멈춘 연결 수(사람이 멈춤 + 저절로 멈춤) */
  paused: number
  /** 연결이 하나라도 있는지(없으면 다시 수집 · 처음부터 다시 받기를 열 수 없다) */
  sources: { value: string; label: string }[]
  /** 확인하지 않은 확인 필요 줄 수 */
  unchecked: number
}

/** 머리 경고 — 「확인함」을 누른 줄은 세지 않는다(결정 8-1 ①) */
export async function collectAlerts(
  s: Pick<Session, "db">,
): Promise<CollectAlerts> {
  const [f] = await s.db.$queryRawUnsafe<
    {
      n: number
      id: string
      source: string | null
      brand: string | null
      err: string | null
    }[]
  >(
    `SELECT count(*) OVER ()::int AS n, j.id::text, s.display_name AS source, ${BRAND_NAME} AS brand, j.last_error_type AS err
     FROM collect_job j
     JOIN source_account a ON a.id = j.account_id
     JOIN source s ON s.code = a.source_code
     LEFT JOIN brand b ON b.id = a.brand_id
     WHERE j.status = 'failed_final' AND j.acked_at IS NULL
     ORDER BY j.finished_at DESC NULLS LAST LIMIT 1`,
  )
  const [p] = await s.db.$queryRawUnsafe<{ n: number }[]>(
    `SELECT count(*)::int AS n FROM source_account WHERE paused_at IS NOT NULL`,
  )
  const src = await s.db.$queryRawUnsafe<{ code: string; name: string }[]>(
    `SELECT code, display_name AS name FROM source WHERE transport = 'api' ORDER BY code`,
  )
  const [u] = await s.db.$queryRawUnsafe<{ n: number }[]>(
    `SELECT (SELECT count(*) FROM version_conflict WHERE acked_at IS NULL)::int
       + (SELECT count(*) FROM job_event e JOIN collect_job j ON j.id = e.job_id
          WHERE e.type = 'possible_gap' AND j.acked_at IS NULL)::int AS n`,
  )
  return {
    failed: {
      count: f?.n ?? 0,
      where: f?.source ? `${f.source} · ${f.brand}` : null,
      error: f?.err ?? null,
      jobId: f?.id ?? null,
    },
    paused: p?.n ?? 0,
    sources: src.map((r) => ({ value: r.code, label: r.name })),
    unchecked: u?.n ?? 0,
  }
}

/** 화면 글 도우미 — 시각 */
export const atText = (iso: string) => dateTimeText(iso)
