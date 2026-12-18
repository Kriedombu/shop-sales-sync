// W7 시안(SC-7 비용 · 목표 · SC-9 멤버 · 역할)의 견본 — 고객사 A. 이름 · 금액은 지어낸 것(체험 계정 이름 · 브랜드는 시드 lib/db/seed.mjs와 같음)
// 손익분기 광고 대비 매출 = 매출 ÷ 공헌이익(D-021) — 아래 값은 원가율 · 수수료율 · 주문당 배송비 ÷ 평균 주문 금액으로 손셈한 견본

export type CostRow = {
  id: string
  target: string
  /** 지금 값(표시 글 — 단위 포함) */
  now: string
  /** 칸에 든 값(숫자 글) */
  value: string
  from: string
}

export const COMMISSION: CostRow[] = [
  {
    id: "p",
    target: "모의몰 P",
    now: "10.5%",
    value: "10.5",
    from: "2026-11-01",
  },
  { id: "c", target: "모의몰 C", now: "12%", value: "12", from: "2026-11-01" },
  {
    id: "o",
    target: "모의몰 O",
    now: "8.8%",
    value: "8.8",
    from: "2026-12-01",
  },
  { id: "l", target: "모의몰 L", now: "11%", value: "11", from: "2026-11-01" },
]

export const COGS: CostRow[] = [
  {
    id: "a1",
    target: "브랜드 A1",
    now: "35%",
    value: "35",
    from: "2026-10-01",
  },
  {
    id: "a2",
    target: "브랜드 A2",
    now: "42%",
    value: "42",
    from: "2026-12-01",
  },
]

export const SHIPPING: CostRow[] = [
  {
    id: "a1",
    target: "브랜드 A1",
    now: "3,000원",
    value: "3000",
    from: "2026-10-01",
  },
  {
    id: "a2",
    target: "브랜드 A2",
    now: "2,500원",
    value: "2500",
    from: "2026-10-01",
  },
]

export type CostKind = "commission" | "cogs" | "shipping"

export const COST_KIND: Record<
  CostKind,
  { tab: string; title: string; target: string; unit: string; rows: CostRow[] }
> = {
  commission: {
    tab: "판매 수수료",
    title: "판매 곳마다 수수료율",
    target: "판매 곳",
    unit: "%",
    rows: COMMISSION,
  },
  cogs: {
    tab: "원가",
    title: "브랜드마다 원가율",
    target: "브랜드",
    unit: "%",
    rows: COGS,
  },
  shipping: {
    tab: "배송비",
    title: "브랜드마다 주문당 배송비",
    target: "브랜드",
    unit: "원",
    rows: SHIPPING,
  },
}

export type CostChange = {
  id: string
  from: string
  target: string
  value: string
  by: string
  at: string
}

export const CHANGES: CostChange[] = [
  {
    id: "1",
    from: "2026-12-01",
    target: "모의몰 O",
    value: "9.5% → 8.8%",
    by: "고객사 A 운영 담당자",
    at: "2026-11-28 16:20",
  },
  {
    id: "2",
    from: "2026-11-01",
    target: "모의몰 P",
    value: "11% → 10.5%",
    by: "고객사 A 운영 담당자",
    at: "2026-10-30 10:05",
  },
  {
    id: "3",
    from: "2026-11-01",
    target: "모의몰 C",
    value: "— → 12%",
    by: "고객사 A 운영 담당자",
    at: "2026-10-30 10:04",
  },
  {
    id: "4",
    from: "2026-11-01",
    target: "모의몰 L",
    value: "— → 11%",
    by: "고객사 A 운영 담당자",
    at: "2026-10-30 10:04",
  },
]

export const CHANGES_TOTAL = 46

