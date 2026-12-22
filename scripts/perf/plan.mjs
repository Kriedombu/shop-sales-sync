// 성능 측정 데이터의 설계도와 생성기(뒤 순서 14 · REQ-51 · 결정 D-049 · 명세 data-model.md 「성능 측정 DB」 · T-104)
// - 판매 원본 300,000건(원본 한 줄 = 그 곳이 주는 판매 한 건 — P 주문 · C 판매 줄 · O 정산 줄 · L 주문) · 광고는 날마다 캠페인 줄
// - 몸통은 곳의 원본 꼴 그대로 만들고, 받기와 같은 정규화 함수(lib/collect/sources.mjs mallPRow …)로 원본 줄을 만든다
// - 씨앗 고정: (씨앗 · 곳 · 브랜드 · 날)마다 난수 흐름 하나 → 만드는 차례와 상관없이 같은 데이터
// - 건수는 비중대로 정확히 나눔(가장 큰 나머지) — 곳 · 브랜드 · 날 건수가 정한 값 그대로. 판정(judge)은 만든 뒤 DB에서 다시 센 값으로
// DB에 쓰지 않는다(seed.mjs가 씀) — 단위 시험(test/unit/perf-plan.test.mjs)이 30만 건을 그대로 만들어 판정한다
import { createHash } from "node:crypto"
import { addDays, kstStart } from "../../lib/collect/time.mjs"
import {
  adGRow,
  adMRow,
  mallCRow,
  mallLRow,
  mallORow,
  mallPRow,
} from "../../lib/collect/sources.mjs"

/** 씨앗 — 바꾸면 데이터가 바뀌고 README 절이 낡음 */
export const SEED = "sss-perf-1"
/** 데이터 마지막 날(한국 날짜 · 측정 기간의 끝) — 생성일을 씨앗과 함께 고정(돌린 날과 상관없이 같은 데이터) */
export const END_DAY = "2026-12-21"
export const DAYS = 90
export const FIRST_DAY = addDays(END_DAY, -(DAYS - 1))
export const SALES_TOTAL = 300_000

/** 판매 곳 비중(합 1) */
export const SALES_SHARE = /** @type {const} */ ({
  "mall-p": 0.4,
  "mall-c": 0.25,
  "mall-o": 0.2,
  "mall-l": 0.15,
})
/** 브랜드 비중 */
export const BRAND_SHARE = /** @type {const} */ ({ b1: 0.6, b2: 0.4 })
/** 토 · 일 · 월초 사흘의 늘어남(곱) */
export const WEEKEND_LIFT = 1.3
export const MONTH_START_LIFT = 1.2
/** 상품 수 · 인기 치우침(지프 지수) · 주문당 상품 줄 */
export const PRODUCTS = 200
export const ZIPF_S = 1.1
export const LINES = /** @type {const} */ ([1, 3])
/** 모의몰 P 주문의 취소 비율 — 원본 꼴에 취소 상태가 있는 곳은 P뿐(C · L은 칸이 없고 O는 취소 줄을 주지 않음 — 판정 J-74) */
export const CANCEL_RATE = 0.05
/** 광고 캠페인 줄 수(날마다 · 브랜드마다) */
export const AD_ROWS = /** @type {const} */ ({ "ad-g": 6, "ad-m": 4 })

export const SALES_CODES = /** @type {(keyof typeof SALES_SHARE)[]} */ (
  Object.keys(SALES_SHARE)
)
export const AD_CODES = /** @type {(keyof typeof AD_ROWS)[]} */ (
  Object.keys(AD_ROWS)
)
export const BRANDS = /** @type {(keyof typeof BRAND_SHARE)[]} */ (
  Object.keys(BRAND_SHARE)
)

/** 기간의 모든 날 */
export const DAY_LIST = Array.from({ length: DAYS }, (_, i) =>
  addDays(FIRST_DAY, i),
)

/** @param {string} day */
export const isWeekend = (day) => {
  const w = new Date(`${day}T00:00:00Z`).getUTCDay()
  return w === 0 || w === 6
}
/** @param {string} day */
export const isMonthStart = (day) => Number(day.slice(8, 10)) <= 3

/** 날의 무게 — 토 · 일 × 1.3 · 월초 사흘 × 1.2(겹치면 곱) */
export const dayWeight = (/** @type {string} */ day) =>
  (isWeekend(day) ? WEEKEND_LIFT : 1) *
  (isMonthStart(day) ? MONTH_START_LIFT : 1)

