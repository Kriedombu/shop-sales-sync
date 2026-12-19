// 「use client」 파일이 값으로 가져오는 모듈을 따라가 서버 전용(Prisma · node: 내장 · 「/node」 진입점)에 닿으면 빨강.
// 7-F에서 화면이 lib/settings/view.ts의 상수를 값으로 가져와 Prisma가 브라우저 묶음에 들어가고 화면이 500이 된 사고의 재발 막기
// (Next 공식 문서 「Preventing environment poisoning」 — 타입만 쓰면 `import type`, 공용 상수는 서버 모듈 밖 순수 모듈에)
// - 「use server」 파일은 따라가지 않는다(클라이언트에는 액션 참조만 간다)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../..")

/** @param {string} specifier */
const serverOnly = (specifier) =>
  specifier === "@prisma/client" ||
  specifier.startsWith("node:") ||
  /\/node$/.test(specifier)

/** 값 가져오기(타입만인 것 빼고)의 모듈 이름 @param {string} src */
export function valueImports(src) {
  const out = []
  const re =
    /(?:^|\n)\s*(import|export)\s+(type\s+)?(?:([^'"]*?)\s+from\s+)?["']([^"']+)["']/g
  for (const m of src.matchAll(re)) {
    if (m[2]) continue
    const clause = (m[3] ?? "").trim()
    if (m[1] === "export" && clause === "") continue
    // 중괄호 안이 모두 `type X`면 타입만
    const braces = /^\{([\s\S]*)\}$/.exec(clause)
    if (
      braces &&
      braces[1]
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
        .every((x) => x.startsWith("type "))
    )
      continue
    out.push(m[4])
  }
  return out
}

/** @param {string} from @param {string} spec */
function resolveLocal(from, spec) {
  const base = spec.startsWith("@/")
    ? join(ROOT, spec.slice(2))
    : spec.startsWith(".")
      ? join(dirname(from), spec)
      : null
  if (!base) return null
  for (const ext of [
    "",
    ".ts",
    ".tsx",
    ".mjs",
    ".js",
    "/index.ts",
    "/index.tsx",
  ]) {
    const f = base + ext
    if (existsSync(f) && statSync(f).isFile()) return f
  }
  return null
}

const isUseServer = (/** @type {string} */ src) =>
  /^\s*(\/\/[^\n]*\n|\s)*["']use server["']/.test(src)
const isUseClient = (/** @type {string} */ src) =>
  /^\s*(\/\/[^\n]*\n|\s)*["']use client["']/.test(src)

/** 한 「use client」 파일에서 서버 전용에 닿는 길(없으면 빈 목록) @param {string} file */
export function poisonPaths(file) {
  /** @type {string[]} */
  const found = []
  const seen = new Set()
  /** @param {string} f @param {string[]} chain */
  const walk = (f, chain) => {
    if (seen.has(f)) return
    seen.add(f)
    const src = readFileSync(f, "utf8")
    if (chain.length > 0 && isUseServer(src)) return
    for (const spec of valueImports(src)) {
      const next = [...chain, spec]
      if (serverOnly(spec)) {
        found.push([relative(ROOT, file), ...next].join(" → "))
        continue
      }
      const local = resolveLocal(f, spec)
      if (local) walk(local, next)
    }
  }
  walk(file, [])
  return found
}

/** @param {string} dir @returns {string[]} */
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return e.name === "node_modules" ? [] : files(p)
    return /\.(tsx?|mjs)$/.test(e.name) ? [p] : []
  })
}

describe("클라이언트 묶음에 서버 전용 모듈이 들어가지 않음", () => {
  it("app 아래 「use client」 파일 모두", () => {
    const clients = files(join(ROOT, "app")).filter((f) =>
      isUseClient(readFileSync(f, "utf8")),
    )
    expect(clients.length).toBeGreaterThan(5)
    expect(clients.flatMap(poisonPaths)).toEqual([])
  })

  it("검사 자체 — 값 가져오기 · 타입만 가려냄", () => {
    expect(
      valueImports(
        [
          'import type { A } from "a"',
          'import { type B, type C } from "b"',
          'import { D, type E } from "d"',
          'import F from "f"',
          'import "g"',
          'export { H } from "h"',
          'export type { I } from "i"',
        ].join("\n"),
      ),
    ).toEqual(["d", "f", "g", "h"])
    expect(serverOnly("@prisma/client")).toBe(true)
    expect(serverOnly("node:crypto")).toBe(true)
    expect(serverOnly("read-excel-file/node")).toBe(true)
    expect(serverOnly("kriedombu-ui")).toBe(false)
  })
})
