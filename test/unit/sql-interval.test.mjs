// SQL 시간 간격의 매개변수는 형을 적는다 — Prisma · pg는 JS 수를 bigint · numeric으로 넘겨 `make_interval(days => $1)`이
// 「function make_interval(days => bigint) does not exist」로 실패한다(2026-12-21 에이전트 기록 목록 · 재현 R-082).
// secs는 bigint를 받아 지나가지만 같은 꼴로 적는다(lib/collect/queue.mjs · sources.mjs의 `::float8` · `::int`).
// 앱 · 스크립트의 `make_interval(<단위> => ${…})` · `=> $n`은 바로 뒤에 `::<형>`이 있어야 한다
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../..")
const DIRS = ["app", "lib", "scripts"]

/** 폴더 아래 소스 파일 */
function files(/** @type {string} */ dir) {
  /** @type {string[]} */
  const out = []
  const walk = (/** @type {string} */ d) => {
    for (const n of readdirSync(d)) {
      const f = join(d, n)
      if (statSync(f).isDirectory()) walk(f)
      else if (/\.(ts|tsx|mjs|js)$/.test(n)) out.push(f)
    }
  }
  walk(join(ROOT, dir))
  return out
}

/** 형을 적지 않은 make_interval 매개변수 */
export function untypedIntervals(/** @type {string} */ src) {
  /** @type {string[]} */
  const out = []
  const re =
    /make_interval\(\s*(\w+)\s*=>\s*(\$\{(?:[^{}]|\{[^{}]*\})*\}|\$\d+)(::\w+)?/g
  for (const m of src.matchAll(re)) if (!m[3]) out.push(m[0])
  return out
}

describe("SQL 시간 간격 매개변수의 형", () => {
  it("형이 없는 꼴을 잡는다(자기 시험)", () => {
    expect(
      untypedIntervals("x - make_interval(days => ${q.days})"),
    ).toHaveLength(1)
    expect(untypedIntervals("make_interval(secs => $2)")).toHaveLength(1)
    expect(
      untypedIntervals("make_interval(secs => ${a / 1000}::float8)"),
    ).toEqual([])
    expect(untypedIntervals("make_interval(mins => ${min}::int)")).toEqual([])
  })

  it("app · lib · scripts에 형이 없는 make_interval 매개변수 0", () => {
    const bad = DIRS.flatMap(files).flatMap((f) =>
      untypedIntervals(readFileSync(f, "utf8")).map(
        (m) => `${relative(ROOT, f)}: ${m}`,
      ),
    )
    expect(bad).toEqual([])
  })
})
