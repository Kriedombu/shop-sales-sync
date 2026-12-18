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
      return ts
        .map((t, i) => ({
          _t: t,
          order_no: `${compact(day)}-${pad(i + 1, 4)}`,
          ordered_at: isoKst(t),
          amount: won(r),
          status: r() < 0.03 ? "cancelled" : "paid",
          rev: 1,
        }))
        .filter((x) => x._t <= now)
        .map(strip)
    }
    case "mall-c": {
      const ts = times(r, n, kstStart(day))
      return ts
        .map((t, i) => {
          const w = won(r)
          const half = r() < 0.1
          const upd = t + intIn(r, 0, 120000)
          return {
            _u: upd,
            id: dayIndex(day) * 1000 + i + 1,
            sold_at: new Date(t).toISOString(),
            amount: (half ? w - 0.5 : w).toFixed(2),
            updated_at: new Date(upd).toISOString(),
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
      return Array.from({ length: n }, (_, k) => {
        const w = intIn(r, 30000, 600000)
        const micros = w * 1_000_000 + intIn(r, 0, 999_999)
        const imp = intIn(r, 1000, 50000)
        const clicks = Math.floor(imp * (0.005 + r() * 0.035))
        return {
          campaign_id: `G${brandNo(brand)}-${pad(k + 1, 2)}`,
          cost_micros: Math.floor(micros * frac),
          impressions: Math.floor(imp * frac),
          clicks: Math.floor(clicks * frac),
        }
      })
    }
    case "ad-m": {
      if (day >= kstDay(now)) return []
      return Array.from({ length: n }, (_, k) => {
        const imp = intIn(r, 800, 40000)
        return {
          date: day,
          ad_id: `M${brandNo(brand)}-${pad(k + 1, 2)}`,
          spend: intIn(r, 20000, 400000),
          impressions: imp,
          clicks: Math.floor(imp * (0.004 + r() * 0.03)),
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
 * @returns {{ items: Item[], staleKeys: Set<string> }} staleKeys: 바뀌기 전 판으로 되돌린 건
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
  if (stale)
    for (const [k, prev] of before)
      if (m.has(k)) {
        m.set(k, prev)
        staleKeys.add(k)
      }
  return { items: [...m.values()], staleKeys }
}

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
    case "mall-p":
      return {
        ...x,
        amount: to100(Number(x.amount) * f),
        rev: Number(x.rev) + 1,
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
    case "mall-p":
      return { ...x, amount: Number(x.amount) + 1000 }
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
