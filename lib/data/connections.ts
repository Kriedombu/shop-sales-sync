// SC-6 연결 관리 · 연결 상세 읽기(docs/spec/screens.md SC-6 · REQ-30 · REQ-34 · REQ-35 · REQ-39 · REQ-40 · REQ-44)
// - 연결 한 줄 = 계정(브랜드 × 곳 · 파일 곳은 브랜드 × 종류) — 주소도 계정 ID(곳 코드만으로는 한 줄이 정해지지 않음)
// - 상태는 하나(앞이 이김): 멈춤 › 끝내 실패 › 재시도 대기 › 받는 중 › 데이터 늦음 › 정상 · 받은 적 없음
//   끝내 실패 · 재시도 대기 · 받는 중은 그 계정의 가장 최근 작업(SC-2 곳 표와 같은 기준 — lib/sales/read.ts)
// - 데이터 늦음 = API 곳의 반영 기준 날짜가 어제(한국)보다 앞 — 한국 08:00 전에는 그저께보다 앞(반영 기준이 끝난 날까지라 06시 예약 전에는 그저께가 정상)(README 「이 문서가 정한 값」 · 협업 J-25)
// - 자격 증명은 클라이언트 ID와 비밀 끝 4자만 내보낸다(비밀 · 토큰은 화면으로 넘기지 않음)
import { addDays, kstDay, kstStart, utcDay } from "../collect/time.mjs"
import { ADAPTERS } from "../collect/sources.mjs"
import type { Session } from "../auth/session-core"
import { BRAND_NAME } from "../db/brand.mjs"
import { isUuid } from "../ops/common"
import { reflectedThrough } from "../sales/read"
import { nextSchedule, PAST_FINAL_SQL } from "./runs"

import {
  CONNECTIONS_PAGE_SIZE,
  HISTORY_PAGE_SIZE,
  type ConnectionRow,
  type ConnFilter,
  type ConnState,
  type SourceKind,
  type HistoryFilter,
} from "./connections-query"

export * from "./connections-query"

type Raw = {
  id: string
  source_code: string
  source_name: string
  kind: SourceKind
  transport: "api" | "file"
  brand_id: string | null
  brand_name: string
  display_name: string | null
  paused_at: Date | null
  pause_reason: "manual" | "auto" | null
  consecutive_failures: number
  auto_pause_threshold: number
  watermark: Record<string, unknown> | null
  job_id: string | null
  job_status: string | null
  next_run_at: Date | null
  last_error_type: string | null
}

const ROWS_SQL = `
SELECT a.id::text, a.source_code, s.display_name AS source_name, s.kind::text AS kind, s.transport::text AS transport,
  a.brand_id, ${BRAND_NAME} AS brand_name, a.display_name, a.paused_at, a.pause_reason::text AS pause_reason,
  a.consecutive_failures, a.auto_pause_threshold, a.watermark,
  j.id::text AS job_id, j.status::text AS job_status, j.next_run_at, j.last_error_type
FROM source_account a
JOIN source s ON s.code = a.source_code
LEFT JOIN brand b ON b.id = a.brand_id
LEFT JOIN LATERAL (
  SELECT id, status, next_run_at, last_error_type FROM collect_job
  WHERE account_id = a.id ORDER BY created_at DESC, id DESC LIMIT 1
) j ON TRUE`

const ORDER = ` ORDER BY s.transport, a.brand_id NULLS LAST, a.source_code, a.display_name NULLS FIRST, a.id`

/** 예약(한국 06 · 18시 — 무료 플랜은 그 시 안 아무 때나 불림) 뒤 여유 — 그 시 끝 + 한 시간 */
const SCHEDULE_SLACK_MS = 2 * 3600_000

/** now 앞 마지막 예약 시각(한국 06 · 18시) */
function lastScheduleBefore(now: number): number {
  const today = kstDay(now)
  const slots = [-6, 6, 18].map((h) => kstStart(today) + h * 3600_000)
  return slots.filter((t) => t <= now).at(-1) as number
}

/**
 * 다 받았어야 할 마지막 날 — 반영 기준은 끝난 날까지라(lib/collect/time.mjs doneDay) 마지막 예약 때 그 곳 날짜의 전날.
 * 한국 날짜인 곳: 06시 예약 + 여유(08:00)부터 어제 · 그 전은 그저께(앞 규칙과 같음).
 * UTC 날짜인 곳(매체 G — 명세 N4): 06시 예약 때 UTC 날짜는 한국 어제라 그저께까지만 받을 수 있고 18시 예약 + 여유(20:00)부터 어제.
 * 앞에는 모든 곳을 한국 날짜로 견줘 매체 G가 날마다 08 – 20시에 「데이터 늦음」으로 보였다(R-366 · 블랙박스 7회차)
 */
