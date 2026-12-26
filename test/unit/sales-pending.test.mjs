// 받는 중인 날이 든 기간의 「잠정」 규칙(R-341 — R-330의 빈틈) · 비용 칸 안내 글(R-339)
// 블랙박스 2회차: 오늘 하루만 고르면 06시분 숫자가 「▼75.0% 전날보다」로 띠 없이 보였음(0 – 06시의 기본 「어제」도 같음)
import { describe, expect, it } from "vitest"
import { COPY } from "../../app/copy"
import { pendingOf } from "../../lib/sales/query"

/** 고치기 전 띠 조건(앞쪽은 받은 때만) — 위반 주입 견본 */
const oldBand = (
  /** @type {string | null} */ reflected,
  /** @type {string} */ from,
  /** @type {string} */ to,
) => reflected !== null && to > reflected && from <= reflected

describe("pendingOf — 고른 기간과 반영 기준", () => {
  it("다 받음 · 뒤쪽만 받는 중 · 기간 전체가 받는 중", () => {
    expect(pendingOf("2026-12-23", "2026-12-17", "2026-12-23")).toBe("none")
    expect(pendingOf("2026-12-23", "2026-12-18", "2026-12-24")).toBe("tail")
    expect(pendingOf("2026-12-23", "2026-12-24", "2026-12-24")).toBe("all")
    expect(pendingOf("2026-12-22", "2026-12-23", "2026-12-23")).toBe("all") // 0 – 06시의 「어제」
    expect(pendingOf(null, "2026-12-24", "2026-12-24")).toBe("none")
  })
  it("띠는 none이 아니면 뜸 — 옛 조건은 기간 전체가 받는 중에서 띠를 놓침(옛 꼴 빨강 견본)", () => {
    const cases = [
      ["2026-12-23", "2026-12-18", "2026-12-24"],
      ["2026-12-23", "2026-12-24", "2026-12-24"],
      ["2026-12-22", "2026-12-23", "2026-12-23"],
    ]
    for (const [r, f, t] of cases) expect(pendingOf(r, f, t)).not.toBe("none")
    expect(cases.map(([r, f, t]) => oldBand(r, f, t))).toEqual([
      true,
      false,
      false,
    ])
  })
  it("띠 글 — 뒤쪽만 · 전체 · 증감 끝 「(잠정)」", () => {
    const P = COPY.screens.sales.partial
    expect(P.title("12.23")).toContain("그 뒤 날은 잠정")
    expect(P.allTitle("12.23")).toContain("모두 잠정")
    expect(P.change("▼ 75.0% 전날보다")).toBe("▼ 75.0% 전날보다(잠정)")
  })
})

describe("비용 칸 안내는 칸 이름을 담음(R-339)", () => {
  it("순이익 · 공헌이익 · 손익분기 ROAS 마다 제 이름 · 조사", () => {
    const T = COPY.screens.sales.tiles
    for (const id of /** @type {const} */ ([
      "net_profit",
      "contribution",
      "breakeven_roas",
    ])) {
      const name = T.names[id]
      expect(T.noCosts(name)).toContain(`${name}`)
      expect(T.noCostsViewer(name)).toContain(`${name}`)
    }
    expect(T.noCosts("공헌이익")).toBe(
      "비용을 넣으면 공헌이익을 볼 수 있습니다",
    )
    expect(T.noCosts("손익분기 ROAS")).toBe(
      "비용을 넣으면 손익분기 ROAS를 볼 수 있습니다",
    )
  })
})

/** 화면이 잠정 판단을 pendingOf 하나로 하는지 — 띠 · 칸 증감 · 일별 표 셋(옛 꼴: 띠 조건을 그 자리에서 다시 씀).
 *  일별 표 · 그래프는 pendingOf를 부르는 trendMarks로(R-367 — 내보낸 파일과 같은 판정) @param {string} src */
export function pendingViolations(src) {
  const bad = []
  if (/q\.from <= data\.reflected/.test(src))
    bad.push("띠 조건을 그 자리에서 씀")
  const uses = (src.match(/(?:pendingOf|trendMarks)\(/g) ?? []).length
  if (uses < 3)
    bad.push(
      `pendingOf · trendMarks 쓰는 곳 ${uses}(띠 · 칸 · 일별 표 셋이어야)`,
    )
  return bad
}

describe("통합 매출 화면은 잠정 판단을 한 곳에서(R-341)", () => {
  it("sales-view.tsx", async () => {
    const { readFileSync } = await import("node:fs")
    const { join } = await import("node:path")
    const src = readFileSync(
      join(import.meta.dirname, "../../app/(app)/sales-view.tsx"),
      "utf8",
    )
    expect(pendingViolations(src)).toEqual([])
  })
  it("검사가 옛 꼴을 잡음(위반 주입)", () => {
    expect(
      pendingViolations(
        "data.reflected !== null &&\n    q.to > data.reflected &&\n    q.from <= data.reflected ? (",
      ),
    ).toHaveLength(2)
  })
})
