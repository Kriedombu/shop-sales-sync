// SC-2 통합 매출의 상태 견본(먼저 순서 7-E · 그림 판정용) — LAYOUT_PREVIEW=1일 때만 열린다.
// 실제 화면(app/(app)/page.tsx)과 같은 부품(SalesView · SalesLoading)에 견본 데이터를 넣는다. 숫자는 지어낸 것(실제 수집 결과 아님)
// 주소 /layout-preview/sales?state= 기본(없음 — 성공 + 경고 · 잠정 · 목표 진도) · empty · loading · error · forbidden · many · long · nocost
// · running(데모 상태 「수집 중」 — 요약 칸) · stale(경고 띠 「마지막 성공이 24시간보다 오래됨」) — 상태 명세 대조 T-45(test/e2e/states.test.mjs)
// AI 질문 서랍(SC-2.1 · SC-2.4 · SC-2.5 — 뒤 순서 12-E)은 &ask= empty · base · loading · error · rejected(너무 자주) · warn(근거 없는 숫자) ·
// many(20번) · live(실제 모드 띠) · nospike · proposal · three · long · done(실행됨 · 거절) · failed(실패 · 결과 모름) — 확인 창은 &dialog= open · pending ·
// error · already. 조회자는 state=forbidden과 함께. 견본 데이터는 ../agent/samples.ts
// 거절(세션 만료)은 견본이 없다 — 실제 화면이 로그인으로 넘긴다(test/e2e). 성공은 「해당 없음」(보기만 하는 화면)
import { dateText } from "kriedombu-ui"
import { addDays, byLargest, parseSalesQuery } from "@/lib/sales/query"
import { DEFAULT_TILES } from "@/lib/settings/rules"
import { periodTextOf, type SalesViewData } from "@/lib/sales/view"
import { SalesLoading, SalesView } from "@/app/(app)/sales-view"
import { askSample } from "../agent/samples"

const TODAY = "2026-12-19"
const LONG_BRAND =
  "브랜드 A1(고객사 A 온라인 사업부 · 자사몰 외 위탁 판매 채널 묶음)"
const LONG_PRODUCT =
  "브랜드 A1 겨울 한정 기획 세트(보습 크림 50ml + 수분 토너 150ml + 미니 파우치 증정 · 12월 출고분)"

const ok = <T,>(data: T) => ({ ok: true as const, data })
const fail = { ok: false as const }