export function dueDay(now: number, utcBasis: boolean): string {
  const t = lastScheduleBefore(now - SCHEDULE_SLACK_MS)
  return addDays(utcBasis ? utcDay(t) : kstDay(t), -1)
}

function stateOf(r: Raw, reflected: string | null, now: number): ConnState {
  if (r.paused_at) return "paused"
  if (r.job_status === "failed_final") return "failed"
  if (r.job_status === "retry_wait") return "retry"
  if (r.job_status === "queued" || r.job_status === "running") return "running"
  if (r.transport === "file") return reflected ? "ok" : "never"
  if (!reflected) return "never"
  const due = dueDay(now, ADAPTERS[r.source_code]?.dayBasis === "utc")
  return reflected < due ? "late" : "ok"
}

function rowOf(r: Raw, now: number): ConnectionRow {
  const today = kstDay(now)
  const w = r.watermark ?? {}
  const reflected = reflectedThrough(w, today)
  const state = stateOf(r, reflected, now)
  const nextAt =
    r.transport === "file" || state === "paused"
      ? null
      : state === "retry" && r.next_run_at
        ? r.next_run_at.toISOString()
        : nextSchedule(now)
  return {
    id: r.id,
    source: r.source_code,
    sourceName: r.source_name,
    kind: r.kind,
    transport: r.transport,
    brand: r.brand_id,
    brandName: r.brand_name,
    fileName: r.display_name,
    state,
    pauseReason: r.paused_at ? (r.pause_reason ?? "manual") : null,
    pausedAt: r.paused_at?.toISOString() ?? null,
    failures: r.consecutive_failures,
    threshold: r.auto_pause_threshold,
    lastSuccessAt:
      typeof w.last_success_at === "string" ? w.last_success_at : null,
    reflected,
    nextAt,
    jobId: r.job_id,
    lastError: r.job_status === "failed_final" ? r.last_error_type : null,
  }
}

export type ConnectionsPage = {
  rows: ConnectionRow[]
  total: number
  /** 거르기 전 전체(머리 설명 · 빈 상태) */
  all: number
  sales: number
  ad: number
  /** 정산서 · 은행 통장(뒤 순서 13 · 입금 대조) */
  settlement: number
  bank: number
  failed: number
  page: number
  pages: number
}

/** 연결 이름(화면 · 거르기) — 파일 곳은 정한 이름 · API 곳은 곳 이름 */
export const connName = (
  r: Pick<ConnectionRow, "fileName" | "sourceName" | "brandName">,
) => `${r.fileName ?? r.sourceName} · ${r.brandName}`

/** 목록(20줄씩 — 연결은 고객사마다 수십 줄 안이라 거르기는 읽은 뒤) */
export async function listConnections(
  s: Pick<Session, "db">,
  f: ConnFilter,
  now = Date.now(),
): Promise<ConnectionsPage> {
  const raw = await s.db.$queryRawUnsafe<Raw[]>(ROWS_SQL + ORDER)
  const all = raw.map((r) => rowOf(r, now))
  const q = f.q.toLowerCase()
  const hit = all.filter(
    (r) =>
      (f.kind === "all" ||
        (f.kind === "file"
          ? r.transport === "file"
          : r.transport === "api" && r.kind === f.kind)) &&
      (f.state === "all" || r.state === f.state) &&
      (!q || connName(r).toLowerCase().includes(q) || r.source.includes(q)),
  )
  const pages = Math.max(1, Math.ceil(hit.length / CONNECTIONS_PAGE_SIZE))
  const page = Math.min(f.page, pages)
  return {
    rows: hit.slice(
      (page - 1) * CONNECTIONS_PAGE_SIZE,
      page * CONNECTIONS_PAGE_SIZE,
    ),
    total: hit.length,
    all: all.length,
    sales: all.filter((r) => r.transport === "api" && r.kind === "sales")
      .length,
    ad: all.filter((r) => r.transport === "api" && r.kind === "ad").length,
    settlement: all.filter((r) => r.kind === "settlement").length,
    bank: all.filter((r) => r.kind === "bank").length,
    failed: all.filter((r) => r.state === "failed").length,
    page,
    pages,
  }
}

