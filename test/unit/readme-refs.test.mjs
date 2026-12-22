// README 코드 줄 참조가 적어 둔 글과 같음(scripts/readme-refs.mjs · docs/readme-refs.json) — 2026-12-22 뒤 순서 13에서
// 코드가 바뀌며 참조 25곳이 소리 없이 밀린 일을 막음. 빨강이면 node scripts/readme-refs.mjs --write(밀린 번호를 고침)
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { checkRef, problems } from "../../scripts/readme-refs.mjs"

describe("README 줄 참조", () => {
  it("모든 참조가 적어 둔 글을 가리킴", () => {
    expect(problems()).toEqual([])
  })
  it("견본: 밀린 줄은 한 곳뿐일 때만 옮기고 · 여러 곳 · 바뀐 글 · 적지 않은 참조 · 범위 밖은 다름", () => {
    const f = "scripts/readme-refs.mjs"
    const lines = readFileSync(
      join(import.meta.dirname, "../..", f),
      "utf8",
    ).split("\n")
    expect(checkRef(f, 1, 1, { [`${f}:1-1`]: [lines[0]] })).toEqual({
      ok: true,
    })
    expect(checkRef(f, 4, 4, { [`${f}:4-4`]: [lines[0]] })).toMatchObject({
      ok: false,
      moved: 1,
    })
    expect(checkRef(f, 1, 1, { [`${f}:1-1`]: ["없는 글"] })).toMatchObject({
      ok: false,
      why: expect.stringContaining("글이 바뀜"),
    })
    // 같은 글이 여러 곳이면 옮기지 않음(R-305 — 「: null」을 다른 함수의 줄로 옮겨 붙임)
    const twice = lines.findIndex(
      (l, i) => l.trim() !== "" && lines.indexOf(l) !== i,
    )
    expect(twice).toBeGreaterThan(0)
    const many = checkRef(f, 1, 1, { [`${f}:1-1`]: [lines[twice]] })
    expect(many).toMatchObject({
      ok: false,
      why: expect.stringContaining("글이 여러 곳"),
    })
    expect(many).not.toHaveProperty("moved")
    expect(checkRef(f, 1, 1, {})).toMatchObject({ ok: false })
    expect(checkRef(f, 1, 99999, {})).toMatchObject({
      ok: false,
      why: "줄 범위 밖",
    })
  })
})
