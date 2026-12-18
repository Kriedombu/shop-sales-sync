// 시험 · 실행기가 「남이 남긴 것」을 자기 것으로 읽지 않게 막는 검사(2026-12-19 e2e 7건 빨강의 원인 둘)
// ① next start를 띄우는 곳은 먼저 assertPortFree — 앞 실행이 남긴 서버가 포트를 쥐고 있으면 그 서버를 보고 지나감
// ② 시험의 mock.change 읽기는 id 표시(changeMark) 뒤만 — 이 표는 시험 파일 사이에 비우지 않아 파일 차례가
//    바뀌면(로컬은 앞 실행 시간으로 차례를 정함) 앞 파일의 줄까지 센다
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../..")

/** @returns {string[]} */
function walk(/** @type {string} */ dir) {
  return readdirSync(dir).flatMap((f) => {
    if (f === "node_modules" || f.startsWith(".")) return []
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : /\.mjs$/.test(f) ? [p] : []
  })
}

/** 위반: next start를 띄우기 전에 assertPortFree를 부르지 않음 */
export function portViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files) {
    for (const m of src.matchAll(/\["start",\s*"-p"/g)) {
      const before = src.slice(0, m.index)
      const spawnAt = before.lastIndexOf("spawn(")
      const checkAt = before.lastIndexOf("await assertPortFree(")
      if (checkAt < 0 || checkAt > spawnAt || spawnAt - checkAt > 400)
        bad.push(file.replace(ROOT + "/", ""))
    }
  }
  return bad
}

/** 위반: mock.change를 읽는 SQL 글에 id 거름(id > …)이 없음. 표시를 재는 max(id)는 됨 */
export function changeReadViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files)
    for (const m of src.matchAll(/`[^`]*`|"[^"\n]*"|'[^'\n]*'/g)) {
      const s = m[0]
      if (!/\bfrom\s+mock\.change\b/i.test(s)) continue
      if (!/\bid\s*>|max\(id\)/i.test(s))
        bad.push(`${file.replace(ROOT + "/", "")}: ${s.slice(0, 60)}`)
    }
  return bad
}

const read = (/** @type {string[]} */ dirs) =>
  dirs
    .flatMap((d) => walk(join(ROOT, d)))
    .map((file) => ({ file, src: readFileSync(file, "utf8") }))

describe("시험 위생", () => {
  it("next start를 띄우는 곳은 모두 먼저 포트가 비었는지 확인", () => {
    const files = read(["scripts", "test/e2e", "test/db"])
    const spawners = files.filter((f) => /\["start",\s*"-p"/.test(f.src))
    expect(spawners.length).toBeGreaterThanOrEqual(6)
    expect(portViolations(files)).toEqual([])
  })

  it("시험의 mock.change 읽기는 id 표시 뒤만", () => {
    const files = read(["test/e2e", "test/db"])
    expect(files.some((f) => /from\s+mock\.change/i.test(f.src))).toBe(true)
    expect(changeReadViolations(files)).toEqual([])
  })

  it("검사가 위반을 잡음(견본)", () => {
    expect(
      portViolations([
        {
          file: "/x/bad.mjs",
          src: 'const p = spawn(next, ["start", "-p", "1"])',
        },
        {
          file: "/x/ok.mjs",
          src: 'await assertPortFree(1)\nconst p = spawn(next, ["start", "-p", "1"])',
        },
      ]),
    ).toEqual(["/x/bad.mjs"])
    expect(
      changeReadViolations([
        {
          file: "/x/a.mjs",
          src: `q("select * from mock.change where kind = 'revise'")\nq("select coalesce(max(id), 0) from mock.change")\nq(\`SELECT x\n FROM mock.change WHERE id > $1\`)`,
        },
      ]),
    ).toEqual(["/x/a.mjs: \"select * from mock.change where kind = 'revise'\""])
  })
})
