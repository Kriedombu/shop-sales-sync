// R-363 시험이 띄우는 셸 실행기는 실행기의 제어 변수를 물려받지 않음 — test/runner-env.mjs cleanEnv
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { cleanEnv, RUNNER_CONTROL, RUNNER_INHERIT_OK } from "../runner-env.mjs"

const ROOT = join(import.meta.dirname, "../..")
/** @param {string} dir @returns {string[]} */
const walk = (dir) =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? walk(join(dir, e.name))
      : e.name.endsWith(".sh")
        ? [join(dir, e.name)]
        : [],
  )

describe("R-363 실행기 제어 변수를 시험에 물려주지 않음", () => {
  it("scripts/의 셸 실행기가 내보내는 변수는 모두 목록에 있음(새 export가 생기면 여기서 빨강)", () => {
    const exported = new Set(
      walk("scripts").flatMap((f) =>
        [
          ...readFileSync(join(ROOT, f), "utf8").matchAll(
            /\bexport ([A-Z_][A-Z0-9_]*)/g,
          ),
        ].map((m) => m[1]),
      ),
    )
    expect(exported.size).toBeGreaterThan(0)
    for (const k of exported)
      expect([...RUNNER_CONTROL, ...RUNNER_INHERIT_OK], k).toContain(k)
  })

  it("셸 실행기를 띄우는 단위 시험은 `...process.env` 대신 cleanEnv", () => {
    const dir = join(ROOT, "test/unit")
    const bad = readdirSync(dir)
      .filter((f) => f.endsWith(".test.mjs"))
      .filter((f) => {
        const src = readFileSync(join(dir, f), "utf8")
        return (
          /scripts\/[\w/.-]+\.sh|runner\.sh/.test(src) &&
          /\.\.\.process\.env\b/.test(src)
        )
      })
    expect(bad).toEqual([])
  })

  it("cleanEnv는 제어 변수를 지우고 덧붙인 값 · 일반 값은 남김", () => {
    process.env.BROWSER_LOCK_HELD = "1"
    process.env.SSS_NO_NOTIFY = "1"
    try {
      const e = cleanEnv({ HOME: "/x" })
      expect(e.BROWSER_LOCK_HELD).toBeUndefined()
      expect(e.SSS_NO_NOTIFY).toBeUndefined()
      expect(e.HOME).toBe("/x")
      expect(e.PATH).toBe(process.env.PATH)
    } finally {
      delete process.env.BROWSER_LOCK_HELD
      delete process.env.SSS_NO_NOTIFY
    }
  })
})
