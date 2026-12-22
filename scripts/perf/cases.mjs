// 성능 측정 경우 목록(뒤 순서 14 · 결정 D-049) — 순서 10 지표 SQL 목록(test/sql-catalog.mjs)의 SC-2 경우 가운데 집계 표를 읽는 것 모두를
// 기간(7 · 30 · 90일)을 받는 꼴로 고정한다. 데이터 유무 · 거르기 목록 · 수집 상태는 뺌(명세 — 집계 표를 재는 것이 아니거나 집계 표와 무관)
// 90일은 통합 매출 화면의 기간 상한(31일 · lib/sales/query.ts MAX_DAYS)을 넘는다 — 주소 검사를 거치지 않고 읽기 함수에 바로 넘겨
// 30만 건 전체를 읽는 부하를 잼(README에 적음)
// 앱의 TypeScript 읽기 함수를 그대로 부르므로 vitest로 돈다(scripts/perf/measure.run.mjs · test/db/perf-doc.test.mjs)
import * as R from "../../lib/sales/read"
import { parseSalesQuery } from "../../lib/sales/query"
import { addDays } from "../../lib/collect/time.mjs"

export const PERIODS = /** @type {const} */ ([7, 30, 90])

/**
 * @param {string} today 한국 날짜(데이터 마지막 날)
 * @param {number} days 기간 길이(오늘까지)
 * @param {{ product: string, campaign: string }} keys 거르기 값
 * @returns {{ id: string, title: string, run: (db: import("@prisma/client").PrismaClient) => Promise<unknown> }[]}
 */
export function perfCases(today, days, keys) {
  const from = addDays(today, -(days - 1))
  /** @param {Record<string, string>} params */
  const q = (params) => {
    // 기간은 주소 검사(31일 상한)를 거치지 않고 넣음 — 나머지 거르기는 앱과 같은 검사로
    const r = parseSalesQuery({ ...params, from: today, to: today }, today)
    if (!r.ok) throw new Error(`조건을 만들지 못함 ${JSON.stringify(params)}`)
    return { ...r.value, from, to: today }
  }
  const base = q({ compare: "prev" })
  const period = { from, to: today }
  return [
    {
      id: "summary",
      title: "지표 칸 · 비교 기간 · 비용 · 손익",
      run: (db) => R.summary(db, base),
    },
    {
      id: "targets",
      title: "목표 진도",
      run: (db) => R.targetProgress(db, base),
    },
    {
      id: "trend",
      title: "추이 그래프(일별 · 비교 기간)",
      run: (db) => R.trend(db, base, today),
    },
    {
      id: "channels",
      title: "채널별 표",
      run: (db) => R.channels(db, base, today),
    },
    { id: "ads", title: "매체별 표", run: (db) => R.ads(db, base, today) },
    { id: "products", title: "상품별 표", run: (db) => R.products(db, base) },
    {
      id: "totals-brand",
      title: "기간 합 — 브랜드 하나",
      run: (db) => R.totals(db, q({ brand: "b1" }), period),
    },
    {
      id: "totals-product",
      title: "기간 합 — 상품 거르기",
      run: (db) => R.totals(db, q({ product: keys.product }), period),
    },
    {
      id: "totals-campaign",
      title: "기간 합 — 캠페인 거르기",
      run: (db) => R.totals(db, q({ campaign: keys.campaign }), period),
    },
    {
      id: "totals-status",
      title: "기간 합 — 주문 상태 「정상」",
      run: (db) => R.totals(db, q({ status: "normal" }), period),
    },
  ]
}
