// 서버 값(직렬화한 데이터)을 key로 걸어 구역을 통째로 다시 붙이는 꼴을 막는다.
// 7-H에서 비용 · 목표 탭이 key={JSON.stringify(…)}로 묶여, 저장 · 넣기 뒤 새로 고침이 도착하면
// 저장 안내 · 진행 중인 넣기의 오류 안내 · 검색어가 사라지던 결함의 재발 막기
// (react.dev 「You Might Not Need an Effect」 — key는 모든 상태를 지운다. 일부만 맞출 때는 앞 값과 견줘 렌더 중에 맞춘다)
// - 견본 화면(app/layout-preview)은 뺀다
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../..")

/** @param {string} dir @returns {string[]} */
function tsx(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    if (statSync(p).isDirectory())
      return n === "layout-preview" || n === "node_modules" ? [] : tsx(p)
    return p.endsWith(".tsx") ? [p] : []
  })
}

/** 서버 값을 직렬화해 key로 거는 곳 @param {string} src */
export function dataKeys(src) {
  return [...src.matchAll(/\bkey=\{\s*JSON\.stringify\(/g)].map(
    (m) => src.slice(0, m.index).split("\n").length,
  )
}

describe("서버 값으로 구역을 다시 붙이는 key", () => {
  it("검사가 그 꼴을 찾는다(위반 견본)", () => {
    expect(dataKeys("<A\n  key={JSON.stringify(rows)}\n/>")).toEqual([2])
    expect(dataKeys("<A key={row.id} />")).toEqual([])
  })

  it("app 화면에 없다", () => {
    const hits = tsx(join(ROOT, "app")).flatMap((f) =>
      dataKeys(readFileSync(f, "utf8")).map(
        (line) => `${relative(ROOT, f)}:${line}`,
      ),
    )
    expect(hits).toEqual([])
  })
})
