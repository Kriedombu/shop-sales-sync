// R-357 미리 고르기 기간 이름의 규칙 — 「지난 N일」은 어제까지 N일 · 「최근 N일」은 오늘까지 N일(이름이 같으면 범위도 같음)
// 고치기 전: 통합 매출 「지난 30일(11.25 - 12.24)」은 어제까지인데 입금 대조 「지난 30일(11.26 - 12.25)」 · 연결 개요 「지난 7일」은 오늘까지였다(블랙박스 4회차)
// 화면이 쓰는 셈 함수 · 화면 글을 함께 읽어, 이름과 범위를 짝지어 본다
import { describe, expect, it } from "vitest"
import { COPY } from "../../app/copy"
import { addDays } from "../../lib/collect/time.mjs"
import { overviewPresets } from "../../lib/data/connections-query"
import { presetRange as metricsRange } from "../../lib/data/metrics"
import { presetRange as reconRange } from "../../lib/data/recon-query"
import { presetsOf } from "../../lib/sales/query"

const TODAY = "2026-12-25"
const S = COPY.screens

/**
 * 이름 규칙에 어긋나는 것 — [이름, 범위]
 * @param {[string, { from: string, to: string }][]} pairs
 */
export function misnamed(pairs) {
  return pairs.filter(([label, r]) => {
    const m = /^(지난|최근) (\d+)일/.exec(label)
    if (!m) return false
    const n = Number(m[2])
    const to = m[1] === "지난" ? addDays(TODAY, -1) : TODAY
    return r.to !== to || r.from !== addDays(to, -(n - 1))
  })
}

describe("R-357 「지난 N일」 = 어제까지 · 「최근 N일」 = 오늘까지", () => {
  it("통합 매출 · 입금 대조 · 연결 개요 · 운영 지표의 미리 고르기", () => {
    const sales = presetsOf(TODAY)
    const [r30f, r30t] = reconRange("d30", TODAY)
    const [r90f, r90t] = reconRange("d90", TODAY)
    const conn = overviewPresets(TODAY)
    /** @type {[string, { from: string, to: string }][]} */
    const pairs = [
      [S.sales.filter.presets.d7, sales.d7],
      [S.sales.filter.presets.d30, sales.d30],
      [S.recon.filter.presets.d30, { from: r30f, to: r30t }],
      [S.recon.filter.presets.d90, { from: r90f, to: r90t }],
      [S.connections.detail.overview.d7, conn.d7],
      [S.connections.detail.overview.d30, conn.d30],
      [S.metrics.presets["7d"], metricsRange("7d", TODAY)],
      [S.metrics.presets["30d"], metricsRange("30d", TODAY)],
    ]
    // 짝마다 「지난 · 최근 N일」 꼴이어야 검사가 빈 통과가 아님
    expect(pairs.every(([l]) => /^(지난|최근) \d+일/.test(l))).toBe(true)
    expect(misnamed(pairs)).toEqual([])
  })

  it("검사가 옛 꼴(오늘까지인데 「지난 30일」)을 잡음", () => {
    expect(
      misnamed([["지난 30일", { from: addDays(TODAY, -29), to: TODAY }]]),
    ).toHaveLength(1)
  })
})
