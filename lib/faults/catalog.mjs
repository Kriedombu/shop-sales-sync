// SC-5 사고 스위치의 곳 × 사고 표(docs/spec/api.md 「사고 손잡이」). 앱은 모의 서버 코드(lib/mock)를 가져오지 않으므로(M15)
// 같은 값을 여기 두고, scripts/spec-check.mjs가 모의 서버의 정한 값과 대조한다(어긋나면 문서 검사 실패)

/** @typedef {"mall-p" | "mall-c" | "mall-o" | "mall-l" | "ad-g" | "ad-m"} FaultSourceCode */

/** 표의 행 — 곳(순서 = 화면 순서) */
export const FAULT_SOURCES = /** @type {const} */ ([
  { code: "mall-p", letter: "P", name: "모의몰 P" },
  { code: "mall-c", letter: "C", name: "모의몰 C" },
  { code: "mall-o", letter: "O", name: "모의몰 O" },
  { code: "mall-l", letter: "L", name: "모의몰 L" },
  { code: "ad-g", letter: "G", name: "매체 G" },
  { code: "ad-m", letter: "M", name: "매체 M" },
])

const ALL = ["P", "C", "O", "L", "G", "M"]

/** 표의 열 — 사고 F01-F14(F13 · F14는 뒤 순서 12 · 이름은 docs/spec/exceptions.md 「사고 주입으로 내는 예외」) */
export const FAULT_CATALOG = /** @type {const} */ ([
  {
    id: "F01",
    code: "expire_token",
    name: "인증 만료",
    sources: ["P", "L", "G", "M"],
  },
  { id: "F02", code: "rate_limit", name: "호출 제한", sources: ALL },
  { id: "F03", code: "fail_page", name: "페이지 중간 실패", sources: ALL },
  {
    id: "F04",
    code: "partial_range",
    name: "일부 구간만 응답",
    sources: ["P", "C", "O", "M"],
  },
  { id: "F05", code: "slow", name: "타임아웃", sources: ALL },
  {
    id: "F06",
    code: "repeat_page",
    name: "같은 페이지 중복 응답",
    sources: ["P", "C", "O", "L", "M"],
  },
  {
    id: "F07",
    code: "revise_amounts",
    name: "며칠 뒤 바뀌는 정산",
    sources: ALL,
  },
  {
    id: "F08",
    code: "stale_read",
    name: "옛 응답 늦게 도착",
    sources: ["P", "C", "L", "M"],
  },
  {
    id: "F09",
    code: "shift_insert",
    name: "페이지 경계 밀림 — 끼어듦",
    sources: ["P"],
  },
  {
    id: "F10",
    code: "shift_remove",
    name: "페이지 경계 밀림 — 빠짐 · 자리 옮김",
    sources: ["O"],
  },
  {
    id: "F11",
    code: "same_rev_diff",
    name: "수정 버전 같은데 내용 다름",
    sources: ["P", "M"],
  },
  {
    id: "F12",
    code: "same_time_diff",
    name: "수정 시각 같은데 내용 다름",
    sources: ["C", "L"],
  },
  { id: "F13", code: "ad_spike", name: "광고비 급증", sources: ["G", "M"] },
  {
    id: "F14",
    code: "budget_fail",
    name: "예산 바꾸기 실패",
    sources: ["G", "M"],
  },
])

/** 켠 뒤 저절로 꺼지기까지(분 — README N5) */
export const FAULT_TTL_MIN = 30

/** @param {string} code */
export const faultSourceOf = (code) =>
  FAULT_SOURCES.find((s) => s.code === code) ?? null

/** @param {string} code */
export const faultOfCode = (code) =>
  FAULT_CATALOG.find((f) => f.code === code) ?? null

/**
 * 그 곳에 있는 사고인지
 * @param {string} source 곳 코드
 * @param {string} fault 사고 코드
 */
export function faultSupported(source, fault) {
  const s = faultSourceOf(source)
  const f = faultOfCode(fault)
  return (
    !!s &&
    !!f &&
    /** @type {readonly string[]} */ (f.sources).includes(s.letter)
  )
}
