// 견본 셸이 실제 셸과 어긋나지 않게 — 2026-12-20 판정 그림(협업 요청 J-24)에서 SC-5 견본의 메뉴가 「수집 로그」를 고르고
// 경로 글도 「수집 로그」였다(견본 셸이 메뉴 · 경로 글을 따로 베껴 두어 사고 스위치가 /collect/faults로 옮긴 것을 놓침 · 메뉴 순서 ·
// 연결 하위 쪽 경로 글도 다름). 고친 꼴: 견본 셸은 실제 셸의 navOf · crumbsOf를 쓰고 주소만 바꾼다(app/layout-preview/paths.ts)
// ① 모든 견본 쪽 주소가 실제 화면 쪽 주소로 바뀐다 ② 견본 셸이 제 메뉴 · 경로 글(링크 글자)을 두지 않는다
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { describe, expect, it } from "vitest"
import { previewHref, realPathOf } from "../../app/layout-preview/paths"

const ROOT = join(import.meta.dirname, "../..")

/** 폴더 아래 page.tsx의 경로(라우트 묶음 `(x)` 뺌) */
function pageRoutes(/** @type {string} */ dir) {
  /** @type {string[]} */
  const out = []
  const walk = (/** @type {string} */ d) => {
    for (const n of readdirSync(d)) {
      const f = join(d, n)
      if (statSync(f).isDirectory()) walk(f)
      else if (n === "page.tsx") {
        const segs = relative(dir, d)
          .split(sep)
          .filter((s) => s && !/^\(.*\)$/.test(s))
        out.push(`/${segs.join("/")}`)
      }
    }
  }
  walk(dir)
  return out
}

/** 실제 쪽 경로 하나가 주소에 맞는지(`[id]`는 아무 한 마디) */
const matches = (/** @type {string} */ route, /** @type {string} */ path) => {
  const r = route.split("/").filter(Boolean)
  const p = path.split("/").filter(Boolean)
  return (
    r.length === p.length &&
    r.every((s, i) => /^\[[^\]]+\]$/.test(s) || s === p[i])
  )
}

/** 견본 주소마다 실제 화면이 없는 것 */
export function unmapped(
  /** @type {string[]} */ previews,
  /** @type {string[]} */ reals,
  /** @type {(p: string) => string} */ toReal = realPathOf,
) {
  return previews
    .map((p) => ({ preview: p, real: toReal(`/layout-preview${p}`) }))
    .filter(({ real }) => !reals.some((r) => matches(r, real)))
}

/** 견본 셸 본문(주석 뺌)에 제 메뉴 · 경로 글이 있으면 그 까닭 */
export function shellProblems(/** @type {string} */ src) {
  const body = src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
  /** @type {string[]} */
  const out = []
  if (
    !/import\s*\{[^}]*\bnavOf\b[^}]*\}\s*from\s*"@\/app\/\(app\)\/shell"/.test(
      body,
    )
  )
    out.push("실제 셸의 navOf를 쓰지 않음")
  if (
    !/import\s*\{[^}]*\bcrumbsOf\b[^}]*\}\s*from\s*"@\/app\/\(app\)\/shell"/.test(
      body,
    )
  )
    out.push("실제 셸의 crumbsOf를 쓰지 않음")
  if (/\bhref\s*:\s*[`"']/.test(body)) out.push("링크 주소를 글자로 둠")
  if (
    /\blabel\s*:\s*"(통합 매출|수집 로그|사고 스위치|연결|비용 · 목표|멤버 · 역할)"/.test(
      body,
    )
  )
    out.push("메뉴 · 경로 글을 글자로 둠")
  return out
}

describe("견본 셸 = 실제 셸", () => {
  const previews = pageRoutes(join(ROOT, "app/layout-preview")).filter(
    (p) => !p.startsWith("/mock-inbox"), // 셸 밖(실제 화면처럼)
  )
  const reals = pageRoutes(join(ROOT, "app/(app)"))

  it("견본 쪽을 찾았다(빈 통과 막음)", () => {
    expect(previews.length).toBeGreaterThanOrEqual(20)
    expect(reals.length).toBeGreaterThanOrEqual(14)
  })
  it("모든 견본 주소가 실제 화면 주소로 바뀐다", () => {
    expect(unmapped(previews, reals)).toEqual([])
  })
  it("견본 셸은 실제 셸의 메뉴 · 경로 글을 쓴다", () => {
    expect(
      shellProblems(
        readFileSync(join(ROOT, "app/layout-preview/shell.tsx"), "utf8"),
      ),
    ).toEqual([])
  })
  it("주소 바꾸기", () => {
    expect(realPathOf("/layout-preview")).toBe("/")
    expect(realPathOf("/layout-preview/faults/panels")).toBe("/collect/faults")
    expect(realPathOf("/layout-preview/connections/manual")).toBe(
      "/connections/detail/manual",
    )
    expect(previewHref("/")).toBe("/layout-preview")
    expect(previewHref("/collect?job=x")).toBe("/layout-preview/collect?job=x")
  })
  it("옛 꼴은 빨강", () => {
    // 사고 스위치 바꾸기가 없던 꼴 → 옛 배치 견본이 실제 화면에 없음
    expect(
      unmapped(["/faults", "/collect"], ["/collect", "/collect/faults"], (p) =>
        p.slice("/layout-preview".length),
      ),
    ).toEqual([{ preview: "/faults", real: "/faults" }])
    expect(
      shellProblems(
        'const NAV = [{ href: `${BASE}/faults`, label: "사고 스위치" }]',
      ),
    ).toEqual([
      "실제 셸의 navOf를 쓰지 않음",
      "실제 셸의 crumbsOf를 쓰지 않음",
      "링크 주소를 글자로 둠",
      "메뉴 · 경로 글을 글자로 둠",
    ])
  })
})
