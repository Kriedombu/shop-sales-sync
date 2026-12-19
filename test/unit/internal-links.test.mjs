// 앱 안 링크는 있는 화면으로만 — 아직 만들지 않은 화면(page가 없는 경로)을 가리키면 사용자에게는 404이고,
// Next 16 Link 미리 불러오기(세그먼트 prefetch)의 404 응답이 브라우저에서 끝나지 않아 networkidle을 기다리는 시험이 멈춘다
// (먼저 순서 7-E 다시 그리기: 「목표 대비」 칸의 /settings/costs 링크로 checks-screen e2e가 30초 시간 초과 — 서버는 6ms에 404를 닫음).
// 보는 곳: 앱 화면(app/ 아래 .ts · .tsx) — 시안 · 배치 견본(app/design · app/layout-preview)과 API · 모의 서버는 뺀다.
// 「/로 시작하는 글자 묶음」을 링크로 보고, 경로를 고르는 비교(startsWith)는 링크가 아니라 뺀다
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../..")
const APP = join(ROOT, "app")
const SKIP = ["design", "layout-preview", "api", "mock"]

/** @returns {string[]} */
function walk(/** @type {string} */ dir, skip = SKIP) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    if (statSync(p).isDirectory())
      return dir === APP && skip.includes(f) ? [] : walk(p, skip)
    return /\.tsx?$/.test(f) ? [p] : []
  })
}

/** page.tsx · route.ts 파일 → 경로 꼴(괄호 묶음은 빼고 [x]는 아무 마디) */
export function routesOf(/** @type {string[]} */ files) {
  return files
    .filter((f) => /(^|\/)(page\.tsx|route\.ts)$/.test(f))
    .map((f) =>
      f
        .replace(/(^|\/)(page\.tsx|route\.ts)$/, "")
        .split("/")
        .filter((s) => s && !/^\(.*\)$/.test(s)),
    )
}

const matches = (
  /** @type {string[]} */ route,
  /** @type {string[]} */ path,
) =>
  route.some((s) => s.startsWith("[..."))
    ? path.length >= route.length - 1 &&
      route.every(
        (s, i) => s.startsWith("[...") || s.startsWith("[") || s === path[i],
      )
    : route.length === path.length &&
      route.every(
        (s, i) => s.startsWith("[") || s === path[i] || path[i] === "[var]",
      )

/** 위반: 링크 주소인데 맞는 page · route가 없는 것 — 「파일:줄 주소」 */
export function linkViolations(
  /** @type {{ file: string, src: string }[]} */ files,
  /** @type {string[][]} */ routes,
) {
  /** @type {string[]} */
  const out = []
  for (const { file, src } of files)
    src.split("\n").forEach((line, i) => {
      for (const m of line.matchAll(
        /(startsWith\(\s*)?["'`](\/[a-z][a-z0-9/_-]*)/g,
      )) {
        if (m[1]) continue
        const path = m[2].split("/").filter(Boolean)
        // 「/collect/jobs/」 + 변수 — 다음 마디는 변수(아무 마디)로 본다
        if (m[2].endsWith("/")) path.push("[var]")
        if (!routes.some((r) => matches(r, path)))
          out.push(`${file}:${i + 1} ${m[2]}`)
      }
    })
  return out
}

/** 위반: 링크(href)가 /api/…(내려받기 · 데이터 주소)를 가리킴 — Next 링크는 화면처럼 미리 불러와(RSC prefetch) 끝나지 않는
 *  요청을 남긴다(8-G 「견본 파일 내려받기」 TextLink로 connections-screen e2e가 networkidle 30초 시간 초과). 내려받기는
 *  export-actions의 download(href)를 단추에서 부른다 */
export function apiLinkViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  /** @type {string[]} */
  const out = []
  for (const { file, src } of files)
    src.split("\n").forEach((line, i) => {
      if (/href\s*[=:]\s*\{?\s*["'`]\/api\//.test(line))
        out.push(`${file}:${i + 1}`)
    })
  return out
}

describe("앱 안 링크는 있는 화면으로", () => {
  const routes = routesOf([
    "(app)/page.tsx",
    "(app)/collect/page.tsx",
    "(app)/collect/jobs/[id]/page.tsx",
    "login/page.tsx",
  ])

  it("옛 꼴(만들지 않은 화면으로 가는 링크)은 위반 · 있는 화면 · 경로 비교는 통과", () => {
    expect(
      linkViolations(
        [
          {
            file: "old.tsx",
            src: 'const href = noCosts ? "/settings/costs" : "#sc2-notes"',
          },
          {
            file: "new.tsx",
            src: [
              '<ButtonLink href="/collect">수집 로그로</ButtonLink>',
              'router.push("/login?next=/collect")',
              "const to = `/collect/jobs/${id}`",
              'if (pathname.startsWith("/settings/")) return []',
              '{ href: "/", label: "통합 매출" }',
            ].join("\n"),
          },
        ],
        routes,
      ),
    ).toEqual(["old.tsx:1 /settings/costs"])
  })

  it("옛 꼴(/api/ 내려받기를 링크로)은 위반 · download(href) 단추는 통과", () => {
    expect(
      apiLinkViolations([
        {
          file: "old.tsx",
          src: [
            "<TextLink href={`/api/sample/${kind}?format=csv`}>견본</TextLink>",
            '{ label: "내려받기", href: "/api/export/runs" }',
          ].join("\n"),
        },
        {
          file: "new.tsx",
          src: [
            '<Button variant="text" onPress={() => download(`/api/sample/${kind}?format=csv`)}>',
            "a.href = href",
            '<TextLink href="/collect">수집 로그</TextLink>',
          ].join("\n"),
        },
      ]),
    ).toEqual(["old.tsx:1", "old.tsx:2"])
  })

  it("app의 링크는 /api/를 가리키지 않는다", () => {
    const files = walk(APP).map((f) => ({
      file: relative(ROOT, f).split(sep).join("/"),
      src: readFileSync(f, "utf8"),
    }))
    expect(apiLinkViolations(files)).toEqual([])
  })

  it("app의 링크 주소는 모두 page · route가 있다", () => {
    // 경로는 API · 모의 서버까지 모두(링크가 /api/…를 가리킬 수 있음) · 시안 · 견본 경로는 앱 링크의 목적지가 아님
    const all = walk(APP, ["design", "layout-preview"]).map((f) =>
      relative(APP, f).split(sep).join("/"),
    )
    const real = routesOf(all)
    const files = walk(APP).map((f) => ({
      file: relative(ROOT, f).split(sep).join("/"),
      src: readFileSync(f, "utf8"),
    }))
    expect(real.length).toBeGreaterThan(2)
    expect(linkViolations(files, real)).toEqual([])
  })
})
