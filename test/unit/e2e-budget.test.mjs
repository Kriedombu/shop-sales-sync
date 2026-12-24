// R-352 한 시험 안에서 경우를 차례로 돌며 쪽을 여는 e2e 시험은 제한 시간을 경우 수로 셈(test/e2e/budget.mjs caseBudget)
// 고정 숫자 · 기본값(60초)이면 목록이 늘 때 시험 전체가 예산에 닿는다(T-45 견본 쪽 198개 — 239초 / 240초).
// 대상: 몸통(들여쓰기가 더 깊은 줄)에서 `.goto(`로 쪽을 여는 `for (const … of …)`가 든 it. 그 it의 옵션에 caseBudget( 이 없으면 빨강
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const DIR = "test/e2e"
const LOOP = /^([ \t]*)for \(const [^\n]*? of (\[|[\w.$]+)/

/**
 * 한 줄 들여쓰기 폭
 * @param {string} line
 */
const indent = (line) => (/^[ \t]*/.exec(line) ?? [""])[0].length

/**
 * caseBudget 없이 쪽을 여는 반복을 도는 it — [줄, 도는 목록들]
 * @param {string} src
 * @returns {[number, string[]][]}
 */
export function unbudgeted(src) {
  const starts = [...src.matchAll(/\bit\(/g)].map((m) => m.index ?? 0)
  /** @type {[number, string[]][]} */
  const out = []
  starts.forEach((at, i) => {
    const body = src.slice(at, starts[i + 1] ?? src.length)
    const lines = body.split("\n")
    /** @type {string[]} */
    const lists = []
    lines.forEach((line, k) => {
      const m = LOOP.exec(line)
      if (!m) return
      const own = indent(line)
      let end = k + 1
      while (
        end < lines.length &&
        (lines[end].trim() === "" ||
          indent(lines[end]) > own ||
          (indent(lines[end]) === own && /^\s*[\])]/.test(lines[end])))
      )
        end++
      const region = lines.slice(k, end).join("\n")
      const name = m[2] === "[" ? "[목록]" : m[2]
      if (region.includes(".goto(") && !lists.includes(name)) lists.push(name)
    })
    if (lists.length === 0) return
    // 옵션은 이름 다음 · 함수 앞
    const head = body.slice(
      0,
      body.search(/async\s*\(|\(\)\s*=>|function\s*\(/),
    )
    if (!/caseBudget\(/.test(head))
      out.push([src.slice(0, at).split("\n").length, lists])
  })
  return out
}

describe("R-352 e2e 시험의 제한 시간은 경우 수로", () => {
  it("쪽을 여는 반복을 도는 it은 모두 caseBudget", () => {
    const hits = readdirSync(DIR)
      .filter((f) => f.endsWith(".test.mjs"))
      .flatMap((f) =>
        unbudgeted(readFileSync(join(DIR, f), "utf8")).map(
          ([n, l]) => `${f}:${n} ${l.join(" × ")}`,
        ),
      )
    expect(hits).toEqual([])
  })

  it("검사가 옛 꼴을 잡음(위반 견본) · 새 꼴은 통과", () => {
    const old = `it("견본", async () => {\n  for (const w of WIDTHS) await page.goto(u)\n}, 240000)\n`
    expect(unbudgeted(old)).toEqual([[1, ["WIDTHS"]]])
    const fixed = `it("견본", caseBudget(WIDTHS.length), async () => {\n  for (const w of WIDTHS) await page.goto(u)\n})\n`
    expect(unbudgeted(fixed)).toEqual([])
    const multi = `it(\n  "견본",\n  { timeout: 300000 },\n  async () => {\n    for (const s of SCHEMES)\n      for (const w of WIDTHS) await page.goto(u)\n  },\n)\n`
    expect(unbudgeted(multi)).toEqual([[1, ["SCHEMES", "WIDTHS"]]])
    // 쪽을 열지 않는 반복은 대상 아님
    expect(
      unbudgeted(
        `it("x", async () => {\n  for (const a of rows) a\n  await page.goto(u)\n})\n`,
      ),
    ).toEqual([])
    // 지역 목록 · 글자 그대로 쓴 목록도 쪽을 열면 대상(T-45 옛 꼴 — 시험 안에서 만든 pages)
    const local = `it("견본", async () => {\n  const pages = new Map()\n  for (const [url, e] of pages) {\n    await page.goto(url)\n  }\n}, 240000)\n`
    expect(unbudgeted(local)).toEqual([[1, ["pages"]]])
    const literal = `it("견본", async () => {\n  for (const s of SCHEMES)\n    for (const p of [\n      "/a",\n    ])\n      await page.goto(p)\n})\n`
    expect(unbudgeted(literal)).toEqual([[1, ["SCHEMES", "[목록]"]]])
  })
})
