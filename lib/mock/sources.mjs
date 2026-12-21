// 모의 채널 · 매체 여섯 곳과 사고 열둘의 정한 값. docs/spec/api.md 「한눈에」 · 「사고 손잡이」 표와 같아야 한다 —
// scripts/spec-check.mjs가 두 곳을 견준다(문서와 코드가 어긋나면 게이트가 멈춤). 시드(lib/db/seed.mjs)도 이 목록을 쓴다.

/**
 * @typedef {"page" | "cursor" | "offset" | "link" | "day" | "page_token"} Paging
 * @typedef {{
 *   code: string,
 *   letter: string,
 *   display_name: string,
 *   kind: "sales" | "ad",
 *   revision_mode: "version" | "time" | "none",
 *   revisionField: string | null,
 *   paging: Paging,
 *   pageSize: number | null,
 *   overlap?: number,
 *   tokenTtlSec?: number,
 *   cursorTtlSec?: number,
 *   skewSec?: number,
 *   maxRangeDays?: number,
 *   dailyCount: [number, number],
 * }} MockSource
 */

/** @type {MockSource[]} */
export const MOCK_SOURCES = [
  {
    code: "mall-p",
    letter: "P",
    display_name: "모의몰 P",
    kind: "sales",
    revision_mode: "version",
    revisionField: "rev",
    paging: "page",
    pageSize: 50,
    tokenTtlSec: 600,
    dailyCount: [60, 140],
  },
  {
    code: "mall-c",
    letter: "C",
    display_name: "모의몰 C",
    kind: "sales",
    revision_mode: "time",
    revisionField: "updated_at",
    paging: "cursor",
    pageSize: 100,
    cursorTtlSec: 3600,
    dailyCount: [80, 150],
  },
  {
    code: "mall-o",
    letter: "O",
    display_name: "모의몰 O",
    kind: "sales",
    revision_mode: "none",
    revisionField: null,
    paging: "offset",
    pageSize: 100,
    overlap: 20,
    skewSec: 300,
    dailyCount: [40, 90],
  },
  {
    code: "mall-l",
    letter: "L",
    display_name: "모의몰 L",
    kind: "sales",
    revision_mode: "time",
    revisionField: "updated_ms",
    paging: "link",
    pageSize: 100,
    tokenTtlSec: 1800,
    dailyCount: [70, 120],
  },
  {
    code: "ad-g",
    letter: "G",
    display_name: "매체 G",
    kind: "ad",
    revision_mode: "none",
    revisionField: null,
    paging: "day",
    pageSize: null,
    tokenTtlSec: 300,
    dailyCount: [6, 6],
  },
  {
    code: "ad-m",
    letter: "M",
    display_name: "매체 M",
    kind: "ad",
    revision_mode: "version",
    revisionField: "version",
    paging: "page_token",
    pageSize: 50,
    tokenTtlSec: 86400,
    maxRangeDays: 31,
    dailyCount: [12, 12],
  },
]

/** @param {string} code */
export function sourceOf(code) {
  return MOCK_SOURCES.find((s) => s.code === code) ?? null
}

/**
 * 사고 열둘. count는 켠 뒤 몇 번 나는지(매개변수에 따라), 다 나지 않아도 30분 뒤 꺼진다(README N5)
 * @typedef {{ id: string, code: string, sources: string[], params: string[], count: (param: string | null) => number }} MockFault
 */

const ALL = ["P", "C", "O", "L", "G", "M"]

/** @type {MockFault[]} */
export const MOCK_FAULTS = [
  {
    id: "F01",
    code: "expire_token",
    sources: ["P", "L", "G", "M"],
    params: [],
    count: () => 1,
  },
  {
    id: "F02",
    code: "rate_limit",
    sources: ALL,
    params: ["long"],
    count: () => 3,
  },
  {
    id: "F03",
    code: "fail_page",
    sources: ALL,
    params: ["sticky"],
    count: (p) => (p === "sticky" ? 3 : 1),
  },
  {
    id: "F04",
    code: "partial_range",
    sources: ["P", "C", "O", "M"],
    params: [],
    count: () => 1,
  },
  {
    id: "F05",
    code: "slow",
    sources: ALL,
    params: ["sticky"],
    count: (p) => (p === "sticky" ? 3 : 1),
  },
  {
    id: "F06",
    code: "repeat_page",
    sources: ["P", "C", "O", "L", "M"],
    params: [],
    count: () => 1,
  },
  {
    id: "F07",
    code: "revise_amounts",
    sources: ALL,
    params: [],
    count: () => 1,
  },
  {
    id: "F08",
    code: "stale_read",
    sources: ["P", "C", "L", "M"],
    params: [],
    count: () => 1,
  },
  {
    id: "F09",
    code: "shift_insert",
    sources: ["P"],
    params: [],
    count: () => 1,
  },
  {
    id: "F10",
    code: "shift_remove",
    sources: ["O"],
    params: ["many", "edge", "over"],
    count: () => 1,
  },
  {
    id: "F11",
    code: "same_rev_diff",
    sources: ["P", "M"],
    params: [],
    count: () => 1,
  },
  {
    id: "F12",
    code: "same_time_diff",
    sources: ["C", "L"],
    params: [],
    count: () => 1,
  },
  // 뒤 순서 12 — 승인형 에이전트 시연(급증을 만들고 · 예산 바꾸기를 실패시킴)
  {
    id: "F13",
    code: "ad_spike",
    sources: ["G", "M"],
    params: [],
    count: () => 1,
  },
  {
    id: "F14",
    code: "budget_fail",
    sources: ["G", "M"],
    params: [],
    count: () => 1,
  },
]

/** @param {string} code */
export function faultOf(code) {
  return MOCK_FAULTS.find((f) => f.code === code) ?? null
}

/** 켠 사고가 저절로 꺼지는 시간(README N5) */
export const FAULT_TTL_SEC = 30 * 60
/** 타임아웃 사고가 늦추는 시간(우리 타임아웃 10초보다 김) */
export const SLOW_MS = 15000
/** 호출 제한 사고의 Retry-After(초) */
export const RETRY_AFTER = { short: 2, long: 600 }
/** 기본 데이터가 있는 날 수(오늘 포함) */
export const DATA_DAYS = 60

/** 광고비 급증 사고(F13)가 어제 광고비를 앞 7일 평균의 몇 배로 바꾸는가 */
export const SPIKE_FACTOR = 3
/** 캠페인 처음 일 예산의 범위(원 · 1만 원 단위 — docs/spec/api.md 「캠페인 예산」) */
export const BUDGET_RANGE = /** @type {Record<string, [number, number]>} */ ({
  "ad-g": [300000, 800000],
  "ad-m": [600000, 1500000],
})
/** 예산으로 받는 값의 범위(원) */
export const BUDGET_LIMIT = { min: 10000, max: 100000000, step: 10000 }
