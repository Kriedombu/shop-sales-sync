// 묶음 줄(결정 7-3 ①)과 모의몰 P 상품 줄(C4)의 불변식: 상품별 합 = 주문 금액 = 채널 합(T-52)
import { describe, expect, it } from "vitest"
import { orderGroups } from "../../lib/collect/sources.mjs"
import {
  baseItems,
  rescaleLines,
  reviseItem,
  sameRevisionDifferent,
  splitLines,
} from "../../lib/mock/data.mjs"
import { rng } from "../../lib/mock/util.mjs"

const sum = (/** @type {{ amount_won: number }[]} */ g) =>
  g.reduce((a, x) => a + x.amount_won, 0)

describe("orderGroups — 주문 한 건 → 묶음 줄", () => {
  it("상품 줄 합이 금액보다 작으면 나머지를 「상품 정보 없음」 한 줄로", () => {
    const g = orderGroups(10000, false, [
      { key: "A1-01", name: "상품 01", amount: 6000, qty: 2 },
      { key: "A1-02", name: "상품 02", amount: 3000, qty: 1 },
    ])
    expect(g.map((x) => [x.kind, x.key, x.amount_won, x.qty])).toEqual([
      ["product", "A1-01", 6000, 2],
      ["product", "A1-02", 3000, 1],
      ["none", "", 1000, 0],
    ])
    expect(sum(g)).toBe(10000)
  })

  it("상품 줄 합 = 금액이면 「상품 정보 없음」 줄이 없음", () => {
    const g = orderGroups(9000, false, [
      { key: "A1-01", name: "상품 01", amount: 9000, qty: 1 },
    ])
    expect(g.map((x) => x.kind)).toEqual(["product"])
  })

  it("상품 칸이 없는 곳은 금액 전부가 「상품 정보 없음」 한 줄", () => {
    const g = orderGroups(12345, false, [])
    expect(g).toHaveLength(1)
    expect(g[0]).toMatchObject({ kind: "none", amount_won: 12345 })
  })

  it("취소 주문은 금액 0 · 취소 전 금액은 orig · 상태 cancelled", () => {
    const g = orderGroups(10000, true, [
      { key: "A1-01", name: "상품 01", amount: 7000, qty: 1 },
    ])
    expect(
      g.map((x) => [x.kind, x.status, x.amount_won, x.orig_amount_won]),
    ).toEqual([
      ["product", "cancelled", 0, 7000],
      ["none", "cancelled", 0, 3000],
    ])
  })
})

describe("모의몰 P 상품 줄", () => {
  it("splitLines: 1-3줄 · 상품 겹치지 않음 · 합 = 금액 · 음수 없음(씨앗 2,000개)", () => {
    for (let i = 0; i < 2000; i++) {
      const r = rng(`t|${i}`)
      const amount = 9900 + 100 * Math.floor(r() * 1792)
      const lines = splitLines(amount, r, "a", "b1")
      expect(lines.length).toBeGreaterThanOrEqual(1)
      expect(lines.length).toBeLessThanOrEqual(3)
      expect(new Set(lines.map((l) => l.sku)).size).toBe(lines.length)
      expect(lines.reduce((a, l) => a + l.amount, 0)).toBe(amount)
      for (const l of lines) expect(l.amount).toBeGreaterThanOrEqual(0)
    }
  })

  it("rescaleLines: 합 = 새 금액 · 음수 없음", () => {
    const lines = [
      { sku: "x", amount: 3300 },
      { sku: "y", amount: 6700 },
    ]
    for (const amount of [0, 1, 999, 10000, 12345, 250000]) {
      const out = /** @type {{ amount: number }[]} */ (
        rescaleLines(lines, amount)
      )
      expect(out.reduce((a, l) => a + l.amount, 0)).toBe(amount)
      for (const l of out) expect(l.amount).toBeGreaterThanOrEqual(0)
    }
  })

  it("며칠 뒤 바뀐 금액(F07) · 같은 판 다른 금액(F11)도 상품 줄 합 = 주문 금액", () => {
    const now = Date.parse("2026-12-19T12:00:00+09:00")
    const items = baseItems("mall-p", "a", "b1", "2026-12-15", now)
    expect(items.length).toBeGreaterThan(0)
    const r = rng("revise")
    for (const x of items) {
      for (const y of [
        reviseItem("mall-p", x, now, r),
        sameRevisionDifferent("mall-p", x),
      ]) {
        const lines = /** @type {{ amount: number }[]} */ (y.lines)
        expect(lines.reduce((a, l) => a + l.amount, 0)).toBe(y.amount)
      }
    }
  })
  it("같은 상품 두 줄은 한 줄로 합침(상품별 주문 수 = 주문 단위)", () => {
    const g = orderGroups(5000, false, [
      { key: "A1-01", name: "가", amount: 1000, qty: 1 },
      { key: "A1-01", name: "가", amount: 2000, qty: 2 },
      { key: "A1-02", name: "나", amount: 2000, qty: 1 },
    ])
    expect(g.map((x) => [x.kind, x.key, x.amount_won, x.qty])).toEqual([
      ["product", "A1-01", 3000, 3],
      ["product", "A1-02", 2000, 1],
    ])
  })
})
