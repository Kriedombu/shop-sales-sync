// R-356 통합 매출의 머리 동작은 본 화면과 불러오는 자리(SalesLoading)가 같은 목록(HEADER_ACTIONS)에서 만든다
// 고치기 전: 불러오는 자리가 단추를 손으로 적어 「내보내기」가 빠졌고, 셋째 「질문하기」가 「더보기」로 접히지 않고 따로 보였다(블랙박스 4회차)
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const FILE = join(import.meta.dirname, "../../app/(app)/sales-view.tsx")

/**
 * secondaryActions 자리마다 그 값의 처음 — HEADER_ACTIONS · actions(HEADER_ACTIONS로 만든 목록)가 아니면 [줄, 처음]
 * @param {string} src
 */
export function handWritten(src) {
  /** @type {[number, string][]} */
  const out = []
  for (const m of src.matchAll(/secondaryActions=\{([^\n]*)/g)) {
    const head = m[1].trim()
    if (/^(actions\}|HEADER_ACTIONS\.map\()/.test(head)) continue
    out.push([src.slice(0, m.index).split("\n").length, head])
  }
  return out
}

describe("R-356 통합 매출 머리 동작은 한 목록에서", () => {
  it("sales-view.tsx의 secondaryActions는 모두 actions · HEADER_ACTIONS.map", () => {
    const src = readFileSync(FILE, "utf8")
    expect(src).toMatch(/const actions = HEADER_ACTIONS\.map\(/)
    expect(handWritten(src)).toEqual([])
  })

  it("검사가 옛 꼴(불러오는 자리의 손으로 적은 목록)을 잡음", () => {
    const old = `<OverviewPage\n      secondaryActions={[\n        { label: C.pick.open, onPress: () => {}, isDisabled: true },\n      ]}\n`
    expect(handWritten(old)).toEqual([[2, "["]])
  })
})
