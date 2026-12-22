// SC-12 운영 지표의 읽기(docs/spec/data-model.md 「운영 지표」 · REQ-50 · 결정 D-049 · 뒤 순서 14-C)
// - 새 표 없이 collect_job · trigger_log에서 직접 쓴 SQL로 셈. 단위는 작업 — 끝난 작업(끝 · 끝내 실패)만 ·
//   취소 · 파일 · 손 입력 · 아직 끝나지 않은 작업은 뺌 · 기간은 작업을 넣은 실행을 받은 시각의 한국 날짜
//   (실행 목록 · 내보내기 runs의 from · to와 같은 뜻 — 실패 링크로 연 목록의 끝내 실패 작업이 정확히 n)
// - 걸린 시간 = finished_at − started_at(처음 가져간 때부터) · 중앙값 · 95번째는 percentile_cont(연속)
// - 데이터 접근 층은 고객사 인자를 받지 않고 세션의 DB만 쓴다(E14)
import { addDays, isDay, kstDay } from "../collect/time.mjs"
import { FAULT_SOURCES } from "../faults/catalog.mjs"
import type { Session } from "../auth/session-core"

export const METRICS_MAX_DAYS = 90
export const METRICS_RANGES = ["today", "7d", "30d"] as const
export type MetricsPreset = (typeof METRICS_RANGES)[number]

/** 운영 지표가 보이는 곳(API 곳 · 화면 순서) — 파일로 넣는 곳은 수집 작업이 없어 뺌 */
export const METRICS_SOURCES = FAULT_SOURCES.map((s) => s.code)

export type MetricsRange = {
  range: MetricsPreset | "custom"
  /** 한국 날짜(끝 포함) */
  from: string
  to: string
  /** 주소의 from · to가 틀려 최근 7일로 되돌림(E59) */
  rejected: boolean
}

const one = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? ""

/** 두 한국 날짜 사이 날 수(끝 포함) */
export const daysIn = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  ) + 1

/** 정한 기간 → 한국 날짜 범위(오늘 포함) */
export function presetRange(p: MetricsPreset, today: string) {
  const n = p === "today" ? 1 : p === "7d" ? 7 : 30
  return { from: addDays(today, -(n - 1)), to: today }
}

/** 주소(?range · from · to) → 기간. from · to가 둘 다 맞으면 그것(90일까지 · 시작 ≤ 끝 · 오늘까지) · 틀리면 최근 7일 + 알림 */
export function metricsRangeOf(
  sp: Record<string, string | string[] | undefined>,
  today = kstDay(Date.now()),
): MetricsRange {
  const f = one(sp.from)
  const t = one(sp.to)
  if (f || t) {
    if (
      isDay(f) &&
      isDay(t) &&
      f <= t &&
      t <= today &&
      daysIn(f, t) <= METRICS_MAX_DAYS
    )
      return { range: "custom", from: f, to: t, rejected: false }
    return { range: "7d", ...presetRange("7d", today), rejected: true }
  }
  const r = one(sp.range)
  const p = (METRICS_RANGES as readonly string[]).includes(r)
    ? (r as MetricsPreset)
    : "7d"
  return { range: p, ...presetRange(p, today), rejected: false }
}

/** 지표 한 벌(합계 · 날 하나 · 곳 하나 모두 같은 꼴) */
export type MetricsCell = {
  /** 끝난 작업 수 N */
  jobs: number
  /** 끝내 실패 n */
  failed: number
  /** 받은 건수 합 */
  fetched: number
  /** 걸린 시간 중앙값 · 95번째(초 · 소수 첫째) — 값이 없으면 null */
  p50: number | null
  p95: number | null
}

/** 곳의 지금 상태 — SC-2 채널 · 매체 표와 같은 규칙(lib/sales/read.ts statusOf: 계정마다 가장 최근 작업 → 끝내 실패 > 재시도 대기 > 수집 중 > 정상 · 취소는 정상) */
export type SourceState = "ok" | "running" | "retry" | "failed"

export type MetricsSource = MetricsCell & {
  code: string
  name: string
  /** 그 곳의 지금 상태(SC-2와 같은 규칙 · 기간과 상관없음) · 작업이 한 번도 없으면 null */
  last: SourceState | null
  /** 그 곳 계정들의 가장 최근 작업 가운데 가장 늦은 것을 넣은 실행을 받은 시각(ISO) */
  lastAt: string | null
}

export type Metrics = {
  range: MetricsRange
  total: MetricsCell
  /** 기간의 모든 날(작업 없는 날도) */
  days: (MetricsCell & { day: string })[]
  sources: MetricsSource[]
  /** 기간 안 실행의 아직 끝나지 않은 작업 수(셈에서 뺀 것) */
  unfinished: number
}

/** 실패율(% · 소수 첫째 · 0.5는 위로) — N = 0이면 null */
export const failRate = (c: Pick<MetricsCell, "jobs" | "failed">) =>
  c.jobs === 0 ? null : Math.round((c.failed / c.jobs) * 1000) / 10