/**
 * 정수 n을 무게대로 나눔(가장 큰 나머지 — 합이 정확히 n · 같은 나머지는 앞 차례)
 * @param {number} n
 * @param {readonly number[]} weights
 */
export function apportion(n, weights) {
  const sum = weights.reduce((a, w) => a + w, 0)
  const raw = weights.map((w) => (n * w) / sum)
  const out = raw.map(Math.floor)
  let left = n - out.reduce((a, x) => a + x, 0)
  const order = raw
    .map((x, i) => ({ i, r: x - Math.floor(x) }))
    .sort((a, b) => b.r - a.r || a.i - b.i)
  for (const { i } of order) {
    if (left === 0) break
    out[i] += 1
    left -= 1
  }
  return out
}

/**
 * 판매 건수 표 — 곳 → 브랜드 → 날 → 건수(합이 정확히 total)
 * @param {number} [total]
 * @returns {Record<string, Record<string, number[]>>}
 */
export function salesCounts(total = SALES_TOTAL) {
  const bySource = apportion(
    total,
    SALES_CODES.map((c) => SALES_SHARE[c]),
  )
  const weights = DAY_LIST.map(dayWeight)
  /** @type {Record<string, Record<string, number[]>>} */
  const out = {}
  SALES_CODES.forEach((code, i) => {
    const byBrand = apportion(
      bySource[i],
      BRANDS.map((b) => BRAND_SHARE[b]),
    )
    out[code] = Object.fromEntries(
      BRANDS.map((b, j) => [b, apportion(byBrand[j], weights)]),
    )
  })
  return out
}

/** 씨앗 글 → 난수 흐름(mulberry32 — 0 이상 1 미만) */
export function rng(/** @type {string} */ key) {
  let a = createHash("sha256").update(key).digest().readUInt32LE(0)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
/** @param {() => number} r @param {number} lo @param {number} hi 끝 포함 */
const intIn = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1))

/** 상품 목록(순위 1이 가장 인기) */
export const PRODUCT_LIST = Array.from({ length: PRODUCTS }, (_, i) => ({
  sku: `PF-${String(i + 1).padStart(3, "0")}`,
  name: `측정 상품 ${String(i + 1).padStart(3, "0")}`,
}))
/** 지프 확률(순위 k ∝ 1/k^s) */
export const ZIPF_P = (() => {
  const w = PRODUCT_LIST.map((_, i) => 1 / (i + 1) ** ZIPF_S)
  const s = w.reduce((a, x) => a + x, 0)
  return w.map((x) => x / s)
})()
const ZIPF_CDF = ZIPF_P.reduce(
  (acc, p) => [...acc, (acc.at(-1) ?? 0) + p],
  /** @type {number[]} */ ([]),
)
/** @param {() => number} r */
function pickProduct(r) {
  const u = r()
  let lo = 0
  let hi = ZIPF_CDF.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((ZIPF_CDF[mid] ?? 1) < u) lo = mid + 1
    else hi = mid
  }
  return /** @type {(typeof PRODUCT_LIST)[number]} */ (PRODUCT_LIST[lo])
}

const pad = (/** @type {number} */ n, /** @type {number} */ w) =>
  String(n).padStart(w, "0")
/** 그날 안 시각(ms) */
const timeIn = (/** @type {() => number} */ r, /** @type {string} */ day) =>
  kstStart(day) + intIn(r, 0, 86_399) * 1000
/** 한국 시각 글 「2026-12-21T09:05:03+09:00」 */
const isoKst = (/** @type {number} */ t) =>
  `${new Date(t + 9 * 3_600_000).toISOString().slice(0, 19)}+09:00`
const dayNo = (/** @type {string} */ day) => DAY_LIST.indexOf(day) + 1

/**
 * 판매 곳 하나 · 브랜드 하나 · 하루의 원본 줄 n개(받기와 같은 정규화)
 * @param {string} code
 * @param {string} brand
 * @param {string} day
 * @param {number} n
 * @returns {import("../../lib/collect/queue.mjs").RawRow[]}
 */
