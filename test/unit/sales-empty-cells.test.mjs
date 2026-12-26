// 통합 매출 표의 받은 줄 없는 칸(재현 R-359 · 명세 SC-2 「받은 줄이 없는 칸은 「—」와 까닭 하나」)
// 고치기 전: 지표 칸만 받은 줄 수(hasData)로 까닭을 고르고, 채널 · 매체 · 일별 표와 내보내기는 합만 받아
//   상품으로 거른 모의몰 L · O · 데이터 없는 기간의 추이를 「0원 · 정상」으로 보였다(블랙박스 5회차)
// → 표의 숫자 칸(isNumeric)마다 받은 줄 여부(hasData · hasSales · hasAd) 또는 비교 값 null을 거치고,
//   내보내기 표 셋(채널 · 매체 · 일별)의 숫자 칸은 had(…)로 감싸는지 본다(상품별 표는 줄이 있는 상품만 나와 뺌)
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "..", "..")
const VIEW = readFileSync(join(ROOT, "app/(app)/sales-view.tsx"), "utf8")
const EXPORT = readFileSync(join(ROOT, "lib/export/sales.ts"), "utf8")

/** @param {string} src @param {string} start @param {string} end */
const between = (src, start, end) => {
  const a = src.indexOf(start)
  const b = src.indexOf(end, a + start.length)
  if (a < 0 || b < 0) throw new Error(`자리를 못 찾음: ${start} … ${end}`)
  return src.slice(a, b)
}

const GUARD = /hasData|hasSales|hasAd|=== null/

/** 열 정의 덩이에서 숫자 칸 가운데 받은 줄 여부를 거치지 않는 열 id @param {string} block */
export function unguardedColumns(block) {
  return block
    .split(/\n\s*\{\s*\n\s*id: /)
    .slice(1)
    .filter((col) => /isNumeric: true/.test(col) && !GUARD.test(col))
    .map((col) => /^"([^"]+)"/.exec(col)?.[1] ?? col.slice(0, 20))
}

/** 내보내기 덩이에서 had(…)로 감싸지 않은 숫자 칸 줄 @param {string} block */
export function unwrappedCells(block) {
  return block
    .split("\n")
    .filter((l) =>
      /^\s+r\.(sales|orders|adCost|impressions|clicks|reportedRoas),\s*$/.test(
        l,
      ),
    )
    .map((l) => l.trim())
}

const BLOCKS = {
  channels: between(VIEW, "const chCols = (", "const adCols = ("),
  ads: between(VIEW, "const adCols = (", "/** 상품별"),
  daily: between(VIEW, "function dailyCols(", "const withId ="),
}

describe("R-359 받은 줄 없는 표 칸", () => {
  it("화면 표 셋(채널 · 매체 · 일별)의 숫자 칸은 모두 받은 줄 여부를 거침", () => {
    for (const [name, block] of Object.entries(BLOCKS)) {
      expect(unguardedColumns(block), name).toEqual([])
      expect(
        block.match(/isNumeric: true/g)?.length ?? 0,
        name,
      ).toBeGreaterThanOrEqual(2)
    }
  })

  it("내보내기 표 셋의 숫자 칸은 had(…)로 감쌈 — 화면 「—」 = 파일 빈칸", () => {
    const rows = [
      between(EXPORT, 'if (table === "channels")', 'if (table === "products")'),
      between(EXPORT, "const rows = await tableTrend", "/** 비용 한 종류"),
    ].join("\n")
    expect(unwrappedCells(rows)).toEqual([])
    expect(rows.match(/had\(/g)?.length ?? 0).toBeGreaterThanOrEqual(8)
  })

  it("곳 줄 상태 칸은 rowState(까닭 배지) · 추이 그래프는 받은 줄이 없으면 까닭(emptyWhy)", () => {
    expect(BLOCKS.channels).toContain('rowState(r, q, "product")')
    expect(BLOCKS.ads).toContain('rowState(r, q, "campaign")')
    expect(VIEW).toMatch(
      /!rows\.some\(\(r\) => r\.hasSales\)[\s\S]{0,200}emptyWhy\(/,
    )
    // 그래프 점(지금 · 비교)은 받은 날만 — kui AreaChart가 빈 점을 받지 않아 0원으로 꺾이던 것(K-24 근사)
    const chart = between(VIEW, "<AreaChart", "</ChartCard>")
    expect(chart.match(/\.filter\(\(r\) => r\.hasSales\)/g)?.length).toBe(2)
  })

  it("견본: 옛 꼴(받은 줄 여부 없이 won · num)을 잡음 · 새 꼴은 통과", () => {
    const old = `
  {
    id: "sales",
    label: X,
    cell: (r) => won(r.sales),
    isNumeric: true,
  },
  {
    id: "state",
    cell: (r) => x,
  },`
    const neu = old.replace(
      "won(r.sales)",
      "(r.hasData ? won(r.sales) : C.none)",
    )
    expect(unguardedColumns(old)).toEqual(["sales"])
    expect(unguardedColumns(neu)).toEqual([])
    expect(
      unwrappedCells("      r.sales,\n      had(r.hasAd, r.adCost),"),
    ).toEqual(["r.sales,"])
  })
})

// 재현 R-366(블랙박스 7회차): R-359 고침은 표 · 추이 · 내보내기에만 쪽마다 줄 여부를 넣고 지표 칸은 두 쪽을 더한 hasData 하나로 봐
//   오늘 하루(매출만 받음)의 광고비가 「0원 ▼100.0%」 · 비교 선은 빈 칸을 0원 점 · 파일 상태 칸은 작업 상태만(화면 「반영 전」 ↔ 파일 「정상」)
describe("R-366 지표 칸 · 비교 선 · 파일 상태 칸도 받은 줄 여부를 거침", () => {
  it("지표 칸은 지표가 쓰는 쪽(METRIC_SIDES)에 받은 줄이 없으면 그 쪽 까닭 칸", () => {
    const tile = between(VIEW, "function tileOf(", "\nfunction ")
    expect(tile).toMatch(
      /missingSideOf\(id as MetricId, s\.has\)[\s\S]{0,120}emptyTile\(id as MetricId, label, emptyWhy\(q, reach\[gone\]\)\)/,
    )
  })
  it("추이 비교 선 · 머리 합은 비교 칸이 모두 받은 줄일 때만(빈 칸을 0원 점으로 그리지 않음)", () => {
    const chart = between(VIEW, "<ChartCard", "</ChartCard>")
    expect(chart).toContain("hasCompare && cmp && compareFull(rows)")
    expect(chart).toContain("const prev = compareFull(rows)")
  })
  it("파일 상태 칸은 화면과 같은 rowStateOf — 작업 상태만 쓰지 않음", () => {
    expect(EXPORT).toContain('state(rowStateOf(r, q, "product"))')
    expect(EXPORT).toContain('state(rowStateOf(r, q, "campaign"))')
    expect(EXPORT).not.toContain("state(r.status)")
    expect(VIEW).toContain("const k = rowStateOf(r, q, filter)")
  })
})
