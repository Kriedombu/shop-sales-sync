// 디자인 게이트 ⑤ 팔레트 후보 — 고른 시안 B(D-017)의 구조 · 밀도 · 미색 바탕은 그대로 두고 강조색만 바꾼 3벌(Scope theme="pal-p1" …).
// 값은 앞에서 정한 색만 쓴다 — 지어내지 않는다
//   p1 잉크      = 시안 B 그대로(G6 미색 #f9f8f4 · 잉크 #232323 — docs/시안-대장.md · D-016)
//   p2 브랜드 노랑 = 앱 테마 D-005(씨앗 #f4a91e · 밝은 모드 주 버튼 #2b1f04) + G6 미색 바탕
//   p3 청록      = 시안 A G9 씨앗 #168092(D-016) + G6 미색 바탕
// 미색은 밝은 모드 바탕에만 — 어두운 모드는 씨앗에서 만든 값(시안 B에도 어두운 값 덮기는 없었다)
// `pnpm palette:build` 만들기 · `pnpm palette:check` 원본으로 다시 만들어 파일과 같은지 + 대비 문제 0(빠른 게이트)
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { createTheme, themeToCss } from "kriedombu-ui/theme"

const ROOT = join(import.meta.dirname, "..")
export const CSS_FILE = join(ROOT, "app/design/palette/themes.css")

const CREAM = "#f9f8f4"

export const PALETTES = {
  p1: {
    seed: "#232323",
    overrides: {
      background: { light: CREAM },
      page: { light: CREAM },
      action: { light: "#232323" },
    },
  },
  p2: {
    seed: "#f4a91e",
    overrides: {
      background: { light: CREAM },
      // 고른 팔레트(D-018)는 앱 테마를 따라 본문만 흰색(D-023) — p1 · p3은 판정 때 그대로
      page: { light: "#ffffff" },
      action: { light: "#2b1f04" },
    },
  },
  p3: {
    seed: "#168092",
    overrides: { background: { light: CREAM }, page: { light: CREAM } },
  },
}

export function themes() {
  return Object.fromEntries(
    Object.entries(PALETTES).map(([id, opt]) => [id, createTheme(opt)]),
  )
}

export function render() {
  const problems = []
  let css = `/* 만든 파일 — scripts/palette-theme.mjs(pnpm palette:build). 손으로 고치지 않는다 */\n`
  for (const [id, theme] of Object.entries(themes())) {
    for (const m of /** @type {const} */ (["light", "dark"]))
      for (const p of theme.problems[m]) problems.push([id, m, ...p])
    css += themeToCss(theme, { name: `pal-${id}` }) + "\n"
  }
  return { css, problems }
}

async function main() {
  const mode = process.argv[2]
  const { css, problems } = render()
  if (problems.length) {
    console.error(`팔레트 대비 검사 문제 ${problems.length}건`)
    for (const p of problems) console.error(`- ${p.join(" · ")}`)
    process.exit(1)
  }
  if (mode === "build") {
    await writeFile(CSS_FILE, css)
    console.log("팔레트 테마를 만들었습니다: app/design/palette/themes.css")
    return
  }
  if (mode === "check") {
    const have = await readFile(CSS_FILE, "utf8").catch(() => null)
    if (have !== css) {
      console.error(
        "팔레트 테마 파일이 원본(scripts/palette-theme.mjs)과 다릅니다 — pnpm palette:build",
      )
      process.exit(1)
    }
    console.log("팔레트 테마 검사 통과: 대비 문제 0 · 파일이 원본과 같음")
    return
  }
  console.error("사용: node scripts/palette-theme.mjs build | check")
  process.exit(2)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main()
