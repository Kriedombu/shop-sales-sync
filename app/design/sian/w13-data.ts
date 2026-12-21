// W13 · W14 시안 자료 — 입금 대조(SC-11 – SC-11.3) · 통장 연결(SC-6.7) · 운영 지표(SC-12)
// 숫자는 모의 데이터의 꼴만 따른 견본(대조 규칙 lib/recon/rules.mjs의 꼴 이름 · 표기 꼴 「P정산 …」 · 은행 수수료 없음)

export type ReconStatus =
  | "matched"
  | "batch"
  | "late"
  | "waiting"
  | "missing"
  | "amount_diff"
  | "duplicate"
  | "ambiguous"
  | "no_statement"
  | "resolved"

/** 꼴 이름 · 아이콘(색에 기대지 않게 아이콘 + 글) — 꼴 묶음은 data-model.md 「꼴 묶음」 */
export const RECON_STATUS: Record<
  ReconStatus,
  { label: string; kind: "success" | "warning" | "danger" | "info" }
> = {
  matched: { label: "맞음", kind: "success" },
  batch: { label: "맞음(묶음)", kind: "success" },
  late: { label: "맞음 · 늦음", kind: "success" },
  waiting: { label: "기다림", kind: "info" },
  missing: { label: "입금 없음", kind: "danger" },
  amount_diff: { label: "금액 다름", kind: "warning" },
  duplicate: { label: "중복 입금", kind: "warning" },
  ambiguous: { label: "확인 필요", kind: "warning" },
  no_statement: { label: "정산서 없는 입금", kind: "danger" },
  resolved: { label: "처리함", kind: "info" },
}

export type ReconRow = {
  id: string
  payDate: string | null
  source: string
  brand: string
  period: string | null
  payout: number | null
  receivedOn: string | null
  received: number | null
  counterparty: string | null
  diff: number
  status: ReconStatus
}

/** 「안 맞음」 탭 — 지급 예정일 차례 */
export const RECON_ROWS: readonly ReconRow[] = [
  {
    id: "c1",
    payDate: "12.18",
    source: "모의몰 P",
    brand: "브랜드 A1",
    period: "12.01 - 12.15",
    payout: 11272800,
    receivedOn: "12.19",
    received: 11216800,
    counterparty: "P정산 4410",
    diff: -56000,
    status: "amount_diff",
  },
  {
    id: "c2",
    payDate: "12.16",
    source: "모의몰 C",
    brand: "브랜드 A2",
    period: "12.01 - 12.07",
    payout: 3184500,
    receivedOn: null,
    received: null,
    counterparty: null,
    diff: -3184500,
    status: "missing",
  },
  {
    id: "c3",
    payDate: null,
    source: "모의몰 O",
    brand: "—",
    period: null,
    payout: null,
    receivedOn: "12.17",
    received: 2045000,
    counterparty: "O몰 정산대금",
    diff: 2045000,
    status: "no_statement",
  },
  {
    id: "c4",
    payDate: "12.15",
    source: "모의몰 L",
    brand: "브랜드 A1",
    period: "11.16 - 11.30",
    payout: 5402300,
    receivedOn: "12.15",
    received: 10804600,
    counterparty: "L정산 7702",
    diff: 5402300,
    status: "duplicate",
  },
  {
    id: "c5",
    payDate: "12.12",
    source: "모의몰 P",
    brand: "브랜드 A2",
    period: "11.24 - 11.30",
    payout: 1870000,
    receivedOn: "12.12",
    received: 1870000,
    counterparty: "P정산 4411",
    diff: 0,
    status: "ambiguous",
  },
  {
    id: "c6",
    payDate: "12.10",
    source: "모의몰 C",
    brand: "브랜드 A1",
    period: "11.24 - 11.30",
    payout: 2611400,
    receivedOn: "12.11",
    received: 2598400,
    counterparty: "C정산 2207",
    diff: -13000,
    status: "amount_diff",
  },
  {
    id: "c7",
    payDate: "12.08",
    source: "모의몰 O",
    brand: "브랜드 A2",
    period: "11.16 - 11.30",
    payout: 4120000,
    receivedOn: null,
    received: null,
    counterparty: null,
    diff: -4120000,
    status: "missing",
  },
]