export type ConnectionDetail = ConnectionRow & {
  /** API 곳만 — 비밀은 끝 4자만 */
  credential: { clientId: string; secretTail: string; updatedAt: string } | null
  /** 저절로 멈춤이면 그때 센 연속 실패 · 시각 */
  autoPaused: { failures: number; at: string } | null
  /** 파일 곳에 넣은 줄이 있는지(빈 상태) */
  hasFileRows: boolean
}

/** 연결 추가 ② API 곳 — 그 곳에 연결된 브랜드(「연결됨」 · 다시 연결로 감) */
export async function connectionsOfSource(
  s: Pick<Session, "db">,
  code: string,
  now = Date.now(),
): Promise<ConnectionRow[]> {
  const raw = await s.db.$queryRawUnsafe<Raw[]>(
    `${ROWS_SQL} WHERE a.source_code = $1${ORDER}`,
    code,
  )
  return raw.map((r) => rowOf(r, now))
}

/** 상세 머리 · 탭 공용 — 없는 ID · 다른 고객사 ID는 null */
export async function getConnection(
  s: Pick<Session, "db">,
  id: string,
  now = Date.now(),
): Promise<ConnectionDetail | null> {
  if (!isUuid(id)) return null
  const [r] = await s.db.$queryRawUnsafe<Raw[]>(
    `${ROWS_SQL} WHERE a.id = $1::uuid`,
    id,
  )
  if (!r) return null
  const row = rowOf(r, now)
  const [cred] = await s.db.$queryRawUnsafe<
    { client_id: string; tail: string; updated_at: Date }[]
  >(
    `SELECT client_id, right(secret, 4) AS tail, updated_at FROM source_credential WHERE account_id = $1::uuid`,
    id,
  )
  const [auto] =
    row.pauseReason === "auto"
      ? await s.db.$queryRawUnsafe<{ failures: number; at: Date }[]>(
          `SELECT (detail->>'failures')::int AS failures, occurred_at AS at FROM operator_action
           WHERE kind = 'source.auto_paused' AND detail->>'accountId' = $1 ORDER BY id DESC LIMIT 1`,
          id,
        )
      : []
  const [rows] =
    row.transport === "file"
      ? await s.db.$queryRawUnsafe<{ any: boolean }[]>(
          `SELECT EXISTS (SELECT 1 FROM collect_job WHERE account_id = $1::uuid AND kind = 'file' AND inserted + deduped > 0) AS any`,
          id,
        )
      : [{ any: false }]
  return {
    ...row,
    credential: cred
      ? {
          clientId: cred.client_id,
          secretTail: cred.tail,
          updatedAt: cred.updated_at.toISOString(),
        }
      : null,
    autoPaused: auto
      ? { failures: auto.failures ?? row.failures, at: auto.at.toISOString() }
      : row.pauseReason === "auto"
        ? { failures: row.failures, at: row.pausedAt as string }
        : null,
    hasFileRows: rows?.any ?? false,
  }
}

export type DayBar = {
  day: string
  jobs: number
  /** 그날 가장 나쁜 결과(막대 색) */
  tone: "danger" | "warning" | "accent" | "success"
}

/** 개요 탭 「최근 실행」 — 기간의 날마다 작업 수 · 가장 나쁜 결과(REQ-39 · 실행 목록 todayHours와 같은 색 규칙) */
export async function connectionDays(
  s: Pick<Session, "db">,
  id: string,
  from: string,
  to: string,
): Promise<DayBar[]> {
  const rows = await s.db.$queryRawUnsafe<
    {
      day: string
      jobs: number
      failed: number
      retry: number
      running: number
    }[]
  >(
    `SELECT to_char(created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS day, count(*)::int AS jobs,
       count(*) FILTER (WHERE status = 'failed_final')::int AS failed,
       count(*) FILTER (WHERE status = 'retry_wait')::int AS retry,
       count(*) FILTER (WHERE status IN ('queued', 'running'))::int AS running
     FROM collect_job WHERE account_id = $1::uuid AND created_at >= $2::timestamptz AND created_at < $3::timestamptz
     GROUP BY 1`,
    id,
    new Date(kstStart(from)).toISOString(),
    new Date(kstStart(addDays(to, 1))).toISOString(),
  )
  const by = new Map(rows.map((r) => [r.day, r]))
  const out: DayBar[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const r = by.get(d)
    out.push({
      day: d,
      jobs: r?.jobs ?? 0,
      tone: !r
        ? "success"
        : r.failed > 0
          ? "danger"
          : r.retry > 0
            ? "warning"
            : r.running > 0
              ? "accent"
              : "success",
    })
  }
  return out
}

