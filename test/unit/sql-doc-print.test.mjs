// R-361 README 「지표 SQL과 실행 계획」 절의 SQL 지문 = 지금 코드(결정 D-040 · D-065)
// 고치기 전: 읽기 SQL(lib/sales/read.ts)을 바꾸고 pnpm perf는 다시 돌렸으나 SQL 절은 다시 만들지 않아,
// db 시험 test/db/sql-doc.test.mjs가 다시 배포의 게이트(55분 뒤)와 CI에서야 빨강이었다 — 단위 시험(커밋 전 · push 훅)이 먼저 막는다
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  SQL_PRINT_FILES,
  SQL_PRINT_LINE,
  sectionOf,
  sqlFingerprint,
} from "../../scripts/sql/readme.mjs"

const ROOT = join(import.meta.dirname, "../..")
const read = (/** @type {string} */ p) => readFileSync(join(ROOT, p), "utf8")

/**
 * 절의 지문이 지금 코드와 다르면 까닭(같으면 null)
 * @param {string} readme
 * @param {string} now 지금 코드의 지문
 */
export function printProblem(readme, now) {
  const section = sectionOf(readme)
  if (section === null) return "README에 SQL 절이 없음"
  const m = SQL_PRINT_LINE.exec(section)
  if (!m) return "SQL 절에 지문 줄이 없음 — pnpm sql:plans"
  if (m[1] !== now)
    return `SQL 지문 ${m[1]} ≠ 지금 코드 ${now} — pnpm sql:plans로 절을 다시 만든다`
  return null
}

describe("R-361 지표 SQL 절의 지문", () => {
  it("README SQL 절의 지문이 지금 코드의 지문과 같음", () => {
    expect(printProblem(read("README.md"), sqlFingerprint())).toBeNull()
  })

  it("경우 목록이 가져오는 앱 · 스크립트 파일이 모두 지문에 듦(빠지면 그 파일의 SQL이 바뀌어도 초록)", () => {
    const src = read("test/sql-catalog.mjs")
    const imported = [...src.matchAll(/from "(\.\.\/[^"]+)"/g)].map((m) =>
      join("test", m[1]).replace(/\\/g, "/"),
    )
    expect(imported.length).toBeGreaterThan(0)
    const files = SQL_PRINT_FILES.map((f) => f.replace(/\.(ts|mjs)$/, ""))
    for (const f of imported)
      expect(files, f).toContain(f.replace(/\.(ts|mjs)$/, ""))
    expect(SQL_PRINT_FILES).toContain("test/sql-catalog.mjs")
  })

  it("옛 꼴(지문 없는 절) · 코드가 바뀐 뒤의 절은 잡힘 · 같으면 통과", () => {
    const now = sqlFingerprint()
    const head =
      "<!-- sql:start — pnpm sql:plans가 다시 씀 · 손으로 고치지 않음 -->\n"
    const tail = "\n<!-- sql:end -->"
    expect(printProblem(`${head}- 잰 때: 어제${tail}`, now)).toMatch(
      /지문 줄이 없음/,
    )
    const changed = sqlFingerprint((p) =>
      p === "lib/sales/read.ts" ? `${read(p)}\n// 한 글자` : read(p),
    )
    expect(changed).not.toBe(now)
    expect(
      printProblem(`${head}- SQL 지문: \`${now}\`${tail}`, changed),
    ).toMatch(/≠ 지금 코드/)
    expect(printProblem(`${head}- SQL 지문: \`${now}\`${tail}`, now)).toBeNull()
  })
})