export function salesRows(code, brand, day, n) {
  const r = rng(`${SEED}|${code}|${brand}|${day}`)
  const out = []
  for (let i = 1; i <= n; i += 1) {
    const t = timeIn(r, day)
    if (code === "mall-p") {
      const lines = Array.from({ length: intIn(r, LINES[0], LINES[1]) }, () => {
        const p = pickProduct(r)
        return {
          sku: p.sku,
          name: p.name,
          amount: intIn(r, 99, 890) * 100,
          qty: intIn(r, 1, 3),
        }
      })
      out.push(
        mallPRow({
          order_no: `${brand}-${day.replaceAll("-", "")}-${pad(i, 5)}`,
          ordered_at: isoKst(t),
          amount: lines.reduce((a, l) => a + l.amount, 0),
          status: r() < CANCEL_RATE ? "cancelled" : "paid",
          rev: 1,
          lines,
        }),
      )
    } else if (code === "mall-c") {
      const p = pickProduct(r)
      const w = intIn(r, 99, 1890) * 100
      out.push(
        mallCRow({
          id: dayNo(day) * 100_000 + i,
          sold_at: new Date(t).toISOString(),
          amount: (r() < 0.1 ? w - 0.5 : w).toFixed(2),
          updated_at: new Date(t + intIn(r, 0, 120) * 1000).toISOString(),
          product_code: p.sku,
          product_name: p.name,
          quantity: intIn(r, 1, 3),
        }),
      )
    } else if (code === "mall-o") {
      const total = intIn(r, 990, 18900) * 10
      const supply = Math.round(total / 1.1)
      out.push(
        mallORow({
          settle_no: `S${day.replaceAll("-", "")}${pad(i, 5)}`,
          settle_date: day,
          supply,
          vat: total - supply,
        }),
      )
    } else {
      const total = intIn(r, 99, 1890) * 100
      out.push(
        mallLRow({
          id: dayNo(day) * 100_000 + i,
          created_ms: t,
          updated_ms: t + intIn(r, 0, 600) * 1000,
          total_price: total,
          discount: r() < 0.2 ? intIn(r, 1, 5) * 1000 : 0,
        }),
      )
    }
  }
  return out
}

/**
 * 광고 곳 하나 · 브랜드 하나 · 하루의 캠페인 줄
 * @param {string} code
 * @param {string} brand
 * @param {string} day
 */
export function adRows(code, brand, day) {
  const r = rng(`${SEED}|${code}|${brand}|${day}`)
  const no = brand === "b1" ? 1 : 2
  const n = AD_ROWS[/** @type {keyof typeof AD_ROWS} */ (code)]
  return Array.from({ length: n }, (_, k) => {
    const imp = intIn(r, 1000, 50000)
    const clicks = Math.floor(imp * (0.005 + r() * 0.03))
    if (code === "ad-g") {
      const micros =
        intIn(r, 30_000, 600_000) * 1_000_000 + intIn(r, 0, 999_999)
      return adGRow(
        {
          campaign_id: `G${no}-${pad(k + 1, 2)}`,
          cost_micros: micros,
          impressions: imp,
          clicks,
          conversions_value_micros: Math.floor(micros * (1.5 + r() * 4.5)),
        },
        day,
        "final",
      )
    }
    const spend = intIn(r, 20_000, 400_000)
    return adMRow({
      date: day,
      ad_id: `M${no}-${pad(k + 1, 2)}`,
      campaign_id: `M${no}-C${Math.floor(k / 2) + 1}`,
      spend,
      impressions: imp,
      clicks,
      purchase_value: Math.round(spend * (1 + r() * 4)),
      version: 1,
    })
  })
}

/**
 * 판정에 쓰는 셈 — 생성기에서 센 것과 DB에서 다시 센 것(seed.mjs)이 같은 꼴
 * @typedef {{
 *   bySource: Record<string, number>,
 *   byBrand: Record<string, number>,
 *   byDay: Record<string, number>,
 *   pOrders: number,
 *   pCancelled: number,
 *   productLines: Record<string, number>,
 *   adRows: Record<string, number>,
 * }} Stats
 */

/** @returns {Stats} */
export const emptyStats = () => ({
  bySource: {},
  byBrand: {},
  byDay: {},
  pOrders: 0,
  pCancelled: 0,
  productLines: {},
  adRows: {},
})

/**
 * 원본 줄을 셈에 더함
 * @param {Stats} s
 * @param {string} code
 * @param {string} brand
 * @param {import("../../lib/collect/queue.mjs").RawRow} row
 */
export function count(s, code, brand, row) {
  const add = (
    /** @type {Record<string, number>} */ o,
    /** @type {string} */ k,
  ) => {
    o[k] = (o[k] ?? 0) + 1
  }
  if (code in AD_ROWS) return add(s.adRows, code)
  add(s.bySource, code)
  add(s.byBrand, `${code}|${brand}`)
  add(s.byDay, row.business_day)
  if (code === "mall-p") {
    s.pOrders += 1
    if (row.groups[0]?.status === "cancelled") s.pCancelled += 1
  }
  for (const g of row.groups)
    if (g.kind === "product") add(s.productLines, g.key)
}

