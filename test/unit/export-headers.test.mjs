// T-53 내보내기 파일 머리는 copy에서(R-351 · 결정 D-056 — 화면 글은 app/copy.ts 한 곳)
// 손으로 적은 머리는 화면 글을 고칠 때 따라가지 않는다 — 실행 요약 「새로」가 화면 「신규」로 바뀐 뒤에도 남았다.
// lib/export/*.ts의 머리 목록(`…HEADERS = [` · `headers: [`) 안에 한글이 든 글자 그대로를 두면 빨강
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const DIR = "lib/export"
const HANGUL_LITERAL = /(["'`])(?:(?!\1).)*[가-힣](?:(?!\1).)*\1/

/**
 * 머리 목록 안의 한글 글자 그대로 — [줄 번호, 줄]
 * @param {string} src
 * @returns {[number, string][]}
 */
export function headerLiterals(src) {
  /** @type {[number, string][]} */
  const out = []
  const lines = src.split("\n")
  let depth = 0
  lines.forEach((line, i) => {
    if (depth === 0 && /(HEADERS\s*=|headers:)\s*\[/.test(line)) depth = 0.5
    if (depth > 0) {
      // 이 줄의 열고 닫는 대괄호를 세어 목록 끝을 찾음(첫 줄의 `[`가 1)
      const opens = (line.match(/\[/g) ?? []).length
      const closes = (line.match(/\]/g) ?? []).length
      depth = (depth === 0.5 ? 0 : depth) + opens - closes
      const code = line.replace(/\/\/.*$/, "")
      if (HANGUL_LITERAL.test(code)) out.push([i + 1, line.trim()])
      if (depth <= 0) depth = 0
    }
  })
  return out
}

describe("T-53 내보내기 머리는 copy에서(R-351)", () => {
  it("lib/export의 머리 목록에 한글 글자 그대로가 없음", () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith(".ts"))
    expect(files.length).toBeGreaterThan(2)
    const hits = files.flatMap((f) =>
      headerLiterals(readFileSync(join(DIR, f), "utf8")).map(
        ([n, l]) => `${f}:${n} ${l}`,
      ),
    )
    expect(hits).toEqual([])
  })

  it("검사가 옛 꼴을 잡음(위반 견본) · 새 꼴은 통과", () => {
    expect(
      headerLiterals(
        'const SUMMARY_HEADERS = [\n  "시작(UTC)",\n  X.id,\n  "새로",\n]\nconst y = "바깥"',
      ).map(([n]) => n),
    ).toEqual([2, 4])
    expect(
      headerLiterals(
        "    headers: [\n      COPY.exports.from,\n      COPY.exports.won(k.sales),\n    ],\n",
      ),
    ).toEqual([])
    // 템플릿 안 한글 글은 잡음
    expect(
      headerLiterals("  headers: [\n    `매출(원)`,\n  ],").map(([n]) => n),
    ).toEqual([2])
  })
})
