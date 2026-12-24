// 수집 로그 내려받기(SC-3.4 · 결정 8-5 ① · docs/spec/api.md 「내보내기 주소」) — 화면 표와 같은 읽기 함수(lib/data/runs)
// - 실행 요약: 실행 줄 · 사람 행동 줄 그대로(화면의 거르기 계기 · 상태 · ID를 그대로 받음)
// - 작업마다 한 줄(jobs=1): 같은 기간 · 거르기의 실행에 든 작업을 한 줄씩(곳 · 브랜드 · 상태 · 건수 · 시도 · 오류)
import { COPY } from "../../app/copy"
import type { Session } from "../auth/session-core"
import { addDays, isDay } from "../collect/time.mjs"
import { BRAND_NAME } from "../db/brand.mjs"
import { allEvents, type EventFilter } from "../data/job"
import { allRuns, type RunFilter, type RunRow } from "../data/runs"
import type { Table } from "./file"

/** 한 번에 내려받을 수 있는 가장 긴 날 수(SC-3.4 거절) */
export const RUNS_EXPORT_MAX_DAYS = 92

const T = COPY.screens.collect.table
const J = COPY.screens.job
const E = COPY.screens.events.cols
const X = COPY.exports

export function checkRange(
  from: string | null,
  to: string | null,
  today: string,
): { from: string; to: string } | { error: "range" | "too_long" } {
  if (!isDay(from) || !isDay(to)) return { error: "range" }
  const f = from as string
  const t = to as string
  if (f > t || t > today) return { error: "range" }
  if (addDays(f, RUNS_EXPORT_MAX_DAYS - 1) < t) return { error: "too_long" }
  return { from: f, to: t }
}

const sec = (ms: number) => Math.round(ms / 1000)

function summaryRow(r: RunRow): (string | number | null)[] {
  if (r.type === "action")
    return [
      r.at,
      r.id,
      T.triggerFilter.action,
      r.who,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      T.states.action,
      T.actionText(r.who, T.action[r.kind], r.target),
    ]
  return [
    r.at,
    r.id,
    T.triggerFilter[r.trigger],
    r.who,
    r.jobs,
    r.fetched,
    r.inserted,
    r.deduped,
    r.stale,
    r.retries,
    r.pastFinal,
    sec(r.tookMs),
    T.states[r.state],
    null,
  ]
}

const SUMMARY_HEADERS = [
  X.utc(T.cols.started),
  X.id,
  T.cols.trigger,
  X.who,
  T.cols.jobs,
  T.cols.fetched,
  T.cols.inserted,
  T.cols.deduped,
  T.cols.stale,
  T.cols.retries,
  T.cols.pastFinal,
  X.seconds(T.cols.took),
  T.cols.state,
  X.action,
]

const JOB_HEADERS = [
  X.runId,
  X.utc(X.runStarted),
  T.cols.trigger,
  E.job,
  X.source,
  X.brand,
  T.cols.state,
  T.cols.fetched,
  T.cols.inserted,
  T.cols.deduped,
  T.cols.stale,
  J.summary.attempts,
  X.errorKind,
  X.utc(J.summary.started),
  X.utc(J.summary.finished),
]

const JOB_STATE: Record<string, string> = {
  queued: "기다림",
  running: "받는 중",
  retry_wait: "재시도 대기",
  done: "끝",
  failed_final: "끝내 실패",
  cancelled: "취소됨",
}

export async function runsTable(
  s: Pick<Session, "db">,
  filter: Omit<RunFilter, "page">,
  range: { from: string; to: string },
  perJob: boolean,
): Promise<Table> {
  const rows = await allRuns(s, filter, range)
  if (!perJob)
    return {
      sheet: "실행",
      headers: SUMMARY_HEADERS,
      rows: rows.map(summaryRow),
    }
  const runs = rows.filter((r) => r.type === "run")
  if (runs.length === 0)
    return { sheet: "작업", headers: JOB_HEADERS, rows: [] }
  const jobs = await s.db.$queryRawUnsafe<
    {
      trigger_id: string
      id: string
      source: string
      brand: string
      status: string
      fetched: number
      inserted: number
      deduped: number
      stale: number
      attempts: number
      err: string | null
      started_at: Date | null
      finished_at: Date | null
    }[]
  >(
    `SELECT j.trigger_id::text, j.id::text, s.display_name AS source, ${BRAND_NAME} AS brand, j.status::text,
       j.fetched, j.inserted, j.deduped, j.stale, j.attempts, j.last_error_type AS err, j.started_at, j.finished_at
     FROM collect_job j
     JOIN source_account a ON a.id = j.account_id
     JOIN source s ON s.code = a.source_code
     LEFT JOIN brand b ON b.id = a.brand_id
     WHERE j.trigger_id = ANY($1::uuid[])
     ORDER BY j.created_at DESC, s.code, b.id`,
    runs.map((r) => r.id),
  )
  const byId = new Map(runs.map((r) => [r.id, r]))
  return {
    sheet: "작업",
    headers: JOB_HEADERS,
    rows: jobs.map((j) => {
      const r = byId.get(j.trigger_id)
      return [
        j.trigger_id,
        r?.at ?? null,
        r && r.type === "run" ? T.triggerFilter[r.trigger] : null,
        j.id,
        j.source,
        j.brand,
        JOB_STATE[j.status] ?? j.status,
        j.fetched,
        j.inserted,
        j.deduped,
        j.stale,
        j.attempts,
        j.err,
        j.started_at?.toISOString() ?? null,
        j.finished_at?.toISOString() ?? null,
      ]
    }),
  }
}

const EVENT_HEADERS = [
  X.utc(E.at),
  E.request,
  X.tenantId,
  E.job,
  E.lease,
  E.type,
  E.error,
  E.attempts,
  X.utc(E.recovered),
  X.detailJson,
]

/** 사건 줄(결정 8-5 ①) — 추적 칸 아홉 그대로 + 내용. 화면과 같은 거르기 · 오래된 것이 위 */
export async function eventsTable(
  s: Pick<Session, "db">,
  jobId: string,
  filter: Omit<EventFilter, "page">,
): Promise<Table> {
  const rows = await allEvents(s, jobId, filter)
  const E = COPY.screens.events
  return {
    sheet: "사건",
    headers: EVENT_HEADERS,
    rows: rows.map((r) => [
      r.at,
      r.requestId,
      r.tenant,
      r.jobId,
      r.leaseNo,
      E.nameOf(r.type, r.detail),
      r.errorType,
      r.attempts,
      r.recoveredAt,
      JSON.stringify(r.detail),
    ]),
  }
}
