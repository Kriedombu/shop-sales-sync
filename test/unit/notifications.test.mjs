// SC-8 알림의 순수 몫(먼저 순서 8 · 8-H) — 주소 거르기 · 안 읽은 수 글 · 누르면 가는 곳 · JSON 값 비교
// 그리고 정적 검사: JSON 값을 글(JSON.stringify)끼리 견주지 않는다 — PostgreSQL jsonb는 키 순서를 바꿔 돌려주므로
// 같은 값이 「바뀜」으로 잡힌다(8-H 알림 설정 저장에서 같은 값을 저장할 때마다 행동 기록이 쌓인 결함) → lib/ops/common.ts sameJson
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"
import {
  noteHref,
  notesQueryOf,
  notesSearch,
  unreadText,
} from "../../lib/data/notifications-query"
import { sameJson } from "../../lib/ops/common"

const ROOT = join(import.meta.dirname, "../..")
const JOB = "0b9d3c1e-6a2f-4e7b-9c1d-2f3a4b5c6d7e"

describe("알림함 주소 · 글", () => {
  it("거르기 — 모르는 값은 기본 · 보이는 수는 15씩 올림 · 50까지", () => {
    expect(notesQueryOf({})).toEqual({ filter: "all", shown: 15 })
    expect(notesQueryOf({ filter: "x", shown: "abc" })).toEqual({
      filter: "all",
      shown: 15,
    })
    expect(notesQueryOf({ filter: "fail", shown: "16" })).toEqual({
      filter: "fail",
      shown: 30,
    })
    expect(notesQueryOf({ shown: "3" }).shown).toBe(15)
    expect(notesQueryOf({ shown: "100" }).shown).toBe(50)
    expect(notesQueryOf({ shown: "30.5" }).shown).toBe(15)
  })

  it("주소 뒤 — 기본값은 뺌", () => {
    expect(notesSearch({ filter: "all", shown: 15 })).toBe("")
    expect(notesSearch({ filter: "unread", shown: 30 })).toBe(
      "?filter=unread&shown=30",
    )
    expect(notesSearch({ filter: "report", shown: 30 }, { shown: 15 })).toBe(
      "?filter=report",
    )
  })

  it("안 읽은 수 글 — 0이면 없음 · 9 넘으면 9+", () => {
    expect([0, -1, 1, 9, 10, 50].map(unreadText)).toEqual([
      null,
      null,
      "1",
      "9",
      "9+",
      "9+",
    ])
  })

  it("누르면 가는 곳 — 주제 꼴이 틀리면 알림함 그대로", () => {
    expect(noteHref("job_failed_final", { job: JOB })).toBe(
      `/collect?job=${JOB}`,
    )
    expect(noteHref("job_failed_final", { job: "x' or 1" })).toBe(
      "/notifications",
    )
    expect(noteHref("source_auto_paused", { account: JOB })).toBe(
      `/connections/${JOB}`,
    )
    expect(
      noteHref("anomaly", { day: "2026-12-17", brand: "b1", metric: "sales" }),
    ).toBe("/?from=2026-12-17&to=2026-12-17&brand=b1")
    expect(noteHref("anomaly", { day: "2026-12-17", brand: "B 1&x" })).toBe(
      "/?from=2026-12-17&to=2026-12-17",
    )
    expect(
      noteHref("report_weekly", { from: "2026-12-08", to: "2026-12-14" }),
    ).toBe("/?from=2026-12-08&to=2026-12-14")
    expect(noteHref("report_daily", { from: "어제" })).toBe("/notifications")
    expect(noteHref("anomaly", null)).toBe("/notifications")
  })
})

describe("JSON 값 비교", () => {
  it("sameJson — 객체 키 순서 무관 · 배열 순서는 봄 · 값 다르면 다름", () => {
    expect(
      sameJson({ metric: "sales", pct: 30 }, { pct: 30, metric: "sales" }),
    ).toBe(true)
    expect(sameJson({ a: { y: 1, x: 2 } }, { a: { x: 2, y: 1 } })).toBe(true)
    expect(sameJson([1, 2], [2, 1])).toBe(false)
    expect(sameJson({ pct: 30 }, { pct: "30" })).toBe(false)
    expect(sameJson({}, { hour: 7 })).toBe(false)
    expect(sameJson(null, null)).toBe(true)
  })

  /** @param {string} dir @returns {string[]} */
  const walk = (dir) =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f)
      if (statSync(p).isDirectory()) return walk(p)
      return /\.(ts|tsx|mjs)$/.test(f) ? [p] : []
    })

  /** JSON.stringify(…) === / !== JSON.stringify(…) 꼴(sameJson 안의 canon 비교는 뺌) @param {{ file: string, src: string }[]} files */
  const stringCompare = (files) =>
    files.flatMap(({ file, src }) =>
      src
        .split("\n")
        .map((line, i) => ({ line, i }))
        .filter(
          ({ line }) =>
            /JSON\.stringify\([^\n]*\)\s*[!=]==\s*JSON\.stringify\(/.test(
              line,
            ) && !/JSON\.stringify\(canon\(/.test(line),
        )
        .map(({ i }) => `${file}:${i + 1}`),
    )

  it("레포의 lib · app에 JSON 글 비교 0(sameJson을 씀)", () => {
    const files = ["lib", "app"]
      .flatMap((d) => walk(join(ROOT, d)))
      .map((p) => ({ file: relative(ROOT, p), src: readFileSync(p, "utf8") }))
    expect(files.length).toBeGreaterThan(0)
    expect(stringCompare(files)).toEqual([])
  })

  it("검사가 옛 꼴을 잡는다(8-H 고치기 전 저장 함수의 줄)", () => {
    expect(
      stringCompare([
        {
          file: "x.ts",
          src: "        JSON.stringify(was.params ?? {}) === JSON.stringify(params)",
        },
      ]),
    ).toEqual(["x.ts:1"])
  })
})
