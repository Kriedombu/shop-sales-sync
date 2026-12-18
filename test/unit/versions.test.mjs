// 먼저 순서 6 판정 표 V1-V8의 규칙 몫(plan a6-plan.md) — 판 규칙 순수 함수(lib/collect/versions.mjs)
// DB 시험(test/db/versions.test.mjs)과 e2e(test/e2e/versions.test.mjs)가 같은 함수를 페이지 트랜잭션 안에서 본다
import { describe, expect, it } from "vitest"
import { decide, rank } from "../../lib/collect/versions.mjs"

/** @returns {import("../../lib/collect/versions.mjs").Version} */
const v = (
  /** @type {string} */ raw_id,
  /** @type {{ revision?: number | null, revised_at?: string | null, amount?: string, day?: string }} */ o = {},
) => ({
  raw_id,
  revision: o.revision === undefined ? 1 : o.revision,
  revised_at: o.revised_at ?? null,
  business_day: o.day ?? "2026-12-01",
  amount_won: o.amount ?? "1000",
})

describe("규칙 1 version: 수정 버전이 큰 것", () => {
  it("지금 판이 없으면 받음", () => {
    const d = decide("version", null, [v("1")])
    expect(d).toMatchObject({ take: { raw_id: "1" }, stale: 0, conflicts: [] })
  })
  it("큰 버전이 이김 · 받은 차례와 무관(옛 판이 늦게 와도 지금 판 그대로 · stale)", () => {
    const cur = v("10", { revision: 2 })
    expect(
      decide("version", cur, [v("11", { revision: 3 })]).take?.raw_id,
    ).toBe("11")
    const late = decide("version", cur, [v("12", { revision: 1 })])
    expect(late).toMatchObject({ take: null, stale: 1, conflicts: [] })
  })
  it("한 페이지에 같은 외부 ID 여러 판(역순으로 옴): 가장 큰 판 · 작은 것은 stale 아님(차례로 견줘 올라감)", () => {
    const d = decide("version", null, [
      v("3", { revision: 3 }),
      v("1", { revision: 1 }),
      v("2", { revision: 2 }),
    ])
    expect(d.take?.raw_id).toBe("3")
    expect(d.stale).toBe(0)
  })
  it("한 페이지에 지금 판보다 작은 것 · 큰 것이 섞임: 큰 것 받음 · 작은 것 stale", () => {
    const d = decide("version", v("10", { revision: 2 }), [
      v("11", { revision: 1 }),
      v("12", { revision: 4 }),
    ])
    expect(d).toMatchObject({ take: { raw_id: "12" }, stale: 1 })
  })
  it("수정 버전이 없으면 멈춤(어댑터 잘못)", () => {
    expect(() => rank("version", v("1", { revision: null }))).toThrow()
  })
})

describe("규칙 2 time: 수정 시각이 늦은 것", () => {
  const at = (/** @type {string} */ s) => `2026-12-01T${s}:00.000Z`
  it("늦은 시각이 이김 · 이른 것은 stale", () => {
    const cur = v("10", { revised_at: at("02:00") })
    expect(
      decide("time", cur, [v("11", { revised_at: at("03:00") })]).take?.raw_id,
    ).toBe("11")
    expect(
      decide("time", cur, [v("12", { revised_at: at("01:00") })]),
    ).toMatchObject({ take: null, stale: 1 })
  })
  it("밀리초 차이도 견줌", () => {
    const cur = v("10", { revised_at: "2026-12-01T02:00:00.001Z" })
    expect(
      decide("time", cur, [v("11", { revised_at: "2026-12-01T02:00:00.002Z" })])
        .take?.raw_id,
    ).toBe("11")
  })
})

describe("규칙 3 none: 받은 시각(원본 id)이 늦은 것", () => {
  it("나중에 들어간 원본이 이김", () => {
    const d = decide("none", v("5", { revision: null }), [
      v("9", { revision: null }),
    ])
    expect(d.take?.raw_id).toBe("9")
  })
  it('원본 id는 큰 수(bigint)로 견줌 — 문자열 견줌이면 "10" < "9"', () => {
    const d = decide("none", v("9", { revision: null }), [
      v("10", { revision: null }),
    ])
    expect(d.take?.raw_id).toBe("10")
  })
})

describe("규칙 5: 판 정보가 같은데 내용이 다름 → 충돌(지금 판 그대로)", () => {
  it("version: same_revision 한 줄 · take 없음", () => {
    const cur = v("10", { revision: 2, amount: "1000" })
    const inc = v("11", { revision: 2, amount: "1200" })
    const d = decide("version", cur, [inc])
    expect(d.take).toBeNull()
    expect(d.conflicts).toEqual([
      { current: cur, incoming: inc, rule: "same_revision" },
    ])
  })
  it("time: same_revised_at", () => {
    const t = "2026-12-01T02:00:00.000Z"
    const d = decide("time", v("10", { revised_at: t }), [
      v("11", { revised_at: t }),
    ])
    expect(d.conflicts.map((c) => c.rule)).toEqual(["same_revised_at"])
    expect(d.take).toBeNull()
  })
  it("충돌 뒤 더 큰 판은 이김(V7)", () => {
    const cur = v("10", { revision: 2 })
    const d = decide("version", cur, [
      v("11", { revision: 2, amount: "1200" }),
      v("12", { revision: 3 }),
    ])
    expect(d.conflicts).toHaveLength(1)
    expect(d.take?.raw_id).toBe("12")
  })
  it("한 페이지 안 같은 판 둘(지금 판 없음): 먼저 받은 것(원본 id 작은 것)이 판 · 둘째는 충돌", () => {
    const d = decide("version", null, [
      v("21", { revision: 1, amount: "2" }),
      v("20", { revision: 1, amount: "1" }),
    ])
    expect(d.take?.raw_id).toBe("20")
    expect(
      d.conflicts.map((c) => [c.current.raw_id, c.incoming.raw_id]),
    ).toEqual([["20", "21"]])
  })
})
