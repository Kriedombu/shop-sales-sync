// 디자인 게이트 ④ 시안 테마 — 시안마다 이름 테마 하나(Scope theme="sian-a" …). 앱 테마(scripts/theme.mjs)는 건드리지 않는다
// 값은 시안 대장 레퍼런스 그림에서 팩토리 colors.mjs로 뽑은 색(docs/시안-대장.md · 결정 D-016) — 지어내지 않는다
//   A = G9 시드 #168092(유채 최빈) · 바탕 #f9fafb(넓은 색 둘째 13.6%)
//   B = G6 바탕 #f9f8f4(넓은 색 63.2%) · 잉크 #232323(넓은 색 7.4% — 검정 단추 · 글)
//   C = G12 시드 #6a9c6a(유채 최빈) · 바탕 #010101(넓은 색 17.3%) · 카드 #111111(넓은 색 62.0%)
// `pnpm sian:build` 만들기 · `pnpm sian:check` 원본으로 다시 만들어 파일과 같은지(빠른 게이트)
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { createTheme, themeToCss } from "kriedombu-ui/theme"

const ROOT = join(import.meta.dirname, "..")
export const CSS_FILE = join(ROOT, "app/design/sian/themes.css")

export const SIANS = {
  a: {
    seed: "#168092",
    overrides: { background: { light: "#f9fafb" }, page: { light: "#f9fafb" } },
  },
  b: {
    seed: "#232323",
    overrides: {
      background: { light: "#f9f8f4" },
      page: { light: "#f9f8f4" },
      action: { light: "#232323" },
    },
  },
  c: {
    seed: "#6a9c6a",
    overrides: {
      background: { dark: "#010101" },
      page: { dark: "#010101" },
      surface: { dark: "#111111" },
    },
  },
}

export function render() {
  const problems = []
  let css = `/* 만든 파일 — scripts/sian-theme.mjs(pnpm sian:build). 손으로 고치지 않는다 */\n`
  for (const [id, opt] of Object.entries(SIANS)) {
    const theme = createTheme(opt)
    for (const m of /** @type {const} */ (["light", "dark"]))
      for (const p of theme.problems[m]) problems.push([id, m, ...p])
    css += themeToCss(theme, { name: `sian-${id}` }) + "\n"
  }
  return { css, problems }
}

async function main() {
  const mode = process.argv[2]
  const { css, problems } = render()
  if (problems.length) {
    console.error(`시안 테마 대비 검사 문제 ${problems.length}건`)
    for (const p of problems) console.error(`- ${p.join(" · ")}`)
    process.exit(1)
  }
  if (mode === "build") {
    await writeFile(CSS_FILE, css)
    console.log("시안 테마를 만들었습니다: app/design/sian/themes.css")
    return
  }
  if (mode === "check") {
    const have = await readFile(CSS_FILE, "utf8").catch(() => null)
    if (have !== css) {
      console.error(
        "시안 테마 파일이 원본(scripts/sian-theme.mjs)과 다릅니다 — pnpm sian:build",
      )
      process.exit(1)
    }
    console.log("시안 테마 검사 통과: 대비 문제 0 · 파일이 원본과 같음")
    return
  }
  console.error("사용: node scripts/sian-theme.mjs build | check")
  process.exit(2)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main()
