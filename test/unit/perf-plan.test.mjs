// 성능 측정 데이터의 설계도 · 생성기(scripts/perf/plan.mjs) — T-104(생성 쪽 · DB에서 다시 센 쪽은 test/db/perf.test.mjs)
// 30만 건을 메모리에서 그대로 만들어 정한 분포 판정을 통과하는지 · 같은 씨앗이면 같은 데이터인지 · 판정이 틀린 분포를 잡는지
import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import {
  BRANDS,
  CANCEL_RATE,
  DAYS,
  END_DAY,
  FIRST_DAY,
  SALES_CODES,
  SALES_SHARE,
  SALES_TOTAL,
  allRows,
  apportion,
  count,
  emptyStats,
  judge,
  salesCounts,
  salesRows,
} from "../../scripts/perf/plan.mjs"

/** 전체를 한 번 만들어 셈 · 내용 해시 */
function build(/** @type {number} */ total = SALES_TOTAL) {
  const s = emptyStats()
  const h = createHash("sha256")
  let n = 0
  for (const c of allRows(total))
    for (const r of c.rows) {
      count(s, c.code, c.brand, r)
      h.update(`${c.code}|${c.brand}|${JSON.stringify(r)}\n`)
      n += 1
    }
  return { s, n, hash: h.digest("hex") }
}

const full = build()

describe("성능 측정 데이터 30만 건(T-104 생성 쪽)", () => {
  it("판매 원본이 정확히 300,000건 · 곳 비중 · 브랜드 60 : 40 · 90일 · 분포 판정 통과", () => {
    expect(Object.values(full.s.bySource).reduce((a, x) => a + x, 0)).toBe(
      SALES_TOTAL,
    )
    for (const code of SALES_CODES)
      expect(full.s.bySource[code]).toBe(SALES_TOTAL * SALES_SHARE[code])
    for (const code of SALES_CODES)
      expect(full.s.byBrand[`${code}|b1`]).toBe(
        (SALES_TOTAL * SALES_SHARE[code] * 3) / 5,
      )
    expect(Object.keys(full.s.byDay).sort()).toHaveLength(DAYS)
    expect(Object.keys(full.s.byDay).sort()[0]).toBe(FIRST_DAY)
    expect(Object.keys(full.s.byDay).sort().at(-1)).toBe(END_DAY)
    expect(judge(full.s)).toEqual([])
  })

  it("같은 씨앗이면 같은 데이터(두 번 만든 내용 해시가 같음)", () => {
    expect(build().hash).toBe(full.hash)
  })

  it("판정은 틀린 분포를 잡는다 — 건수 · 취소 비율 · 상품 치우침 · 날", () => {
    const bad = structuredClone(full.s)
    bad.bySource["mall-p"] = (bad.bySource["mall-p"] ?? 0) - 1
    bad.byBrand["mall-p|b1"] = (bad.byBrand["mall-p|b1"] ?? 0) - 1
    expect(judge(bad).join("\n")).toMatch(/판매 원본 299999건/)
    const cancel = structuredClone(full.s)
    cancel.pCancelled = Math.round(cancel.pOrders * (CANCEL_RATE + 0.02))
    expect(judge(cancel).join("\n")).toMatch(/P 취소 비율/)
    const flat = structuredClone(full.s)
    for (const k of Object.keys(flat.productLines)) flat.productLines[k] = 100
    expect(judge(flat).join("\n")).toMatch(/1위 상품 몫/)
    const short = structuredClone(full.s)
    delete short.byDay[END_DAY]
    expect(judge(short).join("\n")).toMatch(/날 89개/)
    const weekend = structuredClone(full.s)
    for (const d of Object.keys(weekend.byDay)) weekend.byDay[d] = 1000 // 날 무게 없음
    expect(judge(weekend).join("\n")).toMatch(/주말 배수/)
  })

  it("건수 나누기는 합이 정확하고 무게대로", () => {
    expect(apportion(10, [1, 1, 1])).toEqual([4, 3, 3])
    expect(apportion(7, [0.6, 0.4])).toEqual([4, 3])
    const c = salesCounts(SALES_TOTAL)
    for (const code of SALES_CODES)
      for (const b of BRANDS) expect(c[code]?.[b]).toHaveLength(DAYS)
  })

  it("원본 꼴 → 받기와 같은 정규화: P 취소 주문은 0원 · 상품 줄 + 상품 정보 없음 줄의 합 = 주문 금액", () => {
    const rows = salesRows("mall-p", "b1", END_DAY, 400)
    const cancelled = rows.filter((r) => r.groups[0]?.status === "cancelled")
    expect(cancelled.length).toBeGreaterThan(0)
    for (const r of cancelled) expect(r.amount_won).toBe(0)
    for (const r of rows.filter((x) => x.groups[0]?.status === "normal"))
      expect(r.groups.reduce((a, g) => a + g.amount_won, 0)).toBe(r.amount_won)
    // 다른 곳도 받기 정규화를 지남(외부 ID · 날)
    for (const code of SALES_CODES.filter((c) => c !== "mall-p")) {
      const xs = salesRows(code, "b2", END_DAY, 20)
      expect(new Set(xs.map((x) => x.external_id)).size).toBe(20)
      for (const x of xs) expect(x.business_day).toBe(END_DAY)
    }
  })
})
