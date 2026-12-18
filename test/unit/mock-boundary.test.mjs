// M15 모의 서버 경계 — 우리 앱 · 수집기는 모의 서버를 HTTP로만 만난다(api.md 「모의 채널 · 매체 계약」 · data-model.md 「모의 서버 상태」).
// 모의 서버의 표(mock 스키마) · 코드(lib/mock)를 쓰는 곳은 모의 서버 자신 · 시드 · 계약 대조뿐이다
import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../..")
// 살펴볼 폴더(운영 코드 · 스크립트). 시험 · 마이그레이션 · 문서는 뺀다
const DIRS = ["app", "lib", "scripts"]
const EXT = /\.(mjs|js|ts|tsx|cjs)$/

/** 경로 → 쓸 수 있는 것 */
const ALLOWED = [
  { path: /^lib\/mock\//, what: "all" },
  { path: /^app\/mock\//, what: "all" },
  // 시드는 모의 계정(mock.account · 첫 갱신 토큰)을 넣는다
  { path: /^lib\/db\/seed\.mjs$/, what: "all" },
  // 계약 대조는 정한 값만 읽는다
  { path: /^scripts\/spec-check\.mjs$/, what: "sources" },
]

const RULES = [
  {
    name: "mock 모델",
    re: /\bmock_(account|token|cursor|fault|change|token_kind|change_kind)\b/,
  },
  {
    name: "mock 스키마 SQL",
    re: /\b(mock|"mock")\.("?)(account|token|cursor|fault|change)\b/,
  },
  {
    name: "lib/mock 가져오기",
    re: /(from|import\()\s*["'][^"']*\/mock\/([^"']+)["']/,
  },
]

/**
 * @param {{ path: string, text: string }[]} files 레포 기준 경로 · 내용
 * @returns {string[]} 어긴 곳
 */
export function boundaryViolations(files) {
  /** @type {string[]} */
  const out = []
  for (const f of files) {
    const allow = ALLOWED.find((a) => a.path.test(f.path))
    if (allow?.what === "all") continue
    f.text.split("\n").forEach((line, i) => {
      for (const r of RULES) {
        const m = r.re.exec(line)
        if (!m) continue
        // 계약 대조는 lib/mock/sources.mjs 가져오기만
        if (
          allow?.what === "sources" &&
          r.name === "lib/mock 가져오기" &&
          m[2] === "sources.mjs"
        )
          continue
        out.push(`${f.path}:${i + 1} ${r.name}`)
      }
    })
  }
  return out
}

/** @param {string} dir */
function walk(dir) {
  /** @type {string[]} */
  const out = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...walk(p))
    else if (EXT.test(e.name)) out.push(p)
  }
  return out
}

describe("M15 모의 서버 경계", () => {
  it("레포에서 허용 밖에 모의 서버 표 · 코드를 쓰는 곳이 없다", () => {
    const files = DIRS.flatMap((d) => walk(join(ROOT, d))).map((p) => ({
      path: relative(ROOT, p).split("\\").join("/"),
      text: readFileSync(p, "utf8"),
    }))
    expect(files.length).toBeGreaterThan(10)
    expect(boundaryViolations(files)).toEqual([])
  })

  it("수집기 자리에서 mock 모델 · SQL · lib/mock을 쓰면 걸림", () => {
    const bad = [
      {
        path: "lib/collect/run.mjs",
        text: [
          'import { fire } from "../mock/store.mjs"',
          "await db.mock_fault.findMany()",
          "await db.$queryRaw`SELECT * FROM mock.change`",
          'const r = await import("../mock/data.mjs")',
        ].join("\n"),
      },
      {
        path: "scripts/spec-check.mjs",
        text: 'import { checkAccess } from "../lib/mock/store.mjs"',
      },
    ]
    expect(boundaryViolations(bad)).toEqual([
      "lib/collect/run.mjs:1 lib/mock 가져오기",
      "lib/collect/run.mjs:2 mock 모델",
      "lib/collect/run.mjs:3 mock 스키마 SQL",
      "lib/collect/run.mjs:4 lib/mock 가져오기",
      "scripts/spec-check.mjs:1 lib/mock 가져오기",
    ])
  })

  it("허용된 곳 · 계약 대조의 sources.mjs는 통과", () => {
    expect(
      boundaryViolations([
        { path: "lib/mock/store.mjs", text: "db.mock_token" },
        { path: "lib/db/seed.mjs", text: 'import "../mock/sources.mjs"' },
        {
          path: "scripts/spec-check.mjs",
          text: 'import { MOCK_SOURCES } from "../lib/mock/sources.mjs"',
        },
      ]),
    ).toEqual([])
  })
})
