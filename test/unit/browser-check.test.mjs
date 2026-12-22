// 브라우저 점검(scripts/browser-check)의 판정 · 표 — 브라우저 없이. 엔진 셋 점검 자체는 pnpm verify:browser
import { describe, expect, it } from "vitest"
import {
  classify,
  exitCode,
  table,
} from "../../scripts/browser-check/limits.mjs"

const KNOWN_LIMITS = [
  {
    id: "12 글자",
    engine: "webkit",
    match: /머리 [0-9]+px/,
    why: "견본",
  },
]

describe("브라우저 점검 판정", () => {
  it("결함 줄이 알려진 한계의 꼴 · 엔진과 맞을 때만 「한계」", () => {
    const o = { known: KNOWN_LIMITS, useLimits: true }
    expect(
      classify("12 글자 200%", "webkit", "결함", "머리 40px", o).verdict,
    ).toBe("한계")
    expect(
      classify("12 글자 200%", "chromium", "결함", "머리 40px", o).verdict,
    ).toBe("결함")
    expect(
      classify("12 글자 200%", "webkit", "결함", "본문 40px", o).verdict,
    ).toBe("결함")
    expect(
      classify("12 글자 200%", "webkit", "통과", "머리 40px", o).verdict,
    ).toBe("통과")
  })
  it("LIMITS=0(useLimits false)이면 한계를 쓰지 않음 — 위반 주입 · 전체 보기", () => {
    expect(
      classify("12 글자 200%", "webkit", "결함", "머리 40px", {
        known: KNOWN_LIMITS,
        useLimits: false,
      }).verdict,
    ).toBe("결함")
  })
  it("결함 · 확인 못 함이 있으면 종료 코드 1 · 관찰 · 한계 · 통과만이면 0", () => {
    const r = (/** @type {any} */ verdict) => ({
      id: "x",
      engine: "chromium",
      verdict,
      detail: "",
    })
    expect(exitCode([r("통과"), r("관찰"), r("한계")])).toBe(0)
    expect(exitCode([r("통과"), r("결함")])).toBe(1)
    expect(exitCode([r("확인 못 함")])).toBe(1)
  })
  it("점검 × 엔진 표 — 줄이 여럿이면 판정별 수 · 없는 칸은 —", () => {
    const t = table(
      [
        { id: "1 뒤로", engine: "chromium", verdict: "통과", detail: "" },
        { id: "1 뒤로", engine: "chromium", verdict: "결함", detail: "" },
        { id: "1 뒤로", engine: "webkit", verdict: "통과", detail: "" },
      ],
      ["chromium", "firefox", "webkit"],
    )
    expect(t).toContain("| 1 뒤로 | **결함** 1 · 통과 1 | — | 통과 |")
  })
})
