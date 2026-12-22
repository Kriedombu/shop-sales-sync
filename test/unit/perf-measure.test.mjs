// 성능 기록 도우미(scripts/perf/measure.mjs · rewrite.mjs) — 백분위 · 결과 견줌 · 원본 바로 합 꼴 바꾸기 · README 절 · 지문(T-105 · T-106 · E62 · E63)
import { format } from "prettier"
import { describe, expect, it } from "vitest"
import {
  FIELDS,
  MARK_START,
  canon,
  nearestRank,
  perfFingerprint,
  renderSection,
  sectionOf,
  sectionProblems,
  summarize,
  tableRows,
  withSection,
} from "../../scripts/perf/measure.mjs"
import {
  RAW_DAILY,
  RAW_GROUPS,
  rawFormOf,
  toRawForm,
} from "../../scripts/perf/rewrite.mjs"

/** @returns {import("../../scripts/perf/measure.mjs").PerfRecord} */
const record = (/** @type {string} */ fingerprint) => ({
  fingerprint,
  at: "2026-12-22 20:00:00 KST",
  env: {
    os: "Linux",
    cpu: "x × 8",
    memory: "7.8GiB",
    node: "v26",
    postgres: "17",
    docker: "Docker 29",
  },
  seed: "s",
  endDay: "2026-12-21",
  days: 90,
  counts: [{ label: "판매 원본", value: "300,000" }],
  indexes: [{ table: "current_version", name: "i", def: "CREATE INDEX i" }],
  queries: [{ id: "summary", title: "지표 칸", sql: ["SELECT 1"] }],
  rawSql: { daily: RAW_DAILY, groups: RAW_GROUPS },
  results: ["raw", "raw-index", "totals"].map((form) => ({
    id: "summary",
    title: "지표 칸",
    days: 90,
    form: /** @type {any} */ (form),
    first: 9,
    p50: 3,
    p95: 4,
    min: 2,
    max: 5,
    top: "Aggregate",
  })),
})

describe("가장 가까운 순위 백분위", () => {
  it("30개 중 p50은 15번째 · p95는 29번째(이어 붙이지 않음)", () => {
    const xs = Array.from({ length: 30 }, (_, i) => i + 1)
    expect(nearestRank(xs, 0.5)).toBe(15)
    expect(nearestRank(xs, 0.95)).toBe(29)
    expect(summarize([...xs].reverse())).toEqual({
      p50: 15,
      p95: 29,
      min: 1,
      max: 30,
    })
  })
})

describe("결과 견줌(E62)", () => {
  it("줄 차례 · 칸 차례와 무관 · bigint와 글은 같은 값이면 같음 · 값이 다르면 다름", () => {
    const a = canon([
      { a: 1n, b: "x" },
      { b: "y", a: 2n },
    ])
    expect(
      canon([
        { a: 2n, b: "y" },
        { a: 1n, b: "x" },
      ]),
    ).toBe(a)
    expect(
      canon([
        { a: 1n, b: "x" },
        { a: 3n, b: "y" },
      ]),
    ).not.toBe(a)
  })
})

describe("원본 바로 합 꼴(ⓐ · ⓑ)", () => {
  it("집계 표 자리만 다시 센 것으로 · 별칭 그대로 · 나머지 글은 그대로", () => {
    const sql =
      "SELECT sum(t.amount_won) FROM daily_total t JOIN daily_group_total g ON g.account_id = t.account_id WHERE t.business_day >= $1"
    const out = toRawForm(sql)
    expect(out).toContain(`${RAW_DAILY} t JOIN`)
    expect(out).toContain(`${RAW_GROUPS} g ON`)
    expect(out.endsWith("WHERE t.business_day >= $1")).toBe(true)
    expect(out).toMatch(/FROM current_version cv JOIN raw_record r/)
  })
  it("별칭 없이 쓴 자리 · 집계 표를 읽지 않는 경우는 오류(소리 없이 ⓒ와 같아지지 않게)", () => {
    expect(() => toRawForm("SELECT 1 FROM daily_total WHERE true")).toThrow(
      /별칭 없이/,
    )
    expect(() => toRawForm("SELECT 1 FROM brand b")).toThrow(/읽지 않는/)
    expect(() => rawFormOf(["SELECT id FROM brand"])).toThrow(/없는 경우/)
    expect(
      rawFormOf(["SELECT id FROM brand", "SELECT 1 FROM daily_total t"]),
    ).toEqual(["SELECT id FROM brand", `SELECT 1 FROM ${RAW_DAILY} t`])
  })
})

