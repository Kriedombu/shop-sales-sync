// 모의 서버의 기본 데이터(결정 4-3): (고객사, 브랜드, 곳, 날짜)를 씨앗으로 늘 같게 만든다. DB에는 쌓지 않는다.
// 바뀜(끼어든 건 · 빠진 건 · 금액 바뀜 — mock.change)은 이 위에 얹는다. 이 파일은 DB를 모른다(순수 함수).
import { sourceOf } from "./sources.mjs"
import {
  addDays,
  dayIndex,
  intIn,
  isoKst,
  kstDay,
  kstStart,
  rng,
  utcDay,
  utcStart,
} from "./util.mjs"

const DAY_MS = 86400000

/**
 * @typedef {Record<string, unknown>} Item
 * @typedef {{ day: string, external_id: string, kind: "insert" | "remove" | "revise", item: Item | null, prev: Item | null }} Change
 */

/** 주문 금액: 9,900-189,000원 · 100원 단위 */
function won(/** @type {() => number} */ r) {
  return 9900 + 100 * intIn(r, 0, 1791)
}

const compact = (/** @type {string} */ day) => day.replaceAll("-", "").slice(2)
const pad = (/** @type {number} */ n, /** @type {number} */ w) =>
  String(n).padStart(w, "0")

/** 하루치 시각들(오름차순) */
function times(
  /** @type {() => number} */ r,
  /** @type {number} */ n,
  /** @type {number} */ start,
) {
  return Array.from(
    { length: n },
    () => start + intIn(r, 0, 86399) * 1000,
  ).sort((a, b) => a - b)
}

/** 안쪽에서만 쓴 칸을 지움 */
function strip(/** @type {Record<string, unknown>} */ x) {
  /** @type {Item} */
  const o = {}
  for (const [k, v] of Object.entries(x)) if (!k.startsWith("_")) o[k] = v
  return o
}

/** 브랜드 번호(b1 → 1) */
const brandNo = (/** @type {string} */ brand) => brand.replace(/\D/g, "") || "0"

/** 고객사 · 브랜드마다 상품 12개(먼저 순서 7 · C4). 모의몰 P · C가 같은 목록에서 고른다 — 지어낸 이름 */
export const PRODUCTS_PER_BRAND = 12

/**
 * @param {string} tenant
 * @param {string} brand
 * @param {number} k 1-12
 */
export function productOf(tenant, brand, k) {
  const tag = `${tenant.toUpperCase()}${brandNo(brand)}`
  return {
    code: `${tag}-${pad(k, 2)}`,
    name: `브랜드 ${tag} 상품 ${pad(k, 2)}`,
  }
}

/**
 * 주문 금액을 상품 줄 1-3개로 나눈다. 줄 금액의 합 = 주문 금액(마지막 줄이 나머지)
 * @param {number} amount
 * @param {() => number} r
 * @param {string} tenant
 * @param {string} brand
 */
export function splitLines(amount, r, tenant, brand) {
  const n = intIn(r, 1, 3)
  const ks = new Set()
  while (ks.size < n) ks.add(intIn(r, 1, PRODUCTS_PER_BRAND))
  const w = [...ks].map(() => intIn(r, 1, 5))
  const total = w.reduce((a, b) => a + b, 0)
  return [...ks]
    .map((k, i) => {
      const p = productOf(tenant, brand, k)
      return { sku: p.code, name: p.name, qty: intIn(r, 1, 3), weight: w[i] }
    })
    .map((x, i, all) => {
      const { weight, ...line } = x
      const amt =
        i === all.length - 1
          ? 0
          : Math.floor((amount * weight) / total / 100) * 100
      return { ...line, amount: amt }
    })
    .map((x, i, all) =>
      i === all.length - 1
        ? {
            ...x,
            amount: amount - all.slice(0, -1).reduce((a, y) => a + y.amount, 0),
          }
        : x,
    )
}