/**
 * 정한 분포와 견줌 — 문제 글 목록(빈 목록이 통과 · E61)
 * @param {Stats} s
 * @param {number} [total]
 * @returns {string[]}
 */
export function judge(s, total = SALES_TOTAL) {
  /** @type {string[]} */
  const out = []
  const want = salesCounts(total)
  const sum = Object.values(s.bySource).reduce((a, x) => a + x, 0)
  if (sum !== total) out.push(`판매 원본 ${sum}건(정한 값 ${total})`)
  for (const code of SALES_CODES)
    for (const b of BRANDS) {
      const w = (want[code]?.[b] ?? []).reduce((a, x) => a + x, 0)
      const got = s.byBrand[`${code}|${b}`] ?? 0
      if (got !== w) out.push(`${code} ${b} ${got}건(정한 값 ${w})`)
    }
  const days = Object.keys(s.byDay).sort()
  if (days.length !== DAYS || days[0] !== FIRST_DAY || days.at(-1) !== END_DAY)
    out.push(
      `날 ${days.length}개 ${days[0]} – ${days.at(-1)}(정한 값 ${DAYS}개 ${FIRST_DAY} – ${END_DAY})`,
    )
  // 날 무게: 평일 평균에 견준 주말 · 월초(겹치지 않는 날만)
  const mean = (/** @type {(d: string) => boolean} */ f) => {
    const xs = DAY_LIST.filter(f).map((d) => s.byDay[d] ?? 0)
    return xs.reduce((a, x) => a + x, 0) / Math.max(xs.length, 1)
  }
  const plain = mean((d) => !isWeekend(d) && !isMonthStart(d))
  const weekend = mean((d) => isWeekend(d) && !isMonthStart(d)) / plain
  const start = mean((d) => !isWeekend(d) && isMonthStart(d)) / plain
  if (Math.abs(weekend - WEEKEND_LIFT) > 0.02)
    out.push(`주말 배수 ${weekend.toFixed(3)}(정한 값 ${WEEKEND_LIFT})`)
  if (Math.abs(start - MONTH_START_LIFT) > 0.02)
    out.push(`월초 배수 ${start.toFixed(3)}(정한 값 ${MONTH_START_LIFT})`)
  const cancel = s.pCancelled / Math.max(s.pOrders, 1)
  if (Math.abs(cancel - CANCEL_RATE) > 0.005)
    out.push(
      `P 취소 비율 ${(cancel * 100).toFixed(2)}%(정한 값 ${CANCEL_RATE * 100}%)`,
    )
  // 상품 치우침: 1위 상품 몫이 지프 확률 근처 · 상품이 고루 나옴
  const lines = Object.values(s.productLines).reduce((a, x) => a + x, 0)
  const top =
    (s.productLines[PRODUCT_LIST[0]?.sku ?? ""] ?? 0) / Math.max(lines, 1)
  const p1 = ZIPF_P[0] ?? 0
  if (Math.abs(top - p1) > Math.max(0.01, p1 * 0.1))
    out.push(
      `1위 상품 몫 ${(top * 100).toFixed(2)}%(지프 ${(p1 * 100).toFixed(2)}%)`,
    )
  if (Object.keys(s.productLines).length < PRODUCTS * 0.9)
    out.push(
      `나온 상품 ${Object.keys(s.productLines).length}개(정한 값 ${PRODUCTS}개)`,
    )
  for (const code of AD_CODES) {
    const w = AD_ROWS[code] * BRANDS.length * DAYS
    if ((s.adRows[code] ?? 0) !== w)
      out.push(`${code} 광고 줄 ${s.adRows[code] ?? 0}(정한 값 ${w})`)
  }
  return out
}

/**
 * 모든 계정 · 날의 원본 줄을 차례로(쓰는 쪽이 계정마다 모아 넣음) — 메모리에 다 들지 않게 하루씩
 * @param {number} [total]
 * @returns {Generator<{ code: string, brand: string, day: string, rows: import("../../lib/collect/queue.mjs").RawRow[] }>}
 */
export function* allRows(total = SALES_TOTAL) {
  const counts = salesCounts(total)
  for (const code of SALES_CODES)
    for (const brand of BRANDS)
      for (const [i, day] of DAY_LIST.entries())
        yield {
          code,
          brand,
          day,
          rows: salesRows(code, brand, day, counts[code]?.[brand]?.[i] ?? 0),
        }
  for (const code of AD_CODES)
    for (const brand of BRANDS)
      for (const day of DAY_LIST)
        yield { code, brand, day, rows: adRows(code, brand, day) }
}