/** 「처리함」 탭에 보이는 줄 */
export const RESOLVED_ROW: ReconRow = {
  ...(RECON_ROWS[0] as ReconRow),
  id: "c9",
  status: "resolved",
}

export const RECON_TABS = [
  ["mismatch", "안 맞음", 12],
  ["waiting", "기다림", 5],
  ["matched", "맞음", 140],
  ["resolved", "처리함", 3],
  ["all", "전체", 160],
] as const

export const RECON_TOTAL_MANY = 64

/** 많음 — 한 쪽 20줄 */
export const RECON_ROWS_20: readonly ReconRow[] = Array.from(
  { length: 20 },
  (_, i) => {
    const r = RECON_ROWS[i % RECON_ROWS.length] as ReconRow
    return { ...r, id: `m${i}` }
  },
)

export const LONG_SOURCE =
  "모의몰 P 겨울 시즌 한정 협업 라인 해외 직구 전용관 정산 계정"
export const LONG_BRAND = "브랜드 A1 프리미엄 아웃도어 · 리빙 통합 라인"

export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`
/** 부호 있는 금액 — 빼는 값은 U+2212 「−」 */
export const signed = (n: number) =>
  n === 0
    ? "0원"
    : `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("ko-KR")}원`

/** 한 건 서랍(SC-11.1) — c1 금액 다름 */
export const CASE = {
  title: "모의몰 P · 브랜드 A1 · 12.01 - 12.15",
  sales: 12480000,
  fee: 1123200,
  deduct: 84000,
  payout: 11272800,
  payDate: "2026.12.18(목)",
  revision: "2판 · 12.17 정정",
  feeRate: "9.0%",
  feeCalc: 1123200,
  deposits: [
    {
      id: "t1",
      day: "2026.12.19",
      amount: 11216800,
      counterparty: "P정산 4410",
      txn: "88120419",
      manual: false,
    },
  ],
  candidates: [
    {
      id: "t7",
      day: "2026.12.19",
      amount: 56000,
      counterparty: "P정산 4410",
      amountGap: 11216800,
      dayGap: "1영업일",
    },
    {
      id: "t8",
      day: "2026.12.22",
      amount: 11272800,
      counterparty: "P몰 대금",
      amountGap: 0,
      dayGap: "2영업일",
    },
  ],
  lines: [
    {
      id: "o1",
      order: "PO-20261203-118",
      theirs: 184000,
      ours: 212000,
      gap: -28000,
    },
    {
      id: "o2",
      order: "PO-20261209-047",
      theirs: 98000,
      ours: 126000,
      gap: -28000,
    },
  ],
  events: [
    {
      id: "e1",
      at: "2026-12-16T06:00:00+09:00",
      atText: "12.16 06:00",
      who: "서버",
      text: "정산서 1판을 받았습니다",
    },
    {
      id: "e2",
      at: "2026-12-17T05:30:00+09:00",
      atText: "12.17 05:30",
      who: "서버",
      text: "정산서가 2판으로 정정됐습니다 — 지급액 11,300,800원 → 11,272,800원",
    },
    {
      id: "e3",
      at: "2026-12-19T06:00:00+09:00",
      atText: "12.19 06:00",
      who: "서버",
      text: "입금 11,216,800원을 이었습니다 — 금액 다름",
    },
  ],
} as const

/** 이어 붙이기(SC-11.3) — 정산서 없는 입금 c3에서 연 경우 */
export const LINK_TXN = {
  day: "2026.12.17",
  amount: 2045000,
  counterparty: "O몰 정산대금",
} as const

export const LINK_CANDIDATES = [
  {
    id: "s1",
    payDate: "2026.12.16",
    brand: "브랜드 A1",
    period: "12.01 - 12.07",
    payout: 1240000,
  },
  {
    id: "s2",
    payDate: "2026.12.16",
    brand: "브랜드 A2",
    period: "12.01 - 12.07",
    payout: 805000,
  },
  {
    id: "s3",
    payDate: "2026.12.09",
    brand: "브랜드 A1",
    period: "11.24 - 11.30",
    payout: 1311000,
  },
  {
    id: "s4",
    payDate: "2026.12.02",
    brand: "브랜드 A2",
    period: "11.16 - 11.23",
    payout: 2610500,
  },
] as const

/** 통장 연결(SC-6.7) — 은행 고르기 타일 · 데모는 모의은행 K만 */
export const BANKS = [
  { id: "k", name: "모의은행 K", demo: true },
  { id: "a", name: "모의은행 A", demo: false },
  { id: "b", name: "모의은행 B", demo: false },
  { id: "c", name: "모의은행 C", demo: false },
  { id: "d", name: "모의은행 D", demo: false },
  { id: "e", name: "모의은행 E", demo: false },
  { id: "f", name: "모의은행 F", demo: false },
  { id: "g", name: "모의은행 G", demo: false },
] as const

export const BANK_ACCOUNTS = [
  { id: "4097", nick: "정산 받는 통장", masked: "****4097" },
  { id: "1182", nick: "운영비 통장", masked: "****1182" },
] as const

export const BANK_STEP_NAMES = [
  "곳 고르기",
  "은행",
  "인증",
  "계좌 · 기간",
] as const

/** 운영 지표(SC-12) — 최근 7일(12.15 - 12.21) */
export const METRIC_DAYS = [
  { label: "12.15", ok: 40, fail: 2, p50: 38, p95: 112 },
  { label: "12.16", ok: 41, fail: 1, p50: 36, p95: 98 },
  { label: "12.17", ok: 39, fail: 3, p50: 41, p95: 131 },
  { label: "12.18", ok: 42, fail: 0, p50: 35, p95: 92 },
  { label: "12.19", ok: 38, fail: 4, p50: 44, p95: 158 },
  { label: "12.20", ok: 42, fail: 0, p50: 34, p95: 90 },
  { label: "12.21", ok: 41, fail: 1, p50: 37, p95: 104 },
] as const

export type MetricSource = {
  id: string
  name: string
  last: "ok" | "fail" | "stopped"
  runs: number
  fails: number
  p50: number
  p95: number
  rows: number
  lastAt: string
}

export const METRIC_SOURCES: readonly MetricSource[] = [
  {
    id: "mall-p",
    name: "모의몰 P",
    last: "ok",
    runs: 42,
    fails: 1,
    p50: 41,
    p95: 118,
    rows: 18420,
    lastAt: "12.21 18:03",
  },
  {
    id: "mall-c",
    name: "모의몰 C",
    last: "ok",
    runs: 42,
    fails: 0,
    p50: 33,
    p95: 87,
    rows: 9310,
    lastAt: "12.21 18:02",
  },
  {
    id: "mall-o",
    name: "모의몰 O",
    last: "fail",
    runs: 28,
    fails: 6,
    p50: 52,
    p95: 171,
    rows: 4120,
    lastAt: "12.21 18:05",
  },
  {
    id: "mall-l",
    name: "모의몰 L",
    last: "ok",
    runs: 42,
    fails: 2,
    p50: 39,
    p95: 104,
    rows: 7804,
    lastAt: "12.21 18:03",
  },
  {
    id: "ad-g",
    name: "매체 G",
    last: "ok",
    runs: 28,
    fails: 0,
    p50: 21,
    p95: 46,
    rows: 2240,
    lastAt: "12.21 18:01",
  },
  {
    id: "bank-k",
    name: "모의은행 K",
    last: "ok",
    runs: 14,
    fails: 1,
    p50: 18,
    p95: 40,
    rows: 312,
    lastAt: "12.21 18:00",
  },
  {
    id: "settle-p",
    name: "정산서 P",
    last: "stopped",
    runs: 14,
    fails: 1,
    p50: 26,
    p95: 61,
    rows: 28,
    lastAt: "12.20 05:30",
  },
]

/** 초 → 「n초」 · 60초 넘으면 「n분 n초」 */
export const secs = (n: number) =>
  n < 60 ? `${n}초` : `${Math.floor(n / 60)}분 ${n % 60}초`
export const rate = (fails: number, runs: number) =>
  runs === 0 ? "–" : `${((fails / runs) * 100).toFixed(1)}%`