// $1 시작 · $2 끝(한국 날짜 · 끝 포함). 작업을 넣은 실행이 없으면 만든 시각
const SCOPE = `
  SELECT a.source_code, j.status::text AS status, j.fetched,
    extract(epoch FROM j.finished_at - j.started_at) AS sec,
    (coalesce(t.received_at, j.created_at) AT TIME ZONE 'Asia/Seoul')::date AS day
  FROM collect_job j
  JOIN source_account a ON a.id = j.account_id
  JOIN source s ON s.code = a.source_code AND s.transport = 'api'
  LEFT JOIN trigger_log t ON t.id = j.trigger_id
  WHERE j.kind <> 'file'
    AND (coalesce(t.received_at, j.created_at) AT TIME ZONE 'Asia/Seoul')::date BETWEEN $1::date AND $2::date`

const CELL = `
  count(*) FILTER (WHERE status IN ('done', 'failed_final'))::int AS jobs,
  count(*) FILTER (WHERE status = 'failed_final')::int AS failed,
  coalesce(sum(fetched) FILTER (WHERE status IN ('done', 'failed_final')), 0)::int AS fetched,
  round((percentile_cont(0.5) WITHIN GROUP (ORDER BY sec) FILTER (WHERE status IN ('done', 'failed_final')))::numeric, 1)::float8 AS p50,
  round((percentile_cont(0.95) WITHIN GROUP (ORDER BY sec) FILTER (WHERE status IN ('done', 'failed_final')))::numeric, 1)::float8 AS p95`

type CellRaw = MetricsCell

const cellOf = (r: CellRaw | undefined): MetricsCell => ({
  jobs: r?.jobs ?? 0,
  failed: r?.failed ?? 0,
  fetched: r?.fetched ?? 0,
  p50: r?.p50 ?? null,
  p95: r?.p95 ?? null,
})

/** SC-2 statusOf와 같은 차례(lib/sales/read.ts) */
const stateOf = (r: {
  failed: boolean
  retry: boolean
  running: boolean
}): SourceState =>
  r.failed ? "failed" : r.retry ? "retry" : r.running ? "running" : "ok"

/** 기간의 지표 — 합계 · 날별 · 곳별 · 끝나지 않은 작업 수 */
export async function readMetrics(
  s: Pick<Session, "db">,
  range: MetricsRange,
): Promise<Metrics> {
  const args = [range.from, range.to]
  const [total, days, bySource, latest] = await Promise.all([
    s.db.$queryRawUnsafe<(CellRaw & { unfinished: number })[]>(
      `SELECT ${CELL},
         count(*) FILTER (WHERE status IN ('queued', 'running', 'retry_wait'))::int AS unfinished
       FROM (${SCOPE}) x`,
      ...args,
    ),
    s.db.$queryRawUnsafe<(CellRaw & { day: string })[]>(
      `SELECT d.day::date::text AS day, c.jobs, c.failed, c.fetched, c.p50, c.p95
       FROM generate_series($1::date, $2::date, interval '1 day') AS d(day)
       LEFT JOIN (SELECT day, ${CELL} FROM (${SCOPE}) x GROUP BY day) c ON c.day = d.day::date
       ORDER BY d.day`,
      ...args,
    ),
    s.db.$queryRawUnsafe<(CellRaw & { source_code: string })[]>(
      `SELECT source_code, ${CELL} FROM (${SCOPE}) x GROUP BY source_code`,
      ...args,
    ),
    // 곳의 지금 상태 — 계정마다 가장 최근 작업(만든 시각 · SC-2 latestJob과 같음 · 기간과 상관없음) → 곳마다 가장 나쁜 것
    s.db.$queryRawUnsafe<
      {
        source_code: string
        failed: boolean
        retry: boolean
        running: boolean
        at: Date
      }[]
    >(
      `SELECT a.source_code,
         bool_or(j.status = 'failed_final') AS failed,
         bool_or(j.status = 'retry_wait') AS retry,
         bool_or(j.status IN ('queued', 'running')) AS running,
         max(coalesce(t.received_at, j.created_at)) AS at
       FROM source_account a
       JOIN LATERAL (
         SELECT status, trigger_id, created_at FROM collect_job
         WHERE account_id = a.id ORDER BY created_at DESC, id DESC LIMIT 1
       ) j ON TRUE
       LEFT JOIN trigger_log t ON t.id = j.trigger_id
       GROUP BY a.source_code`,
    ),
  ])
  const cells = new Map(bySource.map((r) => [r.source_code, r]))
  const last = new Map(latest.map((r) => [r.source_code, r]))
  return {
    range,
    total: cellOf(total[0]),
    unfinished: total[0]?.unfinished ?? 0,
    days: days.map((d) => ({ day: d.day, ...cellOf(d) })),
    sources: FAULT_SOURCES.map((src) => {
      const l = last.get(src.code)
      return {
        code: src.code,
        name: src.name,
        ...cellOf(cells.get(src.code)),
        last: l ? stateOf(l) : null,
        lastAt: l ? l.at.toISOString() : null,
      }
    }),
  }
}
