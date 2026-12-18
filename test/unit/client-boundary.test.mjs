// 서버 컴포넌트는 "use client" 파일에서 컴포넌트(PascalCase)만 가져온다 — 배열 · 수 · 함수 같은 값은 서버에서
// 클라이언트 참조 객체가 되어 쓰면 깨진다(먼저 순서 6: loading.tsx가 칸 정의 배열을 가져와 「a.map is not a function」 500)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../..")
const isClient = (/** @type {string} */ src) =>
  /^\s*(\/\/[^\n]*\n\s*)*["']use client["']/.test(src)

/** @returns {string[]} */
function walk(/** @type {string} */ dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory()
      ? walk(p)
      : /\.(tsx?|mjs)$/.test(f)
        ? [p]
        : []
  })
}

function resolveImport(/** @type {string} */ from, /** @type {string} */ spec) {
  const base = spec.startsWith("@/")
    ? join(ROOT, spec.slice(2))
    : resolve(dirname(from), spec)
  for (const ext of ["", ".tsx", ".ts", ".mjs", "/index.tsx", "/index.ts"])
    if (existsSync(base + ext) && statSync(base + ext).isFile())
      return base + ext
  return null
}

/** 위반: 서버 파일이 클라이언트 파일에서 가져온 컴포넌트가 아닌 이름 */
export function boundaryViolations(
  /** @type {{ file: string, src: string }[]} */ files,
  /** @type {(from: string, spec: string) => string | null} */ res,
  /** @type {(file: string) => string} */ read,
) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files) {
    if (isClient(src)) continue
    for (const m of src.matchAll(
      /import\s+(?!type\b)\{([^}]*)\}\s+from\s+["']((?:\.|@\/)[^"']+)["']/g,
    )) {
      const target = res(file, m[2])
      if (!target || !isClient(read(target))) continue
      for (const raw of m[1].split(",")) {
        const name = raw.trim()
        if (!name || name.startsWith("type ")) continue
        const local = name.split(/\s+as\s+/)[0].trim()
        if (!/^[A-Z][a-z]/.test(local))
          bad.push(`${file.replace(ROOT + "/", "")}: ${local}`)
      }
    }
  }
  return bad
}

/**
 * 위반: 보호 화면(app/(app) 아래)에 loading.tsx가 있는데 같은 폴더 layout이 requireSession을 부르지 않음.
 * loading은 page를 Suspense로 감싸 200을 먼저 흘리므로 page 안의 넘김은 307이 되지 못한다
 */
export function loadingGuardViolations(
  /** @type {string[]} */ files,
  /** @type {(file: string) => string | null} */ read,
) {
  return files
    .filter((f) => /\/app\/\(app\)\/.+\/loading\.tsx$/.test(f))
    .filter((f) => {
      const layout = read(join(dirname(f), "layout.tsx"))
      return !layout || !/await\s+requireSession\(/.test(layout)
    })
    .map((f) => f.replace(ROOT + "/", ""))
}

describe("loading 경계와 로그인 넘김", () => {
  it("loading.tsx가 있는 보호 화면은 같은 폴더 layout에서 로그인 확인", () => {
    const files = walk(join(ROOT, "app"))
    expect(files.some((f) => f.endsWith("/loading.tsx"))).toBe(true)
    const read = (/** @type {string} */ f) =>
      existsSync(f) ? readFileSync(f, "utf8") : null
    expect(loadingGuardViolations(files, read)).toEqual([])
  })

  it("검사가 위반을 잡음(견본)", () => {
    const mods = /** @type {Record<string, string>} */ ({
      [`${ROOT}/app/(app)/ok/layout.tsx`]: 'await requireSession("/ok")',
      [`${ROOT}/app/(app)/thin/layout.tsx`]: "return children",
    })
    const files = ["ok", "thin", "none"].map(
      (d) => `${ROOT}/app/(app)/${d}/loading.tsx`,
    )
    expect(loadingGuardViolations(files, (f) => mods[f] ?? null)).toEqual([
      "app/(app)/thin/loading.tsx",
      "app/(app)/none/loading.tsx",
    ])
  })
})

describe("서버 · 클라이언트 경계", () => {
  it("app/ 서버 파일이 클라이언트 파일에서 컴포넌트만 가져옴", () => {
    const files = walk(join(ROOT, "app")).map((file) => ({
      file,
      src: readFileSync(file, "utf8"),
    }))
    expect(files.length).toBeGreaterThan(20)
    expect(
      boundaryViolations(files, resolveImport, (f) => readFileSync(f, "utf8")),
    ).toEqual([])
  })

  it("검사가 위반을 잡음(견본)", () => {
    const mods = {
      "/x/block.tsx":
        '"use client"\nexport const COLS = []\nexport function Block() {}',
      "/x/plain.ts": "export const COLS = []",
    }
    const res = (/** @type {string} */ _f, /** @type {string} */ s) =>
      `/x/${s.slice(2)}`
    const read = (/** @type {string} */ f) =>
      mods[/** @type {keyof typeof mods} */ (f)]
    const files = [
      {
        file: "/x/loading.tsx",
        src: 'import { Block, COLS, type Row } from "./block.tsx"',
      },
      { file: "/x/ok.tsx", src: 'import { COLS } from "./plain.ts"' },
      {
        file: "/x/client.tsx",
        src: '"use client"\nimport { COLS } from "./block.tsx"',
      },
    ]
    expect(boundaryViolations(files, res, read)).toEqual([
      "/x/loading.tsx: COLS",
    ])
  })
})
