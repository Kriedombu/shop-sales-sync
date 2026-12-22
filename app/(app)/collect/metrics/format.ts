// SC-12 운영 지표 글 꼴 — 걸린 시간 · 실패율 · 기간 글 · 실패 링크(화면 · 시험이 함께 씀 — test/unit/metrics-range.test.mjs)
// 단위 시험(별칭 @/ 를 풀지 않음)이 불러 쓰므로 상대 경로로 가져온다
import { dateRangeText } from "kriedombu-ui"
import { COPY } from "../../../copy"
import {
  failRate,
  type MetricsCell,
  type MetricsRange,
} from "../../../../lib/data/metrics"
import { runSearch, RUN_FILTER_ALL } from "../../../../lib/data/runs"

const M = COPY.screens.metrics

/** 걸린 시간 글 — 1분 아래는 초(소수 첫째까지) · 넘으면 「분 초」 · 한 시간 넘으면 「시간 분」 */
export function tookText(sec: number | null) {
  if (sec === null) return M.dash
  const tenth = Math.round(sec * 10) / 10
  if (tenth < 60) return M.seconds(tenth)
  const s = Math.round(sec)
  const m = Math.floor(s / 60)
  if (m < 60) return M.minutes(m, s % 60)
  return M.hours(Math.floor(m / 60), m % 60)
}

/** 실패율 글 「40.0」(%는 붙이지 않음) — 끝난 작업이 없으면 null */
export const pctOf = (c: Pick<MetricsCell, "jobs" | "failed">) => {
  const r = failRate(c)
  return r === null ? null : r.toFixed(1)
}

/** 실패 링크 — 수집 로그 실행 목록(같은 기간 뜻 · 곳이 있으면 그 곳 — screens.md SC-3 「곳 · 실패 · 기간 거르기」) */
export const failHref = (range: MetricsRange, source = "") =>
  `/collect${runSearch({
    ...RUN_FILTER_ALL,
    source,
    failed: true,
    from: range.from,
    to: range.to,
  })}`

/** 기간 글 「최근 7일(12.16 - 12.22)」 · 직접 고른 기간은 날짜만 */
export function rangeText(r: MetricsRange, today: string) {
  const dates = dateRangeText(r.from, r.to, { style: "short", today })
  return r.range === "custom" ? dates : M.withRange(M.presets[r.range], dates)
}
