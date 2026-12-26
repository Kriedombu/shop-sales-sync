// R-367(블랙박스 8회차) — 추이 줄 「잠정」 · 한쪽 거르기의 ROAS 까닭이 보이는 표에만 있고 다른 표현에는 빠지던 꼴을 막는다
// - 화면 일별 표 · 그래프 점 이름(툴팁 제목 · 화면 낭독기 숨은 표의 줄 머리 — kui AreaChart가 range를 씀) · 내보낸 파일이 trendMarks 하나로 가른다
// - 한쪽에만 걸리는 거르기면 일 · 주 · 월 표 설명 끝에 지표 칸과 같은 까닭
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { COPY } from "../../app/copy"

/** @param {string} p */
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")
const view = read("app/(app)/sales-view.tsx")
const exp = read("lib/export/sales.ts")
/** 함수 몸 — 이름부터 다음 맨 앞 줄의 함수 · 상수까지 */
/** @param {string} src @param {string} head */
const body = (src, head) => {
  const i = src.indexOf(head)
  expect(i).toBeGreaterThan(-1)
  const rest = src.slice(i + head.length)
  const end = rest.search(/\n(?:export )?(?:function|const) /)
  return end < 0 ? rest : rest.slice(0, end)
}

describe("T-45 추이 「잠정」은 trendMarks 하나로(R-367)", () => {
  it("화면 일별 표: 매출 · 광고비 잠정 배지가 trendMarks에서 — r.provisional · pendingOf를 따로 보지 않음", () => {
    const cols = body(view, "function dailyCols(")
    expect(cols).toMatch(/trendMarks\(r, reflected\)/)
    expect(cols).not.toMatch(/r\.provisional/)
    expect(cols).not.toMatch(/pendingOf\(/)
  })
  it("그래프 점 이름: 받는 중인 날은 「(잠정)」 — C.chart.point(range, trendMarks(...).sales)", () => {
    expect(view).toMatch(
      /range: C\.chart\.point\(\s*r\.range,\s*trendMarks\(r, data\.reflected\)\.sales,?\s*\)/,
    )
    expect(COPY.screens.sales.chart.point("12.26", true)).toBe("12.26(잠정)")
    expect(COPY.screens.sales.chart.point("12.26", false)).toBe("12.26")
  })
  it("내보낸 파일: 일 · 주 · 월 표 「잠정」 칸이 trendMarks · 화면과 같은 반영 기준(tableReflected)", () => {
    expect(exp).toMatch(/yes\(anyMark\(trendMarks\(r, reflected\)\)\)/)
    expect(exp).toMatch(/tableReflected\(s\.db, q, today\)/)
  })
})

describe("T-45 한쪽 거르기의 표 ROAS 까닭(R-367)", () => {
  it("일 · 주 · 월 표 설명 끝에 지표 칸과 같은 글(T.oneSided[k](ROAS))", () => {
    expect(view).toMatch(/T\.oneSided\[k\]\(C\.daily\.cols\.roas\)/)
    expect(view).toMatch(/oneSidedOf\(q\),?\s*\)\}/)
    expect(COPY.screens.sales.tiles.oneSided.product("ROAS")).toBe(
      "상품으로 거르면 광고비를 상품별로 나눌 수 없어 ROAS를 내지 않습니다",
    )
  })
})
