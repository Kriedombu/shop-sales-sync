// 운영 지표 견본 데이터(뒤 순서 14-D — SC-12 상태 견본). 숫자는 하루 두 번 예약 · 브랜드 둘의 수집 꼴을 따른 지어낸 것
// 합계 = 곳별 합 = 날별 합(작업 수 · 실패 · 처리 건수) — 걸린 시간은 대표값을 정해 둠(백분위는 더할 수 없음)
import { addDays } from "@/lib/collect/time.mjs"
import { FAULT_SOURCES } from "@/lib/faults/catalog.mjs"
import {
  presetRange,
  type Metrics,
  type MetricsRange,
  type SourceState,
} from "@/lib/data/metrics"

export const TODAY = "2026-12-22"
export const LONG_SOURCE =
  "모의몰 P 겨울 시즌 한정 협업 라인 · 해외 직구 전용관 제외 · 온라인 단독 판매 계정"

/** 곳마다 하루 작업 수(브랜드 둘 × 하루 두 번 — 은행 · 정산서는 하루 한 번) */
const PER_DAY: Record<string, number> = {
  "bank-k": 2,
  "settle-p": 2,
  "settle-c": 2,
  "settle-o": 2,
  "settle-l": 2,
}
const perDay = (code: string) => PER_DAY[code] ?? 4
/** 곳마다 끝내 실패가 나는 날(날 번호를 나눈 나머지) */
const FAILS: Record<string, (i: number) => number> = {
  "ad-m": (i) => (i % 3 === 1 ? 1 : 0),
  "mall-p": (i) => (i % 5 === 2 ? 2 : 0),
  "settle-p": (i) => (i % 7 === 4 ? 1 : 0),
}
const LAST: Record<string, SourceState> = {
  "ad-m": "failed",
  "mall-c": "running",
  "settle-p": "retry",
}

function sample(
  range: MetricsRange,
  o: { unfinished?: number; long?: boolean } = {},
): Metrics {
  const n =
    Math.round(
      (Date.parse(`${range.to}T00:00:00Z`) -
        Date.parse(`${range.from}T00:00:00Z`)) /
        86_400_000,
    ) + 1
  const dayList = Array.from({ length: n }, (_, i) => addDays(range.from, i))
  const sources = FAULT_SOURCES.map((s, k) => {
    const jobs = perDay(s.code) * n
    const failed = dayList.reduce((a, _, i) => a + (FAILS[s.code]?.(i) ?? 0), 0)
    const fetched = jobs * (s.kind === "ad" ? 36 : s.kind === "bank" ? 9 : 52)
    return {
      code: s.code,
      name: o.long && k === 0 ? LONG_SOURCE : s.name,
      jobs,
      failed,
      fetched,
      p50: 18 + k * 3.5,
      p95: s.code === "ad-m" ? 245.4 : 52 + k * 6.2,
      last: LAST[s.code] ?? ("ok" as const),
      lastAt: `${TODAY}T0${k % 3}:0${k % 6}:00Z`,
    }
  })
  const days = dayList.map((day, i) => {
    const jobs = FAULT_SOURCES.reduce((a, s) => a + perDay(s.code), 0)
    const failed = FAULT_SOURCES.reduce(
      (a, s) => a + (FAILS[s.code]?.(i) ?? 0),
      0,
    )
    return {
      day,
      jobs,
      failed,
      fetched: sources.reduce((a, s) => a + s.fetched / n, 0),
      p50: 31 + ((i * 7) % 11),
      p95: 96 + ((i * 13) % 70),
    }
  })
  const sum = (k: "jobs" | "failed" | "fetched") =>
    sources.reduce((a, s) => a + s[k], 0)
  return {
    range,
    total: {
      jobs: sum("jobs"),
      failed: sum("failed"),
      fetched: sum("fetched"),
      p50: 36.5,
      p95: 151.2,
    },
    days,
    sources,
    unfinished: o.unfinished ?? 0,
  }
}

const seven = (rejected = false): MetricsRange => ({
  range: "7d",
  ...presetRange("7d", TODAY),
  rejected,
})

export function rangeSample(state: string | undefined): MetricsRange {
  if (state === "many")
    return {
      range: "custom",
      from: addDays(TODAY, -89),
      to: TODAY,
      rejected: false,
    }
  return seven(state === "rejected")
}

/** 상태 → 지표(오류는 page에서) */
export function metricsSample(state: string | undefined): Metrics {
  const range = rangeSample(state)
  if (state === "empty")
    return {
      range,
      total: { jobs: 0, failed: 0, fetched: 0, p50: null, p95: null },
      days: Array.from({ length: 7 }, (_, i) => ({
        day: addDays(range.from, i),
        jobs: 0,
        failed: 0,
        fetched: 0,
        p50: null,
        p95: null,
      })),
      sources: FAULT_SOURCES.map((s) => ({
        code: s.code,
        name: s.name,
        jobs: 0,
        failed: 0,
        fetched: 0,
        p50: null,
        p95: null,
        last: null,
        lastAt: null,
      })),
      unfinished: 0,
    }
  // 기본은 끝나지 않은 작업이 있는 「성공 + 경고」를 함께 보임(모의몰 C가 도는 중)
  return sample(range, {
    unfinished: state === undefined ? 3 : 0,
    long: state === "long",
  })
}
