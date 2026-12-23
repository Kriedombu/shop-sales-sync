// 화면 캡처 스크립트의 정적 검사 — page.screenshot에 fullPage를 직접 쓰지 않는다.
// fullPage(CDP captureBeyondViewport)는 sticky · fixed 셸 메뉴를 빈 칸으로 찍는다(2026-12-18 시안 그림 22%) →
// 전체 페이지는 scripts/lib/full-shot.mjs의 fullShot만, 창 크기 캡처는 captureBeyondViewport: false를 적는다
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const DIR = join(import.meta.dirname, "../../scripts")

/** 주석을 뺀 본문 */
const strip = (/** @type {string} */ s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1")

/** `<name>(` 호출마다 괄호가 닫힐 때까지의 본문 */
function callBodies(/** @type {string} */ src, /** @type {string} */ name) {
  /** @type {string[]} */
  const out = []
  for (
    let i = src.indexOf(`${name}(`);
    i >= 0;
    i = src.indexOf(`${name}(`, i + 1)
  ) {
    let depth = 0
    let j = i + name.length
    for (; j < src.length; j++) {
      if (src[j] === "(") depth++
      else if (src[j] === ")" && --depth === 0) break
    }
    out.push(src.slice(i, j + 1))
  }
  return out
}

/** 스크립트 하나의 위반 — screenshot( 본문에 fullPage가 있거나 captureBeyondViewport: false가 없음.
 *  Playwright를 쓰는 스크립트(브라우저 점검 — 엔진 셋)는 CDP 옵션이 없어 fullPage만 본다 */
export function shotViolations(/** @type {string} */ src) {
  const playwright = /["']playwright["']/.test(src)
  return callBodies(strip(src), ".screenshot").filter(
    (body) =>
      /\bfullPage\b/.test(body) ||
      (!playwright && !/captureBeyondViewport\s*:\s*false/.test(body)),
  )
}

describe("화면 캡처 스크립트", () => {
  const files = readdirSync(DIR, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith(".mjs"))
  it("캡처 스크립트가 있다", () => {
    expect(files.filter((f) => /shots\.mjs$/.test(f)).length).toBe(5)
  })
  for (const f of files)
    it(`${f} — fullPage를 직접 쓰지 않는다`, () => {
      expect(shotViolations(readFileSync(join(DIR, f), "utf8"))).toEqual([])
    })
  it("Playwright 스크립트도 fullPage는 빨강 · 창 크기 캡처는 됨", () => {
    const pw = 'import { chromium } from "playwright"\n'
    expect(shotViolations(`${pw}await page.screenshot({ path: f })`)).toEqual(
      [],
    )
    expect(
      shotViolations(`${pw}await page.screenshot({ path: f, fullPage: true })`),
    ).toHaveLength(1)
  })
  it("옛 꼴은 빨강", () => {
    expect(
      shotViolations("await page.screenshot({ path: f, fullPage: true })"),
    ).toHaveLength(1)
    expect(shotViolations("await page.screenshot({ path: f })")).toHaveLength(1)
    expect(
      shotViolations(
        "await page.screenshot({ ...o, captureBeyondViewport: false })",
      ),
    ).toEqual([])
  })
})
