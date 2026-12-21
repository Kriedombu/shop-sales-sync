// 모의 채널 · 매체 여섯 곳과 사고 열둘의 정한 값. docs/spec/api.md 「한눈에」 · 「사고 손잡이」 표와 같아야 한다 —
// scripts/spec-check.mjs가 두 곳을 견준다(문서와 코드가 어긋나면 게이트가 멈춤). 시드(lib/db/seed.mjs)도 이 목록을 쓴다.

/**
 * @typedef {"page" | "cursor" | "offset" | "link" | "day" | "page_token"} Paging
 * @typedef {{
 *   code: string,
 *   letter: string,
 *   display_name: string,
 *   kind: "sales" | "ad" | "bank" | "settlement",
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
 *   mall?: string,
 *   feeRate?: number,
 *   cycle?: "daily" | "weekly" | "semimonthly",
 * }} MockSource
 *   mall · feeRate · cycle: 정산서 곳만(뒤 순서 13 — 그 판매 곳 · 수수료율 · 정산 주기)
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

/**
 * 입금 대조의 재료(뒤 순서 13 · 결정 D-047): 모의은행 K(고객사에 하나) · 정산서 넷(그 판매 곳의 인증 · 쪽 나눔 · 판 정보 꼴).
 * docs/spec/api.md 「은행 · 정산서」 표와 같아야 한다(scripts/spec-check.mjs). dailyCount는 은행만(정산과 무관한 거래 수)
 * @type {MockSource[]}
 */
export const RECON_SOURCES = [
  {
    code: "bank-k",
    letter: "K",
    display_name: "모의은행 K",
    kind: "bank",
    revision_mode: "none",
    revisionField: null,
    paging: "cursor",
    pageSize: 200,
    dailyCount: [0, 3],
  },
  {
    code: "settle-p",
    letter: "P",
    display_name: "정산서 P",
    kind: "settlement",
    revision_mode: "version",
    revisionField: "rev",
    paging: "page",
    pageSize: 50,
    tokenTtlSec: 600,
    dailyCount: [1, 1],
    mall: "mall-p",
    feeRate: 0.055,
    cycle: "daily",
  },
  {
    code: "settle-c",
    letter: "C",
    display_name: "정산서 C",
    kind: "settlement",
    revision_mode: "time",
    revisionField: "updated_at",
    paging: "cursor",
    pageSize: 100,
    dailyCount: [1, 1],
    mall: "mall-c",
    feeRate: 0.108,
    cycle: "weekly",
  },
  {
    code: "settle-o",
    letter: "O",
    display_name: "정산서 O",
    kind: "settlement",
    revision_mode: "none",
    revisionField: null,
    paging: "offset",
    pageSize: 100,
    skewSec: 300,
    dailyCount: [1, 1],
    mall: "mall-o",
    feeRate: 0.12,
    cycle: "daily",
  },
  {
    code: "settle-l",
    letter: "L",
    display_name: "정산서 L",
    kind: "settlement",
    revision_mode: "time",
    revisionField: "updated_ms",
    paging: "link",
    pageSize: 100,
    tokenTtlSec: 1800,
    dailyCount: [1, 1],
    mall: "mall-l",
    feeRate: 0.08,
    cycle: "semimonthly",
  },
]

/** 곳 열하나(판매 · 광고 여섯 + 은행 · 정산서 다섯) — 시드 · 모의 서버 주소 고르기가 쓴다 */
export const ALL_SOURCES = [...MOCK_SOURCES, ...RECON_SOURCES]

/** @param {string} code */
export function sourceOf(code) {
  return ALL_SOURCES.find((s) => s.code === code) ?? null
}

/**
 * 사고 열둘. count는 켠 뒤 몇 번 나는지(매개변수에 따라), 다 나지 않아도 30분 뒤 꺼진다(README N5)
 * @typedef {{ id: string, code: string, sources: string[], params: string[], count: (param: string | null) => number,
 *   kind?: "bank" | "settlement" }} MockFault
 *   kind: 은행 · 정산서 곳의 사고(뒤 순서 13) — sources의 글자는 그 종류의 곳 글자(정산서 P = settle-p). 없으면 판매 · 광고 곳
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
  // 뒤 순서 13 — 입금 대조 시연. 은행 사고는 이미 보낸 거래를 바꾸지 않고(은행 거래는 바뀌지 않음) 조정 정산서(정산서 P ·
  // 첫 브랜드)와 그 입금을 그 꼴로 새로 만든다(결정 D-047 13-C)
  ...[
    ["F15", "deposit_drop"],
    ["F16", "deposit_short"],
    ["F17", "deposit_batch"],
    ["F18", "deposit_late"],
    ["F19", "deposit_double"],
    ["F20", "deposit_relabel"],
  ].map(([id, code]) => ({
    id,
    code,
    sources: ["K"],
    params: [],
    count: () => 1,
    kind: /** @type {const} */ ("bank"),
  })),
  {
    id: "F21",
    code: "statement_revise",
    sources: ["P", "C", "O", "L"],
    params: [],
    count: () => 1,
    kind: "settlement",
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
/**
 * 모의은행 K 빠른조회에 등록된 계좌(통장 연결 SC-6.7 「계좌 · 기간」 — GET /mock/bank-k/v1/accounts).
 * 거래 내역은 정산 받는 통장(첫째) 하나에만 있다 — 데모는 고른 계좌로 거래를 나누지 않음(결정 D-048)
 */
export const BANK_ACCOUNT_LIST = Object.freeze([
  { account_id: "4097", nickname: "정산 받는 통장", masked: "****4097" },
  { account_id: "1182", nickname: "운영비 통장", masked: "****1182" },
])
/** 모의은행 K의 시작 잔액(원 — 데이터 첫날 0시) */
export const BANK_OPENING_WON = 30_000_000
/** 정산서 공제(기타 공제)가 붙는 비율 · 금액 범위(원 · 1천 원 단위) */
export const DEDUCTION = { rate: 0.15, min: 1000, max: 5000 }
/** 은행 사고가 만드는 조정 정산서의 판매액 범위(원 · 100원 단위) */
export const ADJUST_GROSS = [200_000, 1_500_000]

/** 예산으로 받는 값의 범위(원) */
export const BUDGET_LIMIT = { min: 10000, max: 100000000, step: 10000 }
