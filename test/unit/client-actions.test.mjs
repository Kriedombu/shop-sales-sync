// 화면은 서버 동작을 app/(app)/client-actions.ts에서만 가져오고, 그 파일은 동작마다 safe()로 감싼다(lib/client/safe-action.ts).
// 까닭(재현 R-311 · R-312): 감싸지 않은 서버 동작은 네트워크가 끊기면 거절되어 오류 화면이 뜨고 확인 창이 말없이 닫혔다 ·
// 세션 끝남을 화면마다 따로 받아 일부 화면은 로그인 안내 없이 일반 오류만 보였다
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../..")
const CLIENT_ACTIONS = join(ROOT, "app/(app)/client-actions.ts")
const isServer = (/** @type {string} */ src) =>
  /^\s*(\/\/[^\n]*\n\s*)*["']use server["']/.test(src)

/** @returns {string[]} */
function walk(/** @type {string} */ dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : []
  })
}

function resolveImport(/** @type {string} */ from, /** @type {string} */ spec) {
  const base = spec.startsWith("@/")
    ? join(ROOT, spec.slice(2))
    : resolve(dirname(from), spec)
  for (const ext of ["", ".ts", ".tsx", "/index.ts"])
    if (existsSync(base + ext) && statSync(base + ext).isFile())
      return base + ext
  return null
}

/** 위반: client-actions.ts 밖에서 "use server" 파일의 값을 가져옴(type만 가져오는 것은 됨) */
export function directImportViolations(
  /** @type {{ file: string, src: string }[]} */ files,
  /** @type {(from: string, spec: string) => string | null} */ res,
  /** @type {(file: string) => string} */ read,
  /** @type {string} */ allowed,
) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files) {
    if (file === allowed || isServer(src)) continue
    for (const m of src.matchAll(
      /import\s+(?!type\b)([^"';]+?)\s+from\s+["']((?:\.|@\/)[^"']+)["']/g,
    )) {
      const target = res(file, m[2])
      if (!target || !isServer(read(target))) continue
      const names = m[1].startsWith("{")
        ? m[1]
            .slice(1, -1)
            .split(",")
            .map((n) => n.trim())
            .filter((n) => n && !n.startsWith("type "))
        : [m[1].trim()]
      if (names.length) bad.push(`${file.replace(ROOT + "/", "")}: ${m[2]}`)
    }
  }
  return bad
}

/** 위반: "use server" 파일이 내보낸 동작 중 client-actions에 safe()로 감싼 줄이 없는 것 */
export function unwrappedActions(
  /** @type {{ file: string, src: string }[]} */ servers,
  /** @type {string} */ clientSrc,
) {
  const wrapped = new Set(
    [...clientSrc.matchAll(/export const (\w+) = safe\(\w+\.(\w+)\)/g)]
      .filter((m) => m[1] === m[2])
      .map((m) => m[1]),
  )
  return servers.flatMap(({ file, src }) =>
    [...src.matchAll(/^export const (\w+) = action\(/gm)]
      .map((m) => m[1])
      .filter((n) => !wrapped.has(n))
      .map((n) => `${file.replace(ROOT + "/", "")}: ${n}`),
  )
}

describe("서버 동작은 감싼 길로만", () => {
  const files = walk(join(ROOT, "app")).map((file) => ({
    file,
    src: readFileSync(file, "utf8"),
  }))
  const servers = files.filter((f) => isServer(f.src))

  it("서버 동작 파일이 있고 동작을 내보냄", () => {
    expect(servers.length).toBeGreaterThanOrEqual(10)
    expect(
      servers.flatMap((s) => [
        ...s.src.matchAll(/^export const \w+ = action\(/gm),
      ]).length,
    ).toBeGreaterThanOrEqual(40)
  })

  it("화면이 use server 파일을 직접 가져오지 않음", () => {
    expect(
      directImportViolations(
        files,
        resolveImport,
        (f) => readFileSync(f, "utf8"),
        CLIENT_ACTIONS,
      ),
    ).toEqual([])
  })

  it("모든 서버 동작이 client-actions.ts에서 safe()로 감싸짐", () => {
    expect(
      unwrappedActions(servers, readFileSync(CLIENT_ACTIONS, "utf8")),
    ).toEqual([])
  })

  it("검사가 위반을 잡음(견본)", () => {
    const mods = /** @type {Record<string, string>} */ ({
      "/x/actions.ts": '"use server"\nexport const go = action(async () => 1)',
      "/x/plain.ts": "export const COLS = []",
    })
    const res = (/** @type {string} */ _f, /** @type {string} */ s) =>
      `/x/${s.slice(2)}.ts`
    const read = (/** @type {string} */ f) => mods[f] ?? ""
    const src = [
      { file: "/x/a.tsx", src: 'import { go } from "./actions"' },
      { file: "/x/b.tsx", src: 'import * as all from "./actions"' },
      { file: "/x/c.tsx", src: 'import type { Go } from "./actions"' },
      { file: "/x/d.tsx", src: 'import { COLS } from "./plain"' },
      { file: "/x/client-actions.ts", src: 'import * as m from "./actions"' },
    ]
    expect(
      directImportViolations(src, res, read, "/x/client-actions.ts"),
    ).toEqual(["/x/a.tsx: ./actions", "/x/b.tsx: ./actions"])
    const server = [{ file: "/x/actions.ts", src: mods["/x/actions.ts"] }]
    expect(unwrappedActions(server, "export const go = m.go")).toEqual([
      "/x/actions.ts: go",
    ])
    expect(unwrappedActions(server, "export const go = safe(m.go)")).toEqual([])
  })
})
