// 연결 「데이터 늦음」의 정한 때(재현 R-366 · 명세 spec/README.md 「데이터 늦음(곳 상태)」 · 협업 J-25)
// 고치기 전: 모든 곳을 한국 날짜로 견줘(한국 08:00부터 어제) UTC 날짜로 끊어 주는 매체 G가 날마다 08 – 20시에 「데이터 늦음」 —
//   06시 예약 때 UTC 날짜는 한국 어제라 G는 그저께까지만 받을 수 있다(명세 N4 · 블랙박스 7회차 「같은 매체 G가 정상 · 반영 전 · 데이터 늦음」)
import { describe, expect, it } from "vitest"
import { dueDay } from "../../lib/data/connections"
import { ADAPTERS } from "../../lib/collect/sources.mjs"

/** 한국 시각 2026-12-26 hh:mm의 ms @param {number} h @param {number} [m] */
const kst = (h, m = 0) => Date.UTC(2026, 11, 26, h - 9, m)

describe("R-366 데이터 늦음의 정한 때 — 곳의 날짜 기준을 따름", () => {
  it("한국 날짜인 곳: 08:00부터 어제 · 그 전은 그저께(앞 규칙과 같음)", () => {
    expect(dueDay(kst(7, 59), false)).toBe("2026-12-24")
    expect(dueDay(kst(8, 0), false)).toBe("2026-12-25")
    expect(dueDay(kst(19, 0), false)).toBe("2026-12-25")
    expect(dueDay(kst(23, 59), false)).toBe("2026-12-25")
    expect(dueDay(kst(0, 30), false)).toBe("2026-12-24")
  })

  it("UTC 날짜인 곳(매체 G): 20:00부터 어제 · 그 전은 그저께 — 10시에 반영 기준 그저께는 늦음 아님", () => {
    expect(dueDay(kst(10, 0), true)).toBe("2026-12-24")
    expect(dueDay(kst(19, 59), true)).toBe("2026-12-24")
    expect(dueDay(kst(20, 0), true)).toBe("2026-12-25")
    expect(dueDay(kst(0, 30), true)).toBe("2026-12-24")
  })

  it("날짜 기준은 수집기 한 곳에서 — API 곳 가운데 매체 G만 UTC", () => {
    expect(ADAPTERS["ad-g"].dayBasis).toBe("utc")
    for (const c of ["mall-p", "mall-c", "mall-o", "mall-l", "ad-m"])
      expect(ADAPTERS[c].dayBasis).toBeUndefined()
  })
})