/**
 * 금액이 바뀐 주문의 상품 줄을 새 금액에 맞춰 다시 나눈다(합 = 새 금액 · 마지막 줄이 나머지)
 * @param {unknown} lines
 * @param {number} amount
 */
export function rescaleLines(lines, amount) {
  if (!Array.isArray(lines) || lines.length === 0) return lines
  const old = lines.reduce((a, x) => a + Number(x.amount), 0)
  const scaled = lines.map((x) => ({
    ...x,
    amount: old > 0 ? Math.floor((Number(x.amount) * amount) / old) : 0,
  }))
  const head = scaled.slice(0, -1).reduce((a, x) => a + x.amount, 0)
  scaled[scaled.length - 1].amount = amount - head
  return scaled
}

/**
 * 하루치 기본 데이터. day는 매체 G만 UTC 날짜 · 나머지는 한국 날짜.
 * 오늘은 지금 시각까지 생긴 건만 · 매체 G 오늘은 지금까지의 비율로 · 매체 M은 어제까지
 * @param {string} code 곳
 * @param {string} tenant
 * @param {string} brand
 * @param {string} day
 * @param {number} now 지금(ms)
 * @returns {Item[]}
 */
export function baseItems(code, tenant, brand, day, now) {
  const src = sourceOf(code)
  if (!src) return []
  const r = rng(`${tenant}|${brand}|${code}|${day}`)
  const [lo, hi] = src.dailyCount
  const n = intIn(r, lo, hi)
  switch (code) {
    case "mall-p": {
      const ts = times(r, n, kstStart(day))
      // 상품 칸은 따로 둔 난수 흐름에서(먼저 순서 7 — 앞서 있던 칸의 값은 바뀌지 않음)
      const rx = rng(`${tenant}|${brand}|${code}|${day}|items`)
      return ts
        .map((t, i) => {
          const amount = won(r)
          return {
            _t: t,
            order_no: `${compact(day)}-${pad(i + 1, 4)}`,
            ordered_at: isoKst(t),
            amount,
            status: r() < 0.03 ? "cancelled" : "paid",
            rev: 1,
            lines: splitLines(amount, rx, tenant, brand),
          }
        })
        .filter((x) => x._t <= now)
        .map(strip)
    }
    case "mall-c": {
      const ts = times(r, n, kstStart(day))
      const rx = rng(`${tenant}|${brand}|${code}|${day}|items`)
      return ts
        .map((t, i) => {
          const w = won(r)
          const half = r() < 0.1
          const upd = t + intIn(r, 0, 120000)
          const p = productOf(tenant, brand, intIn(rx, 1, PRODUCTS_PER_BRAND))
          return {
            _u: upd,
            id: dayIndex(day) * 1000 + i + 1,
            sold_at: new Date(t).toISOString(),
            amount: (half ? w - 0.5 : w).toFixed(2),
            updated_at: new Date(upd).toISOString(),
            product_code: p.code,
            product_name: p.name,
            quantity: intIn(rx, 1, 3),
          }
        })
        .filter((x) => x._u <= now)
        .map(strip)
    }
    case "mall-o": {
      const ts = times(r, n, kstStart(day))
      return ts
        .map((t, i) => {
          const total = won(r)
          const cancelled = r() < 0.03
          const supply = Math.round(total / 1.1)
          return {
            _t: t,
            _x: cancelled,
            settle_no: `S${compact(day)}${pad(i + 1, 3)}`,
            settle_date: day,
            supply,
            vat: total - supply,
          }
        })
        .filter((x) => x._t <= now && !x._x)
        .map(strip)
    }
    case "mall-l": {
      const ts = times(r, n, kstStart(day))
      return ts
        .map((t, i) => {
          const total = won(r)
          const discount = r() < 0.2 ? intIn(r, 1, 5) * 1000 : 0
          return {
            id: dayIndex(day) * 1000 + i + 1,
            created_ms: t,
            updated_ms: t + intIn(r, 0, 600) * 1000,
            total_price: total,
            discount: Math.min(discount, total - 100),
          }
        })
        .filter((x) => x.updated_ms <= now)
    }
    case "ad-g": {
      const today = utcDay(now)
      if (day > today) return []
      const frac = day === today ? (now - utcStart(day)) / DAY_MS : 1
      const rx = rng(`${tenant}|${brand}|${code}|${day}|items`)
      return Array.from({ length: n }, (_, k) => {
        const w = intIn(r, 30000, 600000)
        const micros = w * 1_000_000 + intIn(r, 0, 999_999)
        const imp = intIn(r, 1000, 50000)
        const clicks = Math.floor(imp * (0.005 + r() * 0.035))
        // 매체가 보고한 전환 매출(C13): 광고비의 1.5-6배
        const roas = 1.5 + rx() * 4.5
        return {
          campaign_id: `G${brandNo(brand)}-${pad(k + 1, 2)}`,
          cost_micros: Math.floor(micros * frac),
          impressions: Math.floor(imp * frac),
          clicks: Math.floor(clicks * frac),
          conversions_value_micros: Math.floor(micros * frac * roas),
        }
      })
    }
    case "ad-m": {
      if (day >= kstDay(now)) return []
      const rx = rng(`${tenant}|${brand}|${code}|${day}|items`)
      return Array.from({ length: n }, (_, k) => {
        const imp = intIn(r, 800, 40000)
        const spend = intIn(r, 20000, 400000)
        return {
          date: day,
          ad_id: `M${brandNo(brand)}-${pad(k + 1, 2)}`,
          // 광고 셋이 한 캠페인(C9 캠페인으로 거르기)
          campaign_id: `M${brandNo(brand)}-C${Math.floor(k / 3) + 1}`,
          spend,
          impressions: imp,
          clicks: Math.floor(imp * (0.004 + r() * 0.03)),
          // 매체가 보고한 전환 매출(C13): 광고비의 1-5배
          purchase_value: Math.round(spend * (1 + rx() * 4)),
          version: 1,
        }
      })
    }
    default:
      return []
  }
}

