// 먼저 순서 7 판정 표 S(역할 · plan a7-plan.md) · 결정 D-021 · E26 — Server Action 역할 정적 검사
// - "use server" 파일이 내보내는 것은 모두 action(…)으로 감싼다(감싸지 않으면 세션 · 역할 확인이 빠진다)
// - `{ viewer: true }`(조회자 허용)는 허용 목록 VIEWER_ACTIONS에 있는 이름에만
// 실제 요청으로 거절되는지는 e2e auth.test.mjs D12가 본다
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"
import { VIEWER_ACTIONS } from "../roles-kit.mjs"

const ROOT = join(import.meta.dirname, "../..")

/** 주석을 뺀 본문 */
const strip = (/** @type {string} */ s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1")

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) return walk(p)
    return /\.(ts|tsx|mjs)$/.test(f) ? [p] : []
  })
}

/** @returns {{ file: string, src: string }[]} */
function serverActionFiles() {
  return ["app", "lib"]
    .flatMap((d) => walk(join(ROOT, d)))
    .map((p) => ({ file: relative(ROOT, p), src: readFileSync(p, "utf8") }))
    .filter(({ src }) => /^\s*["']use server["']/.test(strip(src)))
    .map(({ file, src }) => ({ file, src: strip(src) }))
}

/** `start`의 `(`부터 닫는 괄호까지에서 맨 바깥 인자들(쉼표로 나눔 · 괄호 · 중괄호 · 대괄호 안 쉼표는 무시) */
function topArgs(/** @type {string} */ src, /** @type {number} */ start) {
  /** @type {string[]} */
  const args = []
  let depth = 0
  let from = start + 1
  for (let j = start; j < src.length; j++) {
    const c = src[j]
    if ("({[".includes(c)) depth++
    else if (")}]".includes(c)) {
      if (--depth === 0) {
        args.push(src.slice(from, j))
        break
      }
    } else if (c === "," && depth === 1) {
      args.push(src.slice(from, j))
      from = j + 1
    }
  }
  return args.map((a) => a.trim()).filter(Boolean)
}

/** 위반 목록 @param {{ file: string, src: string }[]} files @param {string[]} allowed */
export function roleViolations(files, allowed = VIEWER_ACTIONS) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files) {
    const exported = [
      ...src.matchAll(
        /export\s+(?:default\s+)?(?:async\s+)?(?:function\s*\*?\s*(\w*)|const\s+(\w+)\s*=)/g,
      ),
    ]
    for (const m of exported) {
      const name = m[1] ?? m[2] ?? "default"
      const after = src.slice(m.index + m[0].length)
      const wrapped = m[2] !== undefined && /^\s*action\(/.test(after)
      if (!wrapped) {
        bad.push(`${file}: ${name} — action()으로 감싸지 않음`)
        continue
      }
      // 감싼 함수 뒤 둘째 인자(설정)만 본다 — 함수 본문의 viewer 낱말은 상관없음
      const opts = topArgs(after, after.indexOf("(")).slice(1).join(",")
      if (/viewer\s*:\s*true/.test(opts) && !allowed.includes(name))
        bad.push(`${file}: ${name} — 조회자 허용 목록 밖인데 viewer: true`)
    }
    if (/export\s*\{/.test(src))
      bad.push(`${file}: export { … } 꼴은 검사할 수 없음 — export const로`)
  }
  return bad
}

describe("Server Action 역할 정적 검사", () => {
  it('레포의 "use server" 파일 전부 — 위반 0', () => {
    const files = serverActionFiles()
    expect(files.length).toBeGreaterThan(0)
    expect(roleViolations(files)).toEqual([])
  })

  it("견본: 감싸지 않은 내보내기 · 허용 목록 밖 viewer: true · export { } → 잡음", () => {
    const f = (/** @type {string} */ src) => [{ file: "x.ts", src }]
    expect(
      roleViolations(f("export async function saveCost(x) { return x }")),
    ).toHaveLength(1)
    expect(
      roleViolations(f("export const saveCost = async (s) => ({ ok: true })")),
    ).toHaveLength(1)
    expect(
      roleViolations(
        f(
          "export const saveCost = action(async (s, r) => ({ ok: true }), { viewer: true })",
        ),
      ),
    ).toHaveLength(1)
    expect(roleViolations(f("const a = 1\nexport { a }"))).toHaveLength(1)
  })

  it("견본: 허용 목록 안 viewer: true · 기본(관리자만) → 통과", () => {
    const f = (/** @type {string} */ src) => [{ file: "x.ts", src }]
    expect(
      roleViolations(
        f(
          "export const saveTiles = action(async (s, r, t) => ({ ok: true }), { viewer: true })\n" +
            "export const saveCost = action(async (s, r) => ({ ok: true, viewer: true }))",
        ),
      ),
    ).toEqual([])
  })
})