function sample(state: string | undefined): SalesViewData {
  const many = state === "many"
  const long = state === "long"
  const noCost = state === "nocost"
  const p = parseSalesQuery(
    many
      ? { from: "2026-11-18", to: "2026-12-18" }
      : { from: "2026-12-12", to: "2026-12-18" },
    TODAY,
  )
  if (!p.ok) throw new Error(p.error)
  const q = long ? { ...p.value, brand: "b1" } : p.value
  const days = many ? 31 : 7
  const trend = Array.from({ length: days }, (_, i) => {
    const d = addDays(q.from, i)
    const base = 1_180_000_000 + ((i * 37) % 11) * 31_000_000
    return {
      from: d,
      to: d,
      label: dateText(d, { style: "short", today: TODAY }),
      range: dateText(d, { style: "short", today: TODAY }),
      sales: base,
      adCost: Math.round(base * 0.041),
      hasSales: true,
      hasAd: true,
      provisional: i === days - 1,
      compareSales: Math.round(base * 0.93),
      compareFrom: addDays(d, -days),
      compareTo: addDays(d, -days),
      compareRange: dateText(addDays(d, -days), {
        style: "short",
        today: TODAY,
      }),
    }
  })
  // 지표 칸 = 추이 합(견본도 화면 안 숫자끼리 맞게)
  const sales = trend.reduce((x, r) => x + r.sales, 0)
  const spend = trend.reduce((x, r) => x + r.adCost, 0)
  const ratio = (n: number, d: number) => (n / d).toFixed(2)
  const contribution = Math.round(sales * 0.19)
  const part = (share: number) => Math.round(sales * share)
  const err = state === "error"
  return {
    today: TODAY,
    query: q,
    queryError: null,
    role: state === "forbidden" ? "viewer" : "admin",
    hasAny: state !== "empty",
    periodText: periodTextOf(q.from, q.to, TODAY),
    days,
    reflected: "2026-12-15",
    tiles:
      state === "forbidden"
        ? DEFAULT_TILES
        : DEFAULT_TILES.map((t) => ({ ...t, pinned: t.id === "sales" })),
    filters: ok({
      brands: [
        { id: "b1", name: long ? LONG_BRAND : "브랜드 A1" },
        { id: "b2", name: "브랜드 A2" },
      ],
      products: [
        { key: "A1-01", name: "브랜드 A1 상품 01" },
        { key: "A1-02", name: "브랜드 A1 상품 02" },
      ],
      campaigns: [
        { key: "G1-01", name: "매체 G 겨울 기획" },
        { key: "M1-08", name: "매체 M 재방문" },
      ],
    }),
    summary: ok({
      hasData: true,
      has: { sales: true, ad: true },
      noCosts: noCost,
      oneSided: null,
      compare: { from: addDays(q.from, -days), to: addDays(q.from, -1) },
      metrics: {
        sales: { value: sales, change: "8.4" },
        ad_cost: { value: spend, change: "3.1" },
        roas: { value: ratio(sales, spend), change: "5.1" },
        simple_profit: { value: sales - spend, change: "8.6" },
        net_profit: noCost
          ? { value: null, change: null }
          : { value: contribution - spend, change: "-2.3" },
        contribution: noCost
          ? { value: null, change: null }
          : { value: contribution, change: "4.0" },
        breakeven_roas: noCost
          ? { value: null, change: null }
          : { value: ratio(sales, contribution), change: "1.8" },
        reported_roas: { value: "27.80", change: "-1.2" },
      },
      missing: { cogs: false, fee: false, shipping: true },
      cancelled: { count: 41, won: 3_812_000 },
      targets: noCost
        ? []
        : [
            {
              metric: "sales",
              month: "12월",
              target: 19_600_000_000,
              actual: 16_934_400_000,
              pct: "86.4",
            },
            {
              metric: "ad_cost",
              month: "12월",
              target: 820_000_000,
              actual: 583_840_000,
              pct: "71.2",
            },
          ],
    }),
    trend: ok(trend),
    channels: err
      ? fail
      : ok(
          // 줄 순서는 실제 읽기 층과 같은 byLargest(매출 큰 순)
          byLargest(
            (
              [
                ["mall-c", "모의몰 C", part(0.255), 21_504, "ok"],
                [
                  "mall-l",
                  long ? `모의몰 L · ${LONG_BRAND}` : "모의몰 L",
                  part(0.166),
                  14_021,
                  "failed",
                ],
                ["mall-o", "모의몰 O", part(0.231), 19_483, "retry"],
                [
                  "mall-p",
                  "모의몰 P",
                  sales - part(0.255) - part(0.166) - part(0.231),
                  29_289,
                  "ok",
                ],
              ] as const
            ).map(([source, name, sales, orders, status]) => ({
              source,
              name,
              sales,
              orders,
              hasData: true,
              status,
              lastSuccessAt:
                source === "mall-l" ? "12.15 오후 6:09" : "12.19 오전 6:15",
              reflected:
                source === "mall-o"
                  ? "2026-12-16"
                  : source === "mall-l"
                    ? "2026-12-15"
                    : "2026-12-18",
            })),
            (r) => r.sales,
          ),
        ),
    ads: ok(
      byLargest(
        [
          {
            source: "ad-g",
            name: "매체 G",
            adCost: 201_402_000,
            impressions: 4_820_114,
            clicks: 91_402,
            reportedRoas: "31.20",
            hasData: true,
            provisional: true,
            status: "ok",
            lastSuccessAt: "12.19 오전 6:15",
            reflected: "2026-12-17",
          },
          {
            source: "ad-m",
            name: "매체 M",
            adCost: 147_803_330,
            impressions: 2_104_820,
            clicks: 40_218,
            reportedRoas: "23.10",
            hasData: true,
            provisional: false,
            status: "ok",
            lastSuccessAt: "12.19 오전 6:14",
            reflected: "2026-12-18",
          },
        ],
        (r) => r.adCost,
      ),
    ),
    products: ok([
      {
        key: "A1-01",
        name: long ? LONG_PRODUCT : "브랜드 A1 상품 01",
        sales: part(0.285),
        orders: 24_021,
        quantity: 31_402,
      },
      {
        key: "A1-02",
        name: "브랜드 A1 상품 02",
        sales: part(0.217),
        orders: 18_304,
        quantity: 20_118,
      },
      {
        key: "A2-01",
        name: "브랜드 A2 상품 01",
        sales: part(0.145),
        orders: 12_218,
        quantity: 13_002,
      },
      {
        key: "none",
        name: "",
        sales: sales - part(0.285) - part(0.217) - part(0.145),
        orders: 29_754,
        quantity: 0,
      },
    ]),
    status: ok({
      lastSuccessAt:
        state === "stale" ? "12월 17일 오후 11:40" : "12월 19일 오전 6:15",
      stale: state === "stale",
      running: state === "running" ? 2 : 0,
      retry: 1,
      failed: 1,
      checks: 2,
    }),
  }
}

export default async function SalesPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; ask?: string; dialog?: string }>
}) {
  const { state, ask, dialog } = await searchParams
  if (state === "loading")
    return (
      <SalesLoading
        period={{
          period: periodTextOf("2026-12-12", "2026-12-18", TODAY),
          days: 7,
        }}
      />
    )
  const sampleAsk = askSample(ask, dialog)
  return (
    <SalesView
      data={sample(state)}
      ask={{
        mode: ask === "live" ? "live" : "mock",
        ...(sampleAsk ? { sample: sampleAsk } : {}),
      }}
    />
  )
}