/** 곳마다의 외부 ID(하루 안에서 하나) */
export function extKey(/** @type {string} */ code, /** @type {Item} */ x) {
  switch (code) {
    case "mall-p":
      return String(x.order_no)
    case "mall-o":
      return String(x.settle_no)
    case "ad-g":
      return String(x.campaign_id)
    case "ad-m":
      return String(x.ad_id)
    // 뒤 순서 13 — 정산서 · 은행(recon-data.mjs)
    case "settle-p":
    case "settle-c":
    case "settle-o":
    case "settle-l":
      return String(x.settle_id)
    case "bank-k":
      return String(x.txn_id)
    default:
      return String(x.id)
  }
}

/**
 * 하루치에 바뀜을 얹는다. stale이면 금액이 바뀐 건을 바뀌기 전 판으로(사고 F08)
 * @param {string} code
 * @param {Item[]} base
 * @param {Change[]} changes 그날의 바뀜(먼저 생긴 것부터)
 * @param {{ stale?: boolean }} [opts]
 * @returns {{ items: Item[], staleKeys: Set<string>, staleItems: Set<Item> }} staleKeys: 바뀌기 전 판으로 되돌린 건의
 *   외부 ID(그날 안에서만 하나 — 매체 M 광고 ID는 날마다 되풀이) · staleItems: 되돌린 건 그 자체(items 안의 객체)
 */
