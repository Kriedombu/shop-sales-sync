// README의 코드 줄 참조(`lib/…:12` · `app/…:3-9`)가 가리키는 글을 docs/readme-refs.json에 적어 두고 지금 파일과 견준다.
// 코드가 바뀌어 줄이 밀리면 참조가 소리 없이 엉뚱한 줄을 가리킨다(2026-12-22 뒤 순서 13에서 25곳이 밀림) — 시험
// test/unit/readme-refs.test.mjs가 빨강으로 알리고, --write가 적어 둔 글을 지금 파일에서 찾아(원래 자리에서 가장 가까운 곳)
// 번호를 고친다. 글이 바뀌어 찾지 못하면 사람이 README를 고친 뒤 --write(새 참조 · 고친 참조의 글을 다시 적음)
// 쓰는 법: node scripts/readme-refs.mjs [--write]
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const ROOT = join(import.meta.dirname, "..")
export const README = join(ROOT, "README.md")
export const STORE = join(ROOT, "docs/readme-refs.json")
export const REF =
  /`((?:lib|app|scripts|test|prisma|proxy)[^`:\s]*):(\d+)(?:-(\d+))?`/g

/** @param {string} f */
const linesOf = (f) =>
  existsSync(join(ROOT, f))
    ? readFileSync(join(ROOT, f), "utf8").split("\n")
    : null

/**
 * 참조 하나의 상태
 * @param {string} f @param {number} a @param {number} b
 * @param {Record<string, string[]>} store
 * @returns {{ ok: true } | { ok: false, why: string, moved?: number }}
 */
export function checkRef(f, a, b, store) {
  const lines = linesOf(f)
  if (!lines) return { ok: false, why: "파일 없음" }
  if (b < a || b > lines.length) return { ok: false, why: "줄 범위 밖" }
  const want = store[`${f}:${a}-${b}`]
  if (!want) return { ok: false, why: "적어 둔 글 없음(--write로 적음)" }
  const now = lines.slice(a - 1, b)
  if (now.join("\n") === want.join("\n")) return { ok: true }
  const hits = []
  for (let i = 0; i + want.length <= lines.length; i++)
    if (lines.slice(i, i + want.length).join("\n") === want.join("\n"))
      hits.push(i + 1)
  if (hits.length === 0)
    return { ok: false, why: "글이 바뀜(README를 고친 뒤 --write)" }
  // 같은 글이 여러 곳(「: null」 같은 짧은 줄)이면 가까운 곳을 고르지 않음 — 다른 함수의 줄로 옮겨 붙인 일(재현 R-305)
  if (hits.length > 1)
    return {
      ok: false,
      why: `글이 여러 곳(${hits.join(" · ")}) — 고르지 않음(README의 참조를 뜻이 맞는 줄로 고친 뒤 --write)`,
    }
  return { ok: false, why: `줄이 밀림 → ${hits[0]}`, moved: hits[0] }
}

/** @returns {Record<string, string[]>} */
const loadStore = () =>
  existsSync(STORE) ? JSON.parse(readFileSync(STORE, "utf8")) : {}

/** README의 참조 모두 @param {string} text */
export const refsOf = (text) =>
  [...text.matchAll(REF)].map((m) => ({
    f: m[1],
    a: Number(m[2]),
    b: Number(m[3] ?? m[2]),
  }))

/** 다른 참조 목록 @returns {string[]} */
export function problems() {
  const store = loadStore()
  return refsOf(readFileSync(README, "utf8")).flatMap(({ f, a, b }) => {
    const r = checkRef(f, a, b, store)
    return r.ok ? [] : [`${f}:${a}${b === a ? "" : `-${b}`} ${r.why}`]
  })
}

/**
 * 밀린 참조의 번호를 고치고 참조의 글을 적음. 새 참조는 지금 글을 적고, 글이 바뀐 참조는 적어 둔 글을 그대로 두고 돌려줌
 * (사람이 README를 고치거나 — 번호가 바뀌면 새 참조 — docs/readme-refs.json에서 그 줄을 지워 받아들임)
 * @returns {string[]} 고치지 못한 것
 */
export function write() {
  const store = loadStore()
  /** @type {string[]} */
  const left = []
  /** @type {Record<string, string[]>} */
  const next = {}
  const text = readFileSync(README, "utf8").replace(
    REF,
    (
      all,
      /** @type {string} */ f,
      /** @type {string} */ a0,
      /** @type {string | undefined} */ b0,
    ) => {
      const a = Number(a0)
      const b = Number(b0 ?? a0)
      const r = checkRef(f, a, b, store)
      const lines = linesOf(f)
      if (r.ok || r.why.startsWith("적어 둔 글 없음")) {
        if (lines && b <= lines.length)
          next[`${f}:${a}-${b}`] = lines.slice(a - 1, b)
        return all
      }
      if (r.moved !== undefined) {
        const n = r.moved
        next[`${f}:${n}-${n + b - a}`] = store[`${f}:${a}-${b}`]
        return `\`${f}:${n}${b0 ? `-${n + b - a}` : ""}\``
      }
      left.push(`${f}:${a}${b === a ? "" : `-${b}`} ${r.why}`)
      const kept = store[`${f}:${a}-${b}`]
      if (kept) next[`${f}:${a}-${b}`] = kept
      return all
    },
  )
  writeFileSync(README, text)
  writeFileSync(STORE, `${JSON.stringify(next, null, 1)}\n`)
  return left
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (process.argv.includes("--write")) {
    const left = write()
    for (const x of left) console.log(`고치지 못함 ${x}`)
    console.log(
      `README 줄 참조 ${refsOf(readFileSync(README, "utf8")).length}개 적음`,
    )
    process.exit(left.length ? 1 : 0)
  }
  const bad = problems()
  for (const x of bad) console.log(x)
  console.log(
    bad.length
      ? `README 줄 참조 ${bad.length}개 다름`
      : "README 줄 참조 모두 맞음",
  )
  process.exit(bad.length ? 1 : 0)
}
