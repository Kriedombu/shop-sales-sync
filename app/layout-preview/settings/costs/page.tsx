// SC-7 비용 · 목표의 상태 견본(먼저 순서 7-F · 그림 판정용) — LAYOUT_PREVIEW=1일 때만 열린다.
// 실제 화면(app/(app)/settings/costs/page.tsx)과 같은 부품(CostsView · CostsLoading)에 견본 데이터를 넣는다. 숫자는 지어낸 것
// 주소 /layout-preview/settings/costs?state=(없음 · empty · loading · error · forbidden · many · long · rejected · success)&tab=(fee_rate · cogs_rate · shipping_won · targets)
// 거절의 세션 만료는 견본이 없다 — 실제 화면이 로그인으로 넘긴다(test/e2e)
import {
  CostsLoading,
  CostsView,
  type Seed,
} from "@/app/(app)/settings/costs/costs-view"
import type { CostKind } from "@/lib/settings/rules"
import type {
  CostChangeView,
  CostKindView,
  CostsViewData,
  CostTab,
  TargetLineView,
} from "@/lib/settings/view"

const TODAY = "2026-12-19"
const PATH = "/layout-preview/settings/costs"
const LONG_CHANNEL =
  "모의몰 P(위탁 판매 · 해외 직구 포함 · 정산 주기 월 2회 · 수수료 별도 협의 채널)"
const LONG_BRAND =
  "브랜드 A1(고객사 A 온라인 사업부 · 자사몰 외 위탁 판매 채널 묶음)"

const BRANDS = [
  { id: "b1", name: "브랜드 A1" },
  { id: "b2", name: "브랜드 A2" },
]
const SOURCES = [
  { code: "mall-p", name: "모의몰 P", now: "10.5", from: "2026-11-01" },
  { code: "mall-c", name: "모의몰 C", now: "12", from: "2026-11-01" },
  { code: "mall-o", name: "모의몰 O", now: "8.8", from: "2026-12-01" },
  { code: "mall-l", name: "모의몰 L", now: "11", from: "2026-11-01" },
]

function changes(n: number, kind: CostKind): CostChangeView[] {
  const names =
    kind === "fee_rate" ? SOURCES.map((s) => s.name) : BRANDS.map((b) => b.name)
  return Array.from({ length: n }, (_, i) => {
    const day = String(28 - (i % 27)).padStart(2, "0")
    const v =
      kind === "shipping_won"
        ? String(3000 - (i % 5) * 100)
        : (10 + (i % 7) * 0.5).toString()
    return {
      id: String(i),
      from: `2026-${i < 9 ? "12" : "11"}-01`,
      target: names[i % names.length],
      value: v,
      prev: i % 3 === 2 ? null : kind === "shipping_won" ? "3200" : "9.5",
      by: "고객사 A 운영 담당자",
      at: `11월 ${day}일 16:20`,
    }
  })
}

function kinds(state: string, tab: CostTab): Record<CostKind, CostKindView> {
  const empty = state === "empty"
  const long = state === "long"
  const many = state === "many"
  const fee: CostKindView = {
    lines: SOURCES.map((s, i) => ({
      target: s.code,
      name: long && i === 0 ? LONG_CHANNEL : s.name,
      now: empty ? null : s.now,
      from: empty ? null : s.from,
    })),
    history: {
      total: empty ? 0 : many && tab === "fee_rate" ? 47 : 4,
      rows: empty
        ? []
        : changes(many && tab === "fee_rate" ? 20 : 4, "fee_rate"),
    },
  }
  const brand = (kind: CostKind, values: [string, string]): CostKindView => ({
    lines: BRANDS.map((b, i) => ({
      target: b.id,
      name: long && i === 0 ? LONG_BRAND : b.name,
      now: empty ? null : values[i],
      from: empty ? null : "2026-10-01",
    })),
    history: {
      total: empty ? 0 : many && tab === kind ? 33 : 2,
      rows: empty ? [] : changes(many && tab === kind ? 20 : 2, kind),
    },
  })
  return {
    fee_rate: fee,
    cogs_rate: brand("cogs_rate", ["35", "42"]),
    shipping_won: brand("shipping_won", ["3000", "2500"]),
  }
}

function targets(state: string): TargetLineView[] {
  if (state === "empty") return []
  const rows: TargetLineView[] = [
    {
      id: "2026-11:b1",
      month: "2026-11",
      brand: "b1",
      brandName: "브랜드 A1",
      sales: "140000000",
      ad: "28000000",
      roas: "5",
      actual: "151200000",
      progress: 108,
      started: true,
    },
    {
      id: "2026-12:b1",
      month: "2026-12",
      brand: "b1",
      brandName: state === "long" ? LONG_BRAND : "브랜드 A1",
      sales: "150000000",
      ad: "30000000",
      roas: "5",
      actual: "92400000",
      progress: 62,
      started: true,
    },
    {
      id: "2026-12:b2",
      month: "2026-12",
      brand: "b2",
      brandName: "브랜드 A2",
      sales: "80000000",
      ad: "20000000",
      roas: "4",
      actual: "38100000",
      progress: 48,
      started: true,
    },
    {
      id: "2027-01:b1",
      month: "2027-01",
      brand: "b1",
      brandName: "브랜드 A1",
      sales: "120000000",
      ad: "24000000",
      roas: null,
      actual: null,
      progress: null,
      started: false,
    },
  ]
  if (state !== "many") return rows
  return Array.from({ length: 24 }, (_, i) => ({
    ...rows[i % 4],
    id: `m${i}`,
    // 브랜드 × 달마다 한 줄(실제 목표의 열쇠) — 12달 × 두 브랜드
    month: `2027-${String(Math.floor(i / 2) + 1).padStart(2, "0")}`,
    brand: BRANDS[i % 2].id,
    brandName: BRANDS[i % 2].name,
    actual: null,
    progress: null,
    started: false,
  }))
}

function sample(state: string, tab: CostTab): CostsViewData {
  const err = state === "error"
  const empty = state === "empty"
  return {
    today: TODAY,
    role: state === "forbidden" ? "viewer" : "admin",
    tab,
    page: 1,
    anyCost: !empty,
    breakeven: err
      ? { ok: true, data: null }
      : {
          ok: true,
          data: empty
            ? null
            : {
                from: "2026-11-19",
                to: "2026-12-18",
                rows: [
                  {
                    brand: "b1",
                    name: state === "long" ? LONG_BRAND : "브랜드 A1",
                    margin: "47.7",
                    roas: "2.10",
                    why: "ok",
                  },
                  {
                    brand: "b2",
                    name: "브랜드 A2",
                    margin: "40.8",
                    roas: "2.45",
                    why: "ok",
                  },
                ],
              },
        },
    kinds: err ? { ok: false } : { ok: true, data: kinds(state, tab) },
    targets: err ? { ok: false } : { ok: true, data: targets(state) },
    brands: BRANDS,
    months: Array.from({ length: 13 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 10 + i, 1))
      return d.toISOString().slice(0, 7)
    }),
  }
}

const TABS: CostTab[] = ["fee_rate", "cogs_rate", "shipping_won", "targets"]

export default async function CostsPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; tab?: string }>
}) {
  const { state = "", tab: t } = await searchParams
  const tab = TABS.includes(t as CostTab) ? (t as CostTab) : "fee_rate"
  if (state === "loading") return <CostsLoading />
  const seed: Seed | undefined =
    state === "rejected" || state === "success" ? state : undefined
  return (
    <CostsView
      key={`${state}:${tab}`}
      data={sample(state, tab)}
      path={PATH}
      seed={seed}
    />
  )
}