describe("README 성능 절(T-106 · E63)", () => {
  it("칸 일곱 · 지문 · 측정 줄이 있으면 통과 · 지문이 다르면 낡음 · 칸이 빠지면 빨강", () => {
    const readme = withSection(
      "# 제목\n\n<!-- sql:start — x -->\nSQL\n<!-- sql:end -->\n",
      renderSection(record("0123456789ab")),
    )
    // 지표 SQL 절 앞에 들어감
    expect(readme.indexOf(MARK_START)).toBeLessThan(
      readme.indexOf("<!-- sql:start"),
    )
    expect(sectionProblems(readme, "0123456789ab")).toEqual([])
    expect(sectionProblems(readme, "ffffffffffff").join("\n")).toMatch(/낡음/)
    for (const f of FIELDS) {
      const cut = readme.replace(new RegExp(`^### ${f}$`, "m"), "### 다른 것")
      expect(sectionProblems(cut, "0123456789ab").join("\n")).toContain(
        `「${f}」`,
      )
    }
    // 서버 판을 못 읽은 기록(「?」)은 빨강(R-307)
    const noVersion = withSection(
      "# 제목\n",
      renderSection({
        ...record("0123456789ab"),
        env: { ...record("0123456789ab").env, postgres: "?" },
      }),
    )
    expect(sectionProblems(noVersion, "0123456789ab").join("\n")).toMatch(
      /PostgreSQL 판 숫자가 없음/,
    )
    expect(sectionProblems("# 제목", "0123456789ab")).toEqual([
      "README에 성능 기록 절이 없음 — pnpm perf를 돌림",
    ])
    // 다시 쓰면 절만 바뀜(앞뒤 글 그대로)
    const again = withSection(readme, renderSection(record("aaaaaaaaaaaa")))
    expect(sectionOf(again)).toContain("aaaaaaaaaaaa")
    expect(again.startsWith("# 제목")).toBe(true)
    expect(again.split(MARK_START)).toHaveLength(2)
  })

  it("실행기가 prettier로 칸 너비를 채운 절도 같은 판정 · 표 줄을 칸으로 읽음(R-308)", async () => {
    // 실제 README처럼 이름 · 기간 길이가 섞여 ⓐ 줄의 칸이 공백으로 채워지는 표
    const base = record("0123456789ab")
    const at = (
      /** @type {string} */ id,
      /** @type {number} */ days,
      /** @type {string} */ form,
    ) => ({ ...base.results[0], id, days, form: /** @type {any} */ (form) })
    const raw = withSection(
      "# 제목\n",
      renderSection({
        ...base,
        results: [
          at("summary", 7, "raw"),
          at("totals-campaign", 30, "raw-index"),
        ],
      }),
    )
    const formatted = await format(raw, { parser: "markdown" })
    // 칸 너비가 실제로 채워졌는지(공백 하나 가정이 깨지는 꼴)
    expect(formatted).toMatch(/\| {2,}\|| {2}\|/)
    expect(sectionProblems(formatted, "0123456789ab")).toEqual([])
    const s = sectionOf(formatted) ?? ""
    const rows = tableRows(s).filter((c) => /^(7|30|90)일$/.test(c[1] ?? ""))
    expect(rows.length).toBeGreaterThan(0)
    for (const c of rows) expect(c.every((x) => x === x.trim())).toBe(true)
  })

  it("지문은 잰 코드(읽기 SQL · 측정 SQL · 생성기)가 바뀌면 달라짐", () => {
    const base = perfFingerprint()
    expect(base).toMatch(/^[0-9a-f]{12}$/)
    const changed = perfFingerprint((p) =>
      p === "lib/sales/read.ts" ? "바뀐 읽기 SQL" : `같은 ${p}`,
    )
    const same = perfFingerprint((p) => `같은 ${p}`)
    expect(changed).not.toBe(same)
  })
})
