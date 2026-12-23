// 수화 전 누름 재생(lib/client/early-press.mjs · app/early-press.tsx) — 재현 R-319 · 브라우저 점검 C7
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { EARLY_PRESS } from "../../lib/client/early-press.mjs"

const ROOT = join(import.meta.dirname, "../..")

describe("수화 전 누름 재생", () => {
  it("인라인 스크립트가 구문 오류 없이 읽힘", () => {
    expect(() => new Function(EARLY_PRESS)).not.toThrow()
  })
  it("루트 레이아웃 <head>에서 JS 조각보다 먼저 돎", () => {
    const src = readFileSync(join(ROOT, "app/layout.tsx"), "utf8")
    const head = src.slice(src.indexOf("<head>"), src.indexOf("</head>"))
    expect(head).toContain("<EarlyPress />")
  })
  it("React가 이미 들으면 손대지 않고 · 링크 · 문자열 action 폼 · 막힌 단추는 그대로", () => {
    expect(EARLY_PRESS).toMatch(/if \(listening\(\)\) return/)
    expect(EARLY_PRESS).toContain('el.closest("a[href]")')
    expect(EARLY_PRESS).toContain('a.indexOf("javascript:") !== 0')
    expect(EARLY_PRESS).toContain('el.getAttribute("aria-disabled") === "true"')
  })
  it("끌 수 있음(위반 주입 BC_INJECT=no-early)", () => {
    expect(EARLY_PRESS).toMatch(/if \(window\.__sssEarly\) return/)
  })
})
