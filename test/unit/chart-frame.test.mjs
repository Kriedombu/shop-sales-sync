// 실제 화면(app/(app))의 그래프는 ChartFrame 안에 둔다 — kriedombu-ui 그래프의 svg(role=img) 이름 · 설명은 ChartFrame의
// 제목 · 글 요약에서 온다. 밖에 두면 이름이 비어 axe svg-img-alt(먼저 순서 7-E SC-2: 시안 B처럼 Panel에 그래프만 넣은 꼴 —
// 시안 그림 검사는 axe를 돌리지 않아 드러나지 않았다). 시안 · 배치 견본(app/design · app/layout-preview)은 판정 기록이라 보지 않는다
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../..")
const CHART = /<(AreaChart|Bars|AxisBars|DonutChart|RadarChart)\b/

/** @returns {string[]} */
function walk(/** @type {string} */ dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(f) ? [p] : []
  })
}

/** 위반: 그래프를 쓰는데 ChartFrame이 없는 파일 */
export function chartFrameViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  return files
    .filter(({ src }) => CHART.test(src) && !/<ChartFrame\b/.test(src))
    .map(({ file }) => file)
}

describe("그래프는 ChartFrame 안", () => {
  it("옛 꼴(Panel 안 그래프만)은 위반 · 새 꼴은 통과", () => {
    expect(
      chartFrameViolations([
        {
          file: "old.tsx",
          src: '<Panel title="매출 추이"><AreaChart name="매출" data={d} /></Panel>',
        },
        {
          file: "new.tsx",
          src: '<Panel><ChartFrame title="매출 추이" summary={s}><AreaChart name="매출" data={d} /></ChartFrame></Panel>',
        },
      ]),
    ).toEqual(["old.tsx"])
  })

  it("app/(app)의 그래프 파일은 모두 ChartFrame을 쓴다", () => {
    const files = walk(join(ROOT, "app/(app)")).map((file) => ({
      file: file.replace(ROOT + "/", ""),
      src: readFileSync(file, "utf8"),
    }))
    expect(files.some(({ src }) => CHART.test(src))).toBe(true)
    expect(chartFrameViolations(files)).toEqual([])
  })
})
