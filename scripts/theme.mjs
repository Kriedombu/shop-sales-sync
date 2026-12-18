// 앱 테마(먼저 순서 3-C에서 고른 ⑤ + 디자인 게이트 ⑤ 팔레트 2 — D-018) — 시드 하나와 덮는 값이 원본. app/theme.css · app/theme.gen.ts는 여기서 만든다
// `pnpm theme:build` 만들기 · `pnpm theme:check` 원본으로 다시 만들어 파일과 같은지(빠른 게이트) — 손으로 고친 값이 남지 않게
// 시드는 지원처 브랜드 노랑(로고 · 사이트 CSS). 이름은 색 값으로만 쓴다(공개 레포 금지어)
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { createTheme, themeToCss } from "kriedombu-ui/theme"

const ROOT = join(import.meta.dirname, "..")
export const CSS_FILE = join(ROOT, "app/theme.css")
export const TS_FILE = join(ROOT, "app/theme.gen.ts")

export const SEED = "#f4a91e"
/** 밝은 모드 주 버튼만 잉크 색. `ink` 옵션은 어두운 모드 버튼도 이 색으로 만들어 어두운 바탕에 묻힌다(3-C 측정) */
export const ACTION_LIGHT = "#2b1f04"
export const RADIUS = "base"
/** 밝은 모드 바탕(머리 띠 · 사이드바 — kui `--background`) — 디자인 게이트 ⑤ 팔레트 2(결정 D-018 · 시안 B G6 미색) */
export const BACKGROUND_LIGHT = "#f9f8f4"
/** 밝은 모드 본문(kui `--page`) — 흰색으로 머리 띠 · 사이드바와 가른다(결정 D-023 · 사용자 「메인 섹션은 화이트로」) */
export const PAGE_LIGHT = "#ffffff"

export function appTheme() {
  return createTheme({
    seed: SEED,
    overrides: {
      action: { light: ACTION_LIGHT },
      background: { light: BACKGROUND_LIGHT },
      page: { light: PAGE_LIGHT },
    },
  })
}

/** @param {ReturnType<typeof appTheme>} theme */
function problemsOf(theme) {
  return [...theme.problems.light, ...theme.problems.dark]
}

export function render() {
  const theme = appTheme()
  const problems = problemsOf(theme)
  const head = `/* 만든 파일 — scripts/theme.mjs(pnpm theme:build). 손으로 고치지 않는다. 시드 ${SEED} · 밝은 모드 주 버튼 ${ACTION_LIGHT} · 밝은 모드 바탕 ${BACKGROUND_LIGHT} · 본문 ${PAGE_LIGHT} */\n`
  const css = head + themeToCss(theme, { root: ":root" }) + "\n"
  const ts =
    `// 만든 파일 — scripts/theme.mjs(pnpm theme:build). 손으로 고치지 않는다\n` +
    `// 브라우저 상단 색(ThemeScript) · 모서리 — 테마 바탕색과 같은 값\n` +
    `export const THEME_COLORS = {\n  light: "${theme.light.background}",\n  dark: "${theme.dark.background}",\n} as const\n` +
    `export const THEME_RADIUS = "${RADIUS}"\n`
  return { css, ts, problems }
}

async function main() {
  const mode = process.argv[2]
  const { css, ts, problems } = render()
  if (problems.length) {
    console.error(`테마 대비 검사 문제 ${problems.length}건`)
    for (const [role, msg] of problems) console.error(`- ${role}: ${msg}`)
    process.exit(1)
  }
  if (mode === "build") {
    await writeFile(CSS_FILE, css)
    await writeFile(TS_FILE, ts)
    console.log("테마를 만들었습니다: app/theme.css · app/theme.gen.ts")
    return
  }
  if (mode === "check") {
    const stale = []
    for (const [file, want] of [
      [CSS_FILE, css],
      [TS_FILE, ts],
    ]) {
      const have = await readFile(file, "utf8").catch(() => null)
      if (have !== want) stale.push(file.slice(ROOT.length + 1))
    }
    if (stale.length) {
      console.error(
        `테마 파일이 원본(scripts/theme.mjs)과 다릅니다: ${stale.join(" · ")} — pnpm theme:build`,
      )
      process.exit(1)
    }
    console.log("테마 검사 통과: 대비 문제 0 · 파일이 원본과 같음")
    return
  }
  console.error("사용: node scripts/theme.mjs build | check")
  process.exit(2)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main()
