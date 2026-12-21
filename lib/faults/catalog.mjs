// SC-5 사고 스위치의 곳 × 사고 표(docs/spec/api.md 「사고 손잡이」). 앱은 모의 서버 코드(lib/mock)를 가져오지 않으므로(M15)
// 같은 값을 여기 두고, scripts/spec-check.mjs가 모의 서버의 정한 값과 대조한다(어긋나면 문서 검사 실패)

/** @typedef {"mall-p" | "mall-c" | "mall-o" | "mall-l" | "ad-g" | "ad-m" | "bank-k" | "settle-p" | "settle-c" | "settle-o" | "settle-l"} FaultSourceCode */

/** 표의 행 — 곳(순서 = 화면 순서) */
export const FAULT_SOURCES = /** @type {const} */ ([
  { code: "mall-p", letter: "P", name: "모의몰 P", kind: "sales" },
  { code: "mall-c", letter: "C", name: "모의몰 C", kind: "sales" },
  { code: "mall-o", letter: "O", name: "모의몰 O", kind: "sales" },
  { code: "mall-l", letter: "L", name: "모의몰 L", kind: "sales" },
  { code: "ad-g", letter: "G", name: "매체 G", kind: "ad" },
  { code: "ad-m", letter: "M", name: "매체 M", kind: "ad" },
  // 뒤 순서 13 — 입금 대조의 재료(정산서 글자는 판매 곳과 같음 · 종류로 가름)
  { code: "bank-k", letter: "K", name: "모의은행 K", kind: "bank" },
  { code: "settle-p", letter: "P", name: "정산서 P", kind: "settlement" },
  { code: "settle-c", letter: "C", name: "정산서 C", kind: "settlement" },
  { code: "settle-o", letter: "O", name: "정산서 O", kind: "settlement" },
  { code: "settle-l", letter: "L", name: "정산서 L", kind: "settlement" },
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
  // 뒤 순서 13 — 입금 대조(은행 사고는 조정 정산서와 그 입금을 그 꼴로 새로 만듦 · 결정 D-047)
  {
    id: "F15",
    code: "deposit_drop",
    name: "입금 빠뜨림",
    sources: ["K"],
    kind: "bank",
  },
  {
    id: "F16",
    code: "deposit_short",
    name: "입금 금액 다르게",
    sources: ["K"],
    kind: "bank",
  },
  {
    id: "F17",
    code: "deposit_batch",
    name: "묶어서 보냄",
    sources: ["K"],
    kind: "bank",
  },
  {
    id: "F18",
    code: "deposit_late",
    name: "늦게 보냄",
    sources: ["K"],
    kind: "bank",
  },
  {
    id: "F19",
    code: "deposit_double",
    name: "두 번 보냄",
    sources: ["K"],
    kind: "bank",
  },
  {
    id: "F20",
    code: "deposit_relabel",
    name: "입금자 표기 바꿈",
    sources: ["K"],
    kind: "bank",
  },
  {
    id: "F21",
    code: "statement_revise",
    name: "정산서 정정",
    sources: ["P", "C", "O", "L"],
    kind: "settlement",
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
  if (
    !s ||
    !f ||
    !(/** @type {readonly string[]} */ (f.sources).includes(s.letter))
  )
    return false
  // 은행 · 정산서 사고는 그 종류의 곳만 · 나머지는 판매 · 광고 곳만(정산서 P와 모의몰 P는 글자가 같음)
  const kind = "kind" in f ? f.kind : null
  return kind ? kind === s.kind : s.kind === "sales" || s.kind === "ad"
}
