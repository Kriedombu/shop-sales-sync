// T-45 상태 명세 대조표가 명세 표와 맞는지 — docs/spec/screens.md 「상태 명세」 세 표 ↔ test/states-map.mjs
// - 「—」가 아닌 칸은 모두 대조표에 있고 「—」 칸 · 명세에 없는 칸은 없다(명세에 칸이 늘거나 줄면 빨강)
// - 칸마다 견본이나 실제 화면 시험이 하나 이상 · 실제 화면 시험은 그 파일에 그 이름의 it가 있다
// 견본 쪽을 열어 글을 보는 일은 test/e2e/states.test.mjs
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { STATE_MAP, STATE_PLANNED } from "../states-map.mjs"

const ROOT = join(import.meta.dirname, "../..")

/**
 * 「## 상태 명세」 절의 표들을 칸 열쇠(「SC-2 빈」)와 칸 글로
 * @param {string} md
 * @returns {Map<string, string>}
 */
export function specCells(md) {
  const start = md.search(/^## 상태 명세/m)
  if (start < 0) throw new Error("「## 상태 명세」 절이 없음")
  const end = md.indexOf("\n## ", start + 1)
  const lines = md.slice(start, end < 0 ? undefined : end).split("\n")
  const cells = new Map()
  /** @type {string[] | null} */ let head = null
  for (const line of lines) {
    if (!line.startsWith("|")) {
      head = null
      continue
    }
    const row = line
      .slice(1, line.lastIndexOf("|"))
      .split("|")
      .map((c) => c.trim())
    if (row.every((c) => /^-+$/.test(c))) continue
    if (!head) {
      // 머리: 「상태 | SC-1 로그인 | …」 → 화면 열쇠는 첫 낱말
      head = row.slice(1).map((h) => h.split(/\s+/)[0])
      continue
    }
    row.slice(1).forEach((c, i) => {
      if (c !== "—") cells.set(`${head?.[i]} ${row[0]}`, c)
    })
  }
  return cells
}

/** @param {string} ref 「파일 › it 이름 앞부분」 */
export function realRefProblem(ref) {
  const [file, name] = ref.split(" › ")
  if (!file || !name) return `${ref}: 「파일 › 이름」 꼴이 아님`
  const path = join(ROOT, file)
  if (!existsSync(path)) return `${ref}: 파일 없음`
  const src = readFileSync(path, "utf8")
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return new RegExp(`\\bit\\(\\s*["'\`]${esc}`).test(src)
    ? null
    : `${ref}: 그 이름의 it 없음`
}

/**
 * 위반: 로딩 자리 표시(Skeleton)를 그리는데 읽히는 묶음(SkeletonGroup · 쪽 틀의 loading={{ label }})이 없는 파일 —
 * 조각은 장식(aria-hidden)이라 화면 낭독기에 「불러오는 중」이 하나도 읽히지 않는다(T-45 잼: 비용 · 목표 · 모의 수신함)
 * @param {{ file: string, src: string }[]} files
 */
export function bareSkeletons(files) {
  return files
    .filter(
      ({ src }) =>
        /<Skeleton\b/.test(src) &&
        !/<SkeletonGroup\b/.test(src) &&
        !/\bloading=\{\{\s*label:/.test(src),
    )
    .map(({ file }) => file)
}

/** @param {string} dir */
function tsx(dir) {
  /** @type {string[]} */ const out = []
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) out.push(...tsx(p))
    else if (f.endsWith(".tsx")) out.push(p)
  }
  return out
}

/**
 * 만들 화면 목록의 위반: 명세에 칸이 없음 · 대조표에 칸이 이미 있음 · 화면 파일이 생김
 * @param {Map<string, string>} cells
 * @param {Record<string, unknown>} map
 * @param {Record<string, { until: string, why?: string }>} planned
 * @param {(p: string) => boolean} exists
 */
export function plannedProblems(cells, map, planned, exists) {
  /** @type {string[]} */ const bad = []
  for (const [sc, { until }] of Object.entries(planned)) {
    const mine = (/** @type {string} */ k) => k.split(" ")[0] === sc
    const mapped = Object.keys(map).filter(mine)
    if (mapped.length)
      bad.push(
        `${sc}: 대조표에 칸이 있음(${mapped.join(", ")}) — STATE_PLANNED에서 뺄 것`,
      )
    if (exists(join(ROOT, until)))
      bad.push(
        `${sc}: ${until}가 생김 — 칸을 STATE_MAP에 넣고 STATE_PLANNED에서 뺄 것`,
      )
    if (![...cells.keys()].some(mine)) bad.push(`${sc}: 명세에 칸이 없음`)
  }
  return bad
}

const SPEC = readFileSync(join(ROOT, "docs/spec/screens.md"), "utf8")

describe("T-45 상태 명세 대조표", () => {
  const cells = specCells(SPEC)

  it("명세의 「—」 아닌 칸 = 대조표 열쇠(빠짐 · 남음 0)", () => {
    expect(cells.size).toBeGreaterThanOrEqual(74)
    const keys = Object.keys(STATE_MAP)
    expect(keys.filter((k) => !cells.has(k))).toEqual([])
    expect(
      [...cells.keys()].filter(
        (k) => !(k in STATE_MAP) && !(k.split(" ")[0] in STATE_PLANNED),
      ),
    ).toEqual([])
  })

  it("만들 화면(STATE_PLANNED)은 명세에 있고 · 대조표에 칸이 없고 · 화면 파일이 아직 없다", () => {
    expect(
      plannedProblems(cells, STATE_MAP, STATE_PLANNED, existsSync),
    ).toEqual([])
  })

  it("만들 화면 검사가 위반을 잡음(견본)", () => {
    const c = new Map([["SC-9 기본", "x"]])
    expect(
      plannedProblems(
        c,
        { "SC-9 기본": { real: ["a › b"] } },
        {
          "SC-9": { until: "x.tsx", why: "" },
          "SC-0": { until: "y", why: "" },
        },
        (/** @type {string} */ p) => p.endsWith("x.tsx"),
      ),
    ).toEqual([
      "SC-9: 대조표에 칸이 있음(SC-9 기본) — STATE_PLANNED에서 뺄 것",
      "SC-9: x.tsx가 생김 — 칸을 STATE_MAP에 넣고 STATE_PLANNED에서 뺄 것",
      "SC-0: 명세에 칸이 없음",
    ])
  })

  it("칸마다 견본이나 실제 화면 시험이 있고, 견본마다 볼 것이 있다", () => {
    const empty = Object.entries(STATE_MAP)
      .filter(([, c]) => !c.previews?.length && !c.real?.length)
      .map(([k]) => k)
    expect(empty).toEqual([])
    const blind = Object.entries(STATE_MAP).flatMap(([k, c]) =>
      (c.previews ?? [])
        .filter((p) => !p.texts?.length && !p.busy && !p.aria?.length)
        .map((p) => `${k} ${p.url}`),
    )
    expect(blind).toEqual([])
  })

  it("실제 화면 시험은 그 파일에 그 이름의 it가 있다", () => {
    const refs = [
      ...new Set(Object.values(STATE_MAP).flatMap((c) => c.real ?? [])),
    ]
    expect(refs.map(realRefProblem).filter(Boolean)).toEqual([])
  })

  it("로딩 칸의 견본은 자리 표시(busy)를 본다", () => {
    const missing = Object.entries(STATE_MAP)
      .filter(([k]) => k.endsWith(" 로딩"))
      .flatMap(([k, c]) =>
        (c.previews ?? []).filter((p) => !p.busy).map((p) => `${k} ${p.url}`),
      )
    expect(missing).toEqual([])
  })

  it("로딩 자리 표시는 읽히는 묶음 안에(app · 시안 빼고)", () => {
    const files = tsx(join(ROOT, "app"))
      .filter((f) => !f.includes(`${join(ROOT, "app", "design")}`))
      .map((f) => ({
        file: f.replace(ROOT + "/", ""),
        src: readFileSync(f, "utf8"),
      }))
    expect(
      files.filter((f) => /<Skeleton\b/.test(f.src)).length,
    ).toBeGreaterThan(10)
    expect(bareSkeletons(files)).toEqual([])
  })

  it("검사가 위반을 잡음(견본)", () => {
    expect(
      bareSkeletons([
        { file: "a.tsx", src: "<Stack><Skeleton lines={6} /></Stack>" },
        {
          file: "b.tsx",
          src: "<SkeletonGroup label={x}><Skeleton /></SkeletonGroup>",
        },
        {
          file: "c.tsx",
          src: "<OverviewPage loading={{ label: C.loading }}><Skeleton /></OverviewPage>",
        },
      ]),
    ).toEqual(["a.tsx"])
    const md = [
      "## 상태 명세",
      "",
      "| 상태 | SC-1 로그인 | SC-2 통합 매출 |",
      "| --- | --- | --- |",
      "| 기본 | 버튼 | 지표 |",
      "| 빈 | — | 「없음」 |",
      "",
      "## 다음",
    ].join("\n")
    expect([...specCells(md).keys()]).toEqual([
      "SC-1 기본",
      "SC-2 기본",
      "SC-2 빈",
    ])
    expect(realRefProblem("test/e2e/없는.test.mjs › 무엇")).toMatch(/파일 없음/)
    expect(
      realRefProblem("test/e2e/states.test.mjs › 이런 이름은 없다"),
    ).toMatch(/it 없음/)
    expect(realRefProblem("이름만")).toMatch(/꼴이 아님/)
  })
})
