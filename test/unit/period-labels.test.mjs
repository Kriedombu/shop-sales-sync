// R-368(블랙박스 9회차) — 화면 글이 무엇을 가리키는지 흐려지던 꼴을 막는다
// - 지표 칸 증감 글의 견줌 이름이 고른 기간 이름과 같으면(「지난 30일」을 골랐는데 「▲ 1% 지난 30일보다」) 무엇과 견주는지 모른다
// - 화면에 넘긴 값을 그리지 않으면(수집 로그 띠의 마지막 실행 계기 · 시각) 누르지 않았는데 뜬 「1개 중 1개 끝」이 내가 돌린 것처럼 보인다
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { COPY } from "../../app/copy"

/** @param {string} p */
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")
const S = COPY.screens

describe("T-49 증감 글의 견줌 이름은 고른 기간 이름과 겹치지 않음(R-368)", () => {
  const presets = Object.values(S.sales.filter.presets)
  const compares = Object.values(S.sales.filter.compares)
  it("바로 앞 같은 길이(1 – 31일) · 작년 — 어느 견줌 이름도 기간 · 비교 기간 고르기의 이름과 같지 않음", () => {
    for (let d = 1; d <= 31; d++) {
      const than = S.sales.tiles.than("prev", d)
      expect(presets).not.toContain(than)
      expect(compares).not.toContain(than)
    }
    expect(S.sales.tiles.than("prev", 7)).toBe("직전 7일")
    expect(S.sales.tiles.than("prev", 1)).toBe("전날")
    expect(S.sales.tiles.up("2.8", S.sales.tiles.than("prev", 30))).toBe(
      "▲ 2.8% 직전 30일보다",
    )
  })
  it("README 말 풀이가 화면 글과 같은 말 — 「지난 N일」 · 「직전 N일보다」 · 「최근 N일」", () => {
    const readme = read("README.md")
    expect(readme).toMatch(
      /\*\*기간 이름\*\*: 통합 매출의 「지난 N일」은 어제까지/,
    )
    expect(readme).toContain("「직전 N일보다」")
    expect(readme).toContain("「최근 N일」은 오늘을 넣습니다")
    expect(S.sales.filter.presets.d7).toBe("지난 7일")
    expect(S.metrics.presets["7d"]).toBe("최근 7일")
  })
})

describe("T-42 수집 로그 맨 위 띠는 어느 실행의 것인지 밝힘(R-368)", () => {
  const view = read("app/(app)/collect/collect-view.tsx")
  it("화면에 넘긴 마지막 실행 값(Props.last)의 칸을 모두 그림 — 넘기고 버리는 칸이 없음", () => {
    const m = view.match(/\n {2}last: \{\n([\s\S]*?)\n {2}\} \| null/)
    expect(m).not.toBeNull()
    const fields = [...(m?.[1] ?? "").matchAll(/^\s+(\w+): /gm)].map(
      (x) => x[1],
    )
    expect(fields).toEqual(
      expect.arrayContaining(["trigger", "at", "jobs", "done", "failed"]),
    )
    for (const f of fields)
      expect(view).toMatch(new RegExp(`last\\??\\.${f}\\b`))
  })
  it("끝 요약 · 진행 띠 설명 첫머리에 「마지막 실행 〈시각〉 · 〈계기〉」", () => {
    expect(view).toMatch(
      /main === status && last \? C\.lastRun\(last\.at, last\.trigger\)/,
    )
    expect(S.collect.lastRun("12월 26일 오후 7:35", "예약")).toBe(
      "마지막 실행 12월 26일 오후 7:35 · 예약",
    )
  })
})
