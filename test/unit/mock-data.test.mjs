// 모의 서버 기본 데이터(결정 4-3) · 바뀜 얹기 — DB 없이(lib/mock/data.mjs는 순수 함수)
import { describe, expect, it } from "vitest"
import {
  applyChanges,
  baseItems,
  extKey,
  reviseItem,
  sameRevisionDifferent,
  showsStale,
} from "../../lib/mock/data.mjs"
import { MOCK_SOURCES } from "../../lib/mock/sources.mjs"
import { addDays, kstDay, rng, utcDay } from "../../lib/mock/util.mjs"

// 시각을 박아 둔다(한국 2026-12-18 12:00)
const NOW = Date.parse("2026-12-18T03:00:00Z")
const TODAY = kstDay(NOW)
const past = (/** @type {number} */ n) => addDays(TODAY, -n)

describe("기본 데이터", () => {
  it("같은 (고객사, 브랜드, 곳, 날짜)는 늘 같고 하나만 달라도 다름", () => {
    for (const { code } of MOCK_SOURCES) {
      const day = code === "ad-g" ? addDays(utcDay(NOW), -3) : past(3)
      const one = baseItems(code, "a", "b1", day, NOW)
      expect(baseItems(code, "a", "b1", day, NOW)).toEqual(one)
      // 지난 날은 지금 시각이 달라도 같음(앱을 다시 띄워도 같음)
      expect(baseItems(code, "a", "b1", day, NOW + 3600000)).toEqual(one)
      expect(baseItems(code, "b", "b1", day, NOW)).not.toEqual(one)
      expect(baseItems(code, "a", "b2", day, NOW)).not.toEqual(one)
      expect(baseItems(code, "a", "b1", addDays(day, -1), NOW)).not.toEqual(one)
    }
  })

  it("지난 날의 하루 건수는 정한 범위 안(O는 취소를 빼 범위 아래로 갈 수 있음)", () => {
    for (const s of MOCK_SOURCES)
      for (let n = 1; n < 60; n++) {
        const day = s.code === "ad-g" ? addDays(utcDay(NOW), -n) : past(n)
        const len = baseItems(s.code, "a", "b1", day, NOW).length
        const [lo, hi] = s.dailyCount
        expect(len).toBeLessThanOrEqual(hi)
        if (s.code !== "mall-o") expect(len).toBeGreaterThanOrEqual(lo)
      }
  })

  it("외부 ID는 하루 안에서 하나", () => {
    for (const { code } of MOCK_SOURCES) {
      const items = baseItems(code, "a", "b1", past(4), NOW)
      const keys = items.map((x) => extKey(code, x))
      expect(new Set(keys).size).toBe(keys.length)
    }
  })

  it("오늘은 지금까지만 · 매체 M은 어제까지 · 매체 G 오늘은 지금까지의 비율", () => {
    const p = baseItems("mall-p", "a", "b1", TODAY, NOW)
    expect(p.length).toBeGreaterThan(0)
    for (const x of p)
      expect(Date.parse(String(x.ordered_at))).toBeLessThanOrEqual(NOW)
    expect(p.length).toBeLessThan(
      baseItems("mall-p", "a", "b1", TODAY, NOW + 86400000).length,
    )
    expect(baseItems("ad-m", "a", "b1", TODAY, NOW)).toEqual([])
    const g = baseItems("ad-g", "a", "b1", utcDay(NOW), NOW)
    const full = baseItems("ad-g", "a", "b1", utcDay(NOW), NOW + 86400000)
    expect(g).toHaveLength(6)
    expect(Number(g[0].cost_micros)).toBeLessThan(Number(full[0].cost_micros))
  })

  it("칸 꼴: P 한국 시각 · C 소수 문자열 · O 공급가 + 부가세 · G 마이크로", () => {
    const [p] = baseItems("mall-p", "a", "b1", past(2), NOW)
    expect(p.ordered_at).toMatch(/\+09:00$/)
    const [c] = baseItems("mall-c", "a", "b1", past(2), NOW)
    expect(c.amount).toMatch(/^\d+\.\d{2}$/)
    expect(c.sold_at).toMatch(/Z$/)
    for (const o of baseItems("mall-o", "a", "b1", past(2), NOW))
      expect(Math.abs(Number(o.supply) * 0.1 - Number(o.vat))).toBeLessThan(2)
    const [g] = baseItems("ad-g", "a", "b1", addDays(utcDay(NOW), -2), NOW)
    expect(Number(g.cost_micros)).toBeGreaterThan(1_000_000)
  })
})