export type HistoryRow = {
  jobId: string
  at: string
  status: string
  trigger: string
  who: string | null
  /** 끝났으면 받은 때부터 끝난 때까지, 도는 중이면 지금까지(ms) */
  tookMs: number
  fetched: number
  inserted: number
  deduped: number
  errorType: string | null
  /** 다시 돌리기 전에 끝내 실패한 횟수(R-350) */
  pastFinal: number
}

/** 기록 탭 — 이 연결의 작업(실행마다 한 줄 · 새 것이 위 · 20줄씩 · SC-3을 이 연결로 거른 것) */
export async function listHistory(
  s: Pick<Session, "db">,
  id: string,
  f: HistoryFilter,
): Promise<{ rows: HistoryRow[]; total: number; page: number; pages: number }> {
  const where = `j.account_id = $1::uuid
    AND ($2 = 'all' OR (CASE WHEN j.status = 'queued' THEN 'running' ELSE j.status::text END) = $2)
    AND ($3 = 'all' OR j.kind::text = $3)`
  const [c] = await s.db.$queryRawUnsafe<{ n: number }[]>(
    `SELECT count(*)::int AS n FROM collect_job j WHERE ${where}`,
    id,
    f.status,
    f.trigger,
  )
  const total = c?.n ?? 0
  const pages = Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE))
  const page = Math.min(f.page, pages)
  const rows = await s.db.$queryRawUnsafe<
    {
      id: string
      at: Date
      status: string
      kind: string
      who: string | null
      took: bigint
      fetched: number
      inserted: number
      deduped: number
      last_error_type: string | null
      past_final: number
    }[]
  >(
    `SELECT j.id::text, j.created_at AS at, j.status::text, j.kind::text, o.display_name AS who,
       (extract(epoch FROM (coalesce(j.finished_at, clock_timestamp()) - coalesce(j.started_at, j.created_at))) * 1000)::bigint AS took,
       j.fetched, j.inserted, j.deduped, j.last_error_type, ${PAST_FINAL_SQL}::int AS past_final
     FROM collect_job j
     JOIN trigger_log t ON t.id = j.trigger_id
     LEFT JOIN operator o ON o.id = t.operator_id
     WHERE ${where}
     ORDER BY j.created_at DESC, j.id DESC LIMIT ${HISTORY_PAGE_SIZE} OFFSET ${(page - 1) * HISTORY_PAGE_SIZE}`,
    id,
    f.status,
    f.trigger,
  )
  return {
    rows: rows.map((r) => ({
      jobId: r.id,
      at: r.at.toISOString(),
      status: r.status,
      trigger: r.kind,
      who: r.who,
      tookMs: Math.max(0, Number(r.took)),
      fetched: r.fetched,
      inserted: r.inserted,
      deduped: r.deduped,
      errorType: r.status === "failed_final" ? r.last_error_type : null,
      pastFinal: r.past_final,
    })),
    total,
    page,
    pages,
  }
}

/** 브랜드 목록(파일 곳 만들기 · 연결 추가) */
export async function brandList(s: Pick<Session, "db">) {
  return s.db.$queryRawUnsafe<{ id: string; name: string }[]>(
    "SELECT id, name FROM brand ORDER BY id",
  )
}

/** 통장 연결(SC-6.7) — 고객사의 은행 계정 ID(고객사에 하나 · 없으면 null) */
export async function bankAccountId(s: Pick<Session, "db">) {
  const rows = await s.db.$queryRawUnsafe<{ id: string }[]>(
    "SELECT a.id::text FROM source_account a WHERE a.source_code = 'bank-k' LIMIT 1",
  )
  return rows[0]?.id ?? null
}

/** 연결 추가 ① 곳 고르기 — 곳마다 연결된 계정 수(파일 곳은 종류마다) */
export async function sourceTiles(s: Pick<Session, "db">) {
  return s.db.$queryRawUnsafe<
    {
      code: string
      name: string
      kind: SourceKind
      transport: "api" | "file"
      connected: number
    }[]
  >(
    `SELECT s.code, s.display_name AS name, s.kind::text AS kind, s.transport::text AS transport,
       count(a.id)::int AS connected
     FROM source s LEFT JOIN source_account a ON a.source_code = s.code
     GROUP BY s.code, s.display_name, s.kind, s.transport
     ORDER BY s.transport, s.kind DESC, s.code`,
  )
}