export function applyChanges(code, base, changes, { stale = false } = {}) {
  /** @type {Map<string, Item>} */
  const m = new Map(base.map((x) => [extKey(code, x), x]))
  /** @type {Map<string, Item>} 마지막 금액 바뀜의 바뀌기 전 판 */
  const before = new Map()
  for (const c of changes) {
    if (c.kind === "remove") {
      m.delete(c.external_id)
      before.delete(c.external_id)
    } else if (c.item) {
      m.set(c.external_id, c.item)
      if (c.kind === "revise" && c.prev) before.set(c.external_id, c.prev)
      else before.delete(c.external_id)
    }
  }
  /** @type {Set<string>} */
  const staleKeys = new Set()
  /** @type {Set<Item>} */
  const staleItems = new Set()
  if (stale)
    for (const [k, prev] of before)
      if (m.has(k)) {
        m.set(k, prev)
        staleKeys.add(k)
        staleItems.add(prev)
      }
  return { items: [...m.values()], staleKeys, staleItems }
}

/**
 * 이번 응답(쪽)에 바뀌기 전 판이 실제로 들어 있나(사고 F08을 이 쪽에서 쓸지).
 * 외부 ID로 견주지 않고 건 그 자체로 견준다 — 매체 M 광고 ID는 날마다 되풀이라 ID로 견주면
 * 다른 날의 같은 광고가 든 앞 쪽에서 한 번뿐인 사고를 써 버린다(R-301 · 재현 기록)
 * @param {Item[]} shown 쪽 자르기가 고른 건(목록의 객체 그대로)
 * @param {Set<Item>} staleItems applyChanges(…, { stale: true })의 staleItems
 */
export const showsStale = (shown, staleItems) =>
  shown.some((x) => staleItems.has(x))

/**
 * 며칠 뒤 바뀌는 정산(사고 F07): 금액을 5-20% 바꾸고, 수정 정보가 있는 곳은 판 정보를 올린다
 * @param {string} code
 * @param {Item} x
 * @param {number} now
 * @param {() => number} r
 * @returns {Item}
 */
export function reviseItem(code, x, now, r) {
  const f = 1 + (r() < 0.5 ? -1 : 1) * (0.05 + r() * 0.15)
  const to100 = (/** @type {number} */ v) =>
    Math.max(100, Math.round(v / 100) * 100)
  switch (code) {
    case "mall-p": {
      const amount = to100(Number(x.amount) * f)
      return {
        ...x,
        amount,
        rev: Number(x.rev) + 1,
        lines: rescaleLines(x.lines, amount),
      }
    }
    case "mall-c":
      return {
        ...x,
        amount: to100(Number(x.amount) * f).toFixed(2),
        updated_at: new Date(now).toISOString(),
      }
    case "mall-o": {
      const total = to100((Number(x.supply) + Number(x.vat)) * f)
      const supply = Math.round(total / 1.1)
      return { ...x, supply, vat: total - supply }
    }
    case "mall-l":
      return {
        ...x,
        total_price: to100(Number(x.total_price) * f),
        updated_ms: now,
      }
    case "ad-g":
      return { ...x, cost_micros: Math.round(Number(x.cost_micros) * f) }
    case "ad-m":
      return {
        ...x,
        spend: to100(Number(x.spend) * f),
        version: Number(x.version) + 1,
      }
    default:
      return x
  }
}

/**
 * 판 정보는 그대로 두고 금액만 바꾼 건(사고 F11 · F12)
 * @param {string} code
 * @param {Item} x
 * @returns {Item}
 */
export function sameRevisionDifferent(code, x) {
  switch (code) {
    case "mall-p": {
      const amount = Number(x.amount) + 1000
      return { ...x, amount, lines: rescaleLines(x.lines, amount) }
    }
    case "ad-m":
      return { ...x, spend: Number(x.spend) + 1000 }
    case "mall-c":
      return { ...x, amount: (Number(x.amount) + 1000).toFixed(2) }
    case "mall-l":
      return { ...x, total_price: Number(x.total_price) + 1000 }
    default:
      return x
  }
}

/** 기본 데이터가 있는 날(오늘 포함 60일)의 첫날 */
export function windowStart(
  /** @type {number} */ now,
  /** @type {number} */ days,
) {
  return addDays(kstDay(now), -(days - 1))
}