describe("바뀜 얹기", () => {
  const base = baseItems("mall-p", "a", "b1", past(3), NOW)
  const [x, y, z] = base
  const r = rng("시험")
  const revised = reviseItem("mall-p", x, NOW, r)

  it("끼어듦 · 빠짐 · 금액 바뀜을 먼저 생긴 것부터 얹음", () => {
    const added = { ...y, order_no: "new-1" }
    const { items } = applyChanges("mall-p", base, [
      {
        day: past(3),
        external_id: "new-1",
        kind: "insert",
        item: added,
        prev: null,
      },
      {
        day: past(3),
        external_id: String(z.order_no),
        kind: "remove",
        item: null,
        prev: z,
      },
      {
        day: past(3),
        external_id: String(x.order_no),
        kind: "revise",
        item: revised,
        prev: x,
      },
    ])
    expect(items).toHaveLength(base.length)
    expect(items.find((i) => i.order_no === "new-1")).toEqual(added)
    expect(items.find((i) => i.order_no === z.order_no)).toBeUndefined()
    expect(items.find((i) => i.order_no === x.order_no)).toEqual(revised)
  })

  it("옛 판(F08): 금액이 바뀐 건만 바뀌기 전 판으로 · 되돌린 키를 돌려줌", () => {
    const changes = /** @type {const} */ ([
      {
        day: past(3),
        external_id: String(x.order_no),
        kind: "revise",
        item: revised,
        prev: x,
      },
    ])
    const fresh = applyChanges("mall-p", base, [...changes])
    expect(fresh.staleKeys.size).toBe(0)
    const stale = applyChanges("mall-p", base, [...changes], { stale: true })
    expect(stale.items.find((i) => i.order_no === x.order_no)).toEqual(x)
    expect([...stale.staleKeys]).toEqual([String(x.order_no)])
    // 바뀐 뒤 빠진 건은 옛 판으로도 되살리지 않음
    const gone = applyChanges(
      "mall-p",
      base,
      [
        ...changes,
        {
          day: past(3),
          external_id: String(x.order_no),
          kind: "remove",
          item: null,
          prev: revised,
        },
      ],
      { stale: true },
    )
    expect(gone.items.find((i) => i.order_no === x.order_no)).toBeUndefined()
    expect(gone.staleKeys.size).toBe(0)
  })

  // R-301: 매체 M 광고 ID는 날마다 되풀이 — 외부 ID로 견주면 옛 판이 없는 앞 쪽에서 한 번뿐인 사고를 씀
  it("옛 판(F08) 쪽 판정: 옛 판 건이 실제로 든 쪽만 — 다른 날의 같은 광고 ID가 든 쪽은 아님(매체 M)", () => {
    const days = [6, 5, 4, 3, 2, 1].map(past)
    const day = past(2)
    const m = baseItems("ad-m", "a", "b1", day, NOW)[4]
    const changes = new Map([
      [
        day,
        [
          {
            day,
            external_id: extKey("ad-m", m),
            kind: /** @type {const} */ ("revise"),
            item: reviseItem("ad-m", m, NOW, r),
            prev: m,
          },
        ],
      ],
    ])
    /** @type {Record<string, unknown>[]} */
    const items = []
    /** @type {Set<Record<string, unknown>>} */
    const staleItems = new Set()
    for (const d of days) {
      const x = applyChanges(
        "ad-m",
        baseItems("ad-m", "a", "b1", d, NOW),
        changes.get(d) ?? [],
        { stale: true },
      )
      items.push(...x.items)
      for (const s of x.staleItems) staleItems.add(s)
    }
    // 모의 서버 매체 M 쪽 자르기와 같은 차례(날 · 광고 ID) · 한 쪽 50건
    items.sort(
      (a, b) =>
        String(a.date).localeCompare(String(b.date)) ||
        String(a.ad_id).localeCompare(String(b.ad_id)),
    )
    const [p1, p2] = [items.slice(0, 50), items.slice(50, 100)]
    expect(p1.some((x) => x.ad_id === m.ad_id)).toBe(true) // 함정: 같은 ID가 첫 쪽에도 있음
    expect(showsStale(p1, staleItems)).toBe(false)
    expect(showsStale(p2, staleItems)).toBe(true)
    expect(p2.find((x) => staleItems.has(x))).toEqual(m)
  })

  it("금액 바뀜(F07): 금액이 달라지고 판 정보가 오름 · 수정 시각 곳은 지금으로", () => {
    expect(revised.amount).not.toBe(x.amount)
    expect(revised.rev).toBe(2)
    const [c] = baseItems("mall-c", "a", "b1", past(3), NOW)
    expect(reviseItem("mall-c", c, NOW, r).updated_at).toBe(
      new Date(NOW).toISOString(),
    )
    const [l] = baseItems("mall-l", "a", "b1", past(3), NOW)
    expect(reviseItem("mall-l", l, NOW, r).updated_ms).toBe(NOW)
    const [m] = baseItems("ad-m", "a", "b1", past(3), NOW)
    expect(reviseItem("ad-m", m, NOW, r).version).toBe(2)
  })

  it("금액 바뀜(F07) — 수정 정보가 없는 곳(O · G)은 금액만 바뀌고 다른 칸은 그대로", () => {
    const [o] = baseItems("mall-o", "a", "b1", past(3), NOW)
    const o2 = reviseItem("mall-o", o, NOW, r)
    expect(Object.keys(o2).sort()).toEqual(Object.keys(o).sort())
    expect([o2.settle_no, o2.settle_date]).toEqual([o.settle_no, o.settle_date])
    expect(Number(o2.supply) + Number(o2.vat)).not.toBe(
      Number(o.supply) + Number(o.vat),
    )
    const [g] = baseItems("ad-g", "a", "b1", addDays(utcDay(NOW), -3), NOW)
    const g2 = reviseItem("ad-g", g, NOW, r)
    expect(Object.keys(g2).sort()).toEqual(Object.keys(g).sort())
    expect([g2.campaign_id, g2.impressions, g2.clicks]).toEqual([
      g.campaign_id,
      g.impressions,
      g.clicks,
    ])
    expect(g2.cost_micros).not.toBe(g.cost_micros)
  })

  it("같은 판 다른 내용(F11 · F12): 판 정보는 그대로 · 금액만 다름", () => {
    const p = sameRevisionDifferent("mall-p", x)
    expect([p.rev, p.amount !== x.amount]).toEqual([x.rev, true])
    const [c] = baseItems("mall-c", "a", "b1", past(3), NOW)
    const c2 = sameRevisionDifferent("mall-c", c)
    expect([c2.updated_at, c2.amount !== c.amount]).toEqual([
      c.updated_at,
      true,
    ])
  })
})