/** 많음 — 바뀐 내역 첫 쪽 20줄 */
export const CHANGES_20: CostChange[] = Array.from({ length: 20 }, (_, i) => {
  const d = String(28 - i).padStart(2, "0")
  return {
    id: `m${i}`,
    from: `2026-11-${d}`,
    target: ["모의몰 P", "모의몰 C", "모의몰 O", "모의몰 L"][i % 4]!,
    value: `${10 + (i % 5) * 0.5}% → ${10.5 + (i % 4) * 0.5}%`,
    by: "고객사 A 운영 담당자",
    at: `2026-11-${d} 09:${String(10 + i).padStart(2, "0")}`,
  }
})

export const BREAKEVEN = [
  { brand: "브랜드 A1", roas: "2.10", margin: "47.7%" },
  { brand: "브랜드 A2", roas: "2.45", margin: "40.8%" },
]

export type Target = {
  id: string
  month: string
  brand: string
  sales: string
  ad: string
  roas: string
  /** 매출 실적 ÷ 목표(%) — 지난 달 · 이번 달만 */
  progress: number | null
  /** 매출 실적(진도가 없으면 「—」) */
  progressText: string
}

export const TARGETS: Target[] = [
  {
    id: "1",
    month: "2026-12",
    brand: "브랜드 A1",
    sales: "150,000,000원",
    ad: "30,000,000원",
    roas: "5.00",
    progress: 62,
    progressText: "92,400,000원",
  },
  {
    id: "2",
    month: "2026-12",
    brand: "브랜드 A2",
    sales: "80,000,000원",
    ad: "20,000,000원",
    roas: "4.00",
    progress: 48,
    progressText: "38,100,000원",
  },
  {
    id: "3",
    month: "2027-01",
    brand: "브랜드 A1",
    sales: "120,000,000원",
    ad: "24,000,000원",
    roas: "5.00",
    progress: null,
    progressText: "—",
  },
]

export const MONTHS = ["2026-12", "2027-01", "2027-02", "2027-03"].map((m) => ({
  value: m,
  label: m,
}))

export const BRANDS = [
  { value: "a1", label: "브랜드 A1" },
  { value: "a2", label: "브랜드 A2" },
]

export type Member = {
  id: string
  name: string
  role: "admin" | "viewer"
  kind: "demo" | "invited"
  seen: string
}

export const ROLE_NAME = { admin: "관리자", viewer: "조회자" } as const

export const MEMBERS: Member[] = [
  {
    id: "demo-a",
    name: "고객사 A 운영 담당자",
    role: "admin",
    kind: "demo",
    seen: "방금",
  },
  {
    id: "demo-a-viewer",
    name: "고객사 A 조회 담당자",
    role: "viewer",
    kind: "demo",
    seen: "2026-12-19 05:40",
  },
  {
    id: "inv-1",
    name: "재무 담당 한서윤",
    role: "admin",
    kind: "invited",
    seen: "2026-12-18 14:02",
  },
  {
    id: "inv-2",
    name: "마케팅 담당 오지훈",
    role: "viewer",
    kind: "invited",
    seen: "2026-12-17 09:30",
  },
]

export const MEMBERS_TOTAL = 43

export const MEMBERS_20: Member[] = Array.from({ length: 20 }, (_, i) =>
  i < MEMBERS.length
    ? MEMBERS[i]!
    : {
        id: `m${i}`,
        name: `매장 담당 ${i - 3}`,
        role: i % 3 === 0 ? "admin" : "viewer",
        kind: "invited",
        seen: `2026-12-${String(18 - (i % 10)).padStart(2, "0")} 1${i % 10}:00`,
      },
)

export const LONG_MEMBER =
  "오프라인 팝업 · 해외 직구 · 정기 구독관 운영을 함께 맡는 재무 · 정산 담당 한서윤"

export const PENDING = [
  {
    id: "p1",
    name: "물류 담당 문가람",
    role: "viewer" as const,
    by: "고객사 A 운영 담당자",
    until: "2026-12-25 10:12",
  },
]

export const INVITE_LINK = "https://demo.example/invite/a.9f2c7e1b4d8a…"
