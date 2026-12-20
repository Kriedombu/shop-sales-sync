// README 「지표 SQL과 실행 계획」의 SQL = 앱이 DB로 실제로 보내는 SQL(먼저 순서 10 · 결정 D-040 · 판정 Q1 · Q2)
// 앱의 읽기 함수를 시험 DB에서 그대로 불러 보낸 글을 붙잡고(test/sql-catalog.mjs), README 절의 ```sql 칸과 빈칸을 정리해 견준다.
// 다르면: 레포 루트에서 pnpm sql:plans(실제 데이터에서 계획을 다시 떠 절을 다시 씀)
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { sectionOf, sqlDiff, sqlOfSection } from "../../scripts/sql/readme.mjs"
import { newDb } from "../collect-kit.mjs"
import { collectSql, sqlCases } from "../sql-catalog.mjs"

const README = join(import.meta.dirname, "../../README.md")
const env = inject("tenantEnv")
const db = newDb(env.DATABASE_URL_A, "sss-sql-doc")
const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
// 읽기 함수가 데이터에 따라 일찍 끝나는 길을 시험 DB에서도 실제 데이터처럼 타게 한다 — 목표 진도는 목표가 없으면
// 목표 · 브랜드 쿼리 둘만 보내고 끝남(lib/sales/read.ts targetProgress · 재현 R-068). 이 시험이 넣은 줄만 지운다
const MARK = "sql-doc"
beforeAll(async () => {
  await db.$executeRaw`
    INSERT INTO sales_target (brand_id, month, metric, value, updated_by)
    SELECT b.id, m.month, 'sales'::target_metric, 1000000, ${MARK}
      FROM brand b,
           (SELECT DISTINCT date_trunc('month', d)::date AS month
              FROM unnest(ARRAY[${today}::date, ${today}::date - 1]) d) m
    ON CONFLICT DO NOTHING`
})
afterAll(async () => {
  await db.$executeRaw`DELETE FROM sales_target WHERE updated_by = ${MARK}`
  await db.$disconnect()
})

describe("지표 SQL 문서(README)", () => {
  it("README의 SQL이 앱이 보내는 SQL과 같음(경우 열다섯 · 쿼리 하나 이상씩)", async () => {
    const code = await collectSql(
      db,
      sqlCases(today, { product: "doc-p", campaign: "doc-c" }),
    )
    expect(code.filter((c) => c.queries.length === 0).map((c) => c.id)).toEqual(
      [],
    )
    expect(existsSync(README), "README.md 없음 — pnpm sql:plans").toBe(true)
    const section = sectionOf(readFileSync(README, "utf8"))
    expect(section, "README에 지표 SQL 절 없음 — pnpm sql:plans").not.toBeNull()
    expect(
      sqlDiff(sqlOfSection(/** @type {string} */ (section)), code),
      "README의 SQL이 코드와 다름 — pnpm sql:plans로 다시 만든다",
    ).toEqual([])
  })

  it("견주기가 어긋남을 잡음(견본 — 한 글자 · 빠진 경우 · 남는 경우)", () => {
    const code = [
      {
        id: "a",
        queries: [{ text: "SELECT 1\n  FROM t" }, { text: "SELECT 2" }],
      },
      { id: "b", queries: [{ text: "SELECT 3" }] },
    ]
    const same = new Map([
      ["a", ["SELECT 2", "SELECT 1 FROM t"]],
      ["b", ["SELECT 3"]],
    ])
    expect(sqlDiff(same, code)).toEqual([])
    const oneChar = new Map([
      ["a", ["SELECT 2", "SELECT 1 FROM u"]],
      ["b", ["SELECT 3"]],
    ])
    expect(sqlDiff(oneChar, code)).toHaveLength(1)
    expect(
      sqlDiff(new Map([["a", ["SELECT 2", "SELECT 1 FROM t"]]]), code),
    ).toEqual(["b: README에 없음"])
    expect(sqlDiff(new Map([...same, ["c", ["SELECT 4"]]]), code)).toEqual([
      "c: 앱 목록에 없는 경우",
    ])
  })

  it("README 절 읽기 — 경우 머리 줄 아래 ```sql 칸만", () => {
    const s = sqlOfSection(
      [
        "### SC-2 · 무엇 (`x`)",
        "",
        "```sql",
        "SELECT 1",
        "  FROM t",
        "```",
        "",
        "```text",
        "Seq Scan on t",
        "```",
      ].join("\n"),
    )
    expect([...s]).toEqual([["x", ["SELECT 1 FROM t"]]])
  })
})
