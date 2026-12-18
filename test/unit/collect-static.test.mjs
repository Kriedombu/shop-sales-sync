// 먼저 순서 5 판정 표 C29(plan a5-plan.md) · 결정 D-013 — 수집 코드의 정적 검사
// - 큐 잠금은 행 잠금만(권고 잠금 pg_advisory 없음 — 트랜잭션 풀러에서 지켜지지 않음)
// - 임대 · 시각은 clock_timestamp()(now()는 트랜잭션 시작 시각이라 잠금을 기다린 시간이 빠짐)
// - 트랜잭션 안에서 HTTP · 기다림 없음(고객사마다 연결 하나 — 연결을 쥔 채 네트워크를 기다리면 같은 인스턴스의 DB 일이 막힘)
// - 수집기는 데이터 · 토큰 요청을 send · tokenRequest로만(호출 제한 · 만료 규칙을 거침)
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const DIR = join(import.meta.dirname, "../../lib/collect")

/** 주석을 뺀 본문 */
const strip = (/** @type {string} */ s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1")

/** @returns {{ file: string, src: string }[]} */
export function collectSources(dir = DIR) {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".mjs"))
    .map((f) => ({ file: f, src: strip(readFileSync(join(dir, f), "utf8")) }))
}

/** `$transaction(` 호출마다 괄호가 닫힐 때까지의 본문 */
export function transactionBodies(/** @type {string} */ src) {
  return callBodies(src, "$transaction")
}

/** 함수 호출 `<name>(`마다 괄호가 닫힐 때까지의 본문 */
export function callBodies(
  /** @type {string} */ src,
  /** @type {string} */ name,
) {
  /** @type {string[]} */
  const out = []
  let i = src.indexOf(`${name}(`)
  while (i >= 0) {
    let depth = 0
    let j = i + name.length
    for (; j < src.length; j++) {
      if (src[j] === "(") depth++
      else if (src[j] === ")" && --depth === 0) break
    }
    out.push(src.slice(i, j + 1))
    i = src.indexOf(`${name}(`, j)
  }
  return out
}

/** 위반 목록 @param {{ file: string, src: string }[]} files */
export function violations(files) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files) {
    if (/pg_advisory/i.test(src)) bad.push(`${file}: pg_advisory`)
    if (/(?<![.\w])now\(\)/i.test(src)) bad.push(`${file}: now()`)
    for (const body of transactionBodies(src))
      for (const call of [
        "fetch(",
        "send(",
        "tokenRequest(",
        "request(",
        "sleep(",
        "setTimeout(",
      ])
        if (body.includes(call))
          bad.push(`${file}: 트랜잭션 안에서 ${call.slice(0, -1)}`)
    if (
      file !== "http.mjs" &&
      /import\s*{[^}]*\brequest\b[^}]*}\s*from\s*"\.\/http\.mjs"/.test(src)
    )
      bad.push(`${file}: request를 직접 가져옴`)
  }
  return bad
}

describe("C29 수집 코드 정적 검사", () => {
  it("lib/collect에 위반 없음", () => {
    const files = collectSources()
    expect(files.length).toBeGreaterThan(5)
    expect(violations(files)).toEqual([])
  })

  it("검사가 위반을 잡음(견본)", () => {
    const sample = [
      {
        file: "a.mjs",
        src: "await tx.$queryRaw`SELECT pg_advisory_xact_lock(1)`",
      },
      {
        file: "b.mjs",
        src: "const t = Date.now(); await tx.$queryRaw`SELECT lease_until <= now()`",
      },
      {
        file: "c.mjs",
        src: "await db.$transaction(async (tx) => { const r = await tokenRequest(http, p, {}); return f(r) }, X)",
      },
      { file: "d.mjs", src: 'import { request, send } from "./http.mjs"' },
      {
        file: "e.mjs",
        src: "await db.$transaction(async (tx) => { await x(); }); await tokenRequest(http, p, {})",
      },
    ]
    expect(violations(sample)).toEqual([
      "a.mjs: pg_advisory",
      "b.mjs: now()",
      "c.mjs: 트랜잭션 안에서 tokenRequest",
      "d.mjs: request를 직접 가져옴",
    ])
  })
})

describe("시험 파일이 큐를 남기지 않음", () => {
  it("resetQueue를 쓰는 시험 파일은 afterAll에서도 큐를 비움(파일 순서는 지난 실행 기록으로 정해져 CI와 다를 수 있음)", () => {
    const root = join(import.meta.dirname, "..")
    /** @type {string[]} */
    const bad = []
    for (const dir of ["db", "e2e"])
      for (const f of readdirSync(join(root, dir)).filter((x) =>
        x.endsWith(".test.mjs"),
      )) {
        const src = readFileSync(join(root, dir, f), "utf8")
        if (
          src.includes("resetQueue") &&
          !callBodies(src, "afterAll").some((b) => b.includes("resetQueue("))
        )
          bad.push(`${dir}/${f}`)
      }
    expect(bad).toEqual([])
  })
})
