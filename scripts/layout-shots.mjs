// 화면 정리(먼저 순서 3-C) — 배치 견본(/layout-preview, LAYOUT_PREVIEW=1)을 테마 후보마다 찍어 docs/screens-layout/에 둔다
// 먼저 `pnpm build`. 사용: `pnpm layout:shots` → 그림 + docs/screens-layout/results.json(가로 스크롤 · 렌더 검사 위반 수)
import { spawn } from "node:child_process"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import puppeteer from "puppeteer"
import { createTheme, themeToCss } from "kriedombu-ui/theme"
import { checkPage } from "../test/e2e/render.mjs"

const ROOT = join(import.meta.dirname, "..")
const OUT = join(ROOT, "docs/screens-layout")
const PORT = 3190
const BASE = `http://127.0.0.1:${PORT}`

/** 화면 — 이름은 docs/spec/screens.md의 번호 */
const SCREENS = [
  { id: "sc1-login", path: "/login" },
  { id: "sc2-sales", path: "/layout-preview" },
  { id: "sc3-collect", path: "/layout-preview/collect" },
  { id: "sc4-job", path: "/layout-preview/collect/jobs/sample" },
  { id: "sc5-faults", path: "/layout-preview/faults" },
  // SC-5 비교안 B(곳마다 패널) — 기본안 A는 screens.md 그대로의 곳 × 사고 표
  { id: "sc5b-faults-panels", path: "/layout-preview/faults/panels" },
]

const SEED = "#3558d6"
const BRAND = "#f4a91e"
const BRAND_INK = "#2b1f04"
/** 테마 후보 — css가 비면 지금 테마(globals.css의 darren-web) 그대로 */
const THEMES = [
  { id: "t1-darren-web", radius: "up", css: "" },
  {
    id: "t2-darren-admin",
    radius: "base",
    css: await readFile(
      join(ROOT, "node_modules/kriedombu-ui/dist/themes/darren-admin.css"),
      "utf8",
    ),
  },
  {
    id: "t3-seed-blue",
    radius: "base",
    // themeToCss가 이미 @layer kriedombu.theme로 감싼다 — 한 번 더 감싸면 아래 겹이 되어 지금 테마에 밀린다
    css: themeToCss(createTheme({ seed: SEED }), { root: ":root" }),
  },
  // 지원처 브랜드 색(로고 · 사이트 CSS의 노랑)을 시드로 — 이름은 색 값으로만 짓는다(공개 레포 금지어)
  {
    id: "t4-seed-f4a91e",
    radius: "base",
    css: themeToCss(createTheme({ seed: BRAND }), { root: ":root" }),
  },
  // 같은 시드 + 밝은 모드 주 버튼만 잉크 색. `ink` 옵션은 어두운 모드 버튼도 #2b1f04로 만들어
  // 어두운 바탕(#141311)에 버튼이 묻힌다(테마 검사는 버튼 위 글자 대비만 봄) — 그래서 밝은 모드만 덮는다
  {
    id: "t5-seed-f4a91e-ink",
    radius: "base",
    css: themeToCss(
      createTheme({ seed: BRAND, overrides: { action: { light: BRAND_INK } } }),
      { root: ":root" },
    ),
  },
]
/** LAYOUT_THEMES=t4,t5처럼 주면 그 테마만 찍고 나머지 그림 · 결과는 그대로 둔다(이미 찍은 것을 다시 찍지 않게) */
const ONLY = (process.env.LAYOUT_THEMES ?? "")
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean)
const PICKED = ONLY.length
  ? THEMES.filter((t) => ONLY.some((o) => t.id.startsWith(o)))
  : THEMES
if (ONLY.length && PICKED.length === 0)
  throw new Error(`LAYOUT_THEMES에 맞는 테마가 없음: ${ONLY.join(", ")}`)
/** 후보마다 360 · 768 · 1280(a3-plan 3-C 3번)
 * @type {Record<string, number[]>} */
const WIDTHS = Object.fromEntries(THEMES.map((t) => [t.id, [360, 768, 1280]]))

async function startServer() {
  const proc = spawn(
    join(ROOT, "node_modules/.bin/next"),
    ["start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: ROOT,
      stdio: ["ignore", "ignore", "pipe"],
      env: { ...process.env, LAYOUT_PREVIEW: "1", APP_ORIGIN: BASE },
    },
  )
  let stderr = ""
  proc.stderr?.on("data", (d) => (stderr += String(d)))
  const end = Date.now() + 60000
  for (;;) {
    if (proc.exitCode !== null)
      throw new Error(
        `next start가 끝남(${proc.exitCode}) ${stderr.slice(0, 500)}`,
      )
    try {
      const r = await fetch(`${BASE}/layout-preview`)
      if (r.status === 200) break
      if (r.status === 404)
        throw new Error("배치 견본이 404 — 빌드가 오래됐는지 확인")
    } catch (e) {
      if (e instanceof Error && e.message.includes("404")) throw e
    }
    if (Date.now() > end) throw new Error("60초 안에 뜨지 않음")
    await new Promise((r) => setTimeout(r, 200))
  }
  return proc
}

async function main() {
  /** @type {any[]} */
  let kept = []
  if (ONLY.length) {
    const old = JSON.parse(await readFile(join(OUT, "results.json"), "utf8"))
    kept = old.filter(
      (/** @type {any} */ r) => !PICKED.some((t) => t.id === r.theme),
    )
  } else await rm(OUT, { recursive: true, force: true })
  await mkdir(OUT, { recursive: true })
  const proc = await startServer()
  const browser = await puppeteer.launch({ headless: true })
  const results = []
  try {
    for (const theme of PICKED) {
      for (const width of WIDTHS[theme.id] ?? [1280]) {
        // 768은 사이드바를 펼친 채(기본)와 접은 채(rail) 둘 다 — 태블릿에서 어느 쪽을 기본으로 할지 고르게
        for (const rail of width === 768 ? [false, true] : [false])
          for (const screen of SCREENS) {
            if (rail && screen.id === "sc1-login") continue
            const page = await browser.newPage()
            await page.setViewport({ width, height: 900 })
            // 차트 · 전환 움직임이 끝나기 전에 찍히지 않게(앱도 이 설정을 따른다)
            await page.emulateMediaFeatures([
              { name: "prefers-reduced-motion", value: "reduce" },
            ])
            const res = await page.goto(`${BASE}${screen.path}`, {
              waitUntil: "networkidle0",
            })
            if (res?.status() !== 200)
              throw new Error(`${screen.path} → ${res?.status()}`)
            await page.evaluate((radius) => {
              document.documentElement.dataset.radius = radius
            }, theme.radius)
            if (theme.css) await page.addStyleTag({ content: theme.css })
            await page.evaluate(() => document.fonts.ready)
            if (rail) {
              const toggle = await page.$(
                '[data-slot="side-nav-rail-toggle"] button',
              )
              if (!toggle)
                throw new Error(`${screen.path} 768: 사이드바 접기 단추가 없음`)
              await toggle.click()
              await page.waitForSelector(".kui-side-panel[data-rail]")
            }
            const scroll = await page.evaluate(() => ({
              scrollWidth: document.documentElement.scrollWidth,
              clientWidth: document.documentElement.clientWidth,
            }))
            // 표 안에서 가로로 밀려 숨는 칸(렌더 검사가 잡지 않음) — 넘치는 요소 수.
            // 낭독기 전용 글(kui-sr-only · 1px로 자름)은 빼려고 폭 1px 이하는 세지 않는다
            // (위반 주입: 채널 표 패널을 470px로 좁히면 표 스크롤 칸 444/760 하나가 잡힘)
            const innerOverflow = await page.evaluate(() =>
              [...document.querySelectorAll("main *")]
                .filter((el) => {
                  const ox = getComputedStyle(el).overflowX
                  return (
                    ["auto", "scroll", "hidden", "clip"].includes(ox) &&
                    el.clientWidth > 1 &&
                    el.scrollWidth > el.clientWidth + 1
                  )
                })
                .map(
                  (el) =>
                    `${el.querySelector("[aria-label]")?.getAttribute("aria-label") ?? el.className} ${el.clientWidth}/${el.scrollWidth}`,
                ),
            )
            const check = await checkPage(page, { maxPrimary: 2 })
            // 셸의 화면 높이 요소(사이드바)가 끝까지 칠해지도록 창 높이를 문서 높이로
            const height = await page.evaluate(
              () => document.documentElement.scrollHeight,
            )
            await page.setViewport({ width, height })
            const file = `${theme.id}-${screen.id}-${width}${rail ? "-rail" : ""}.webp`
            await page.screenshot({
              path: join(OUT, file),
              fullPage: true,
              type: "webp",
              quality: 80,
            })
            results.push({
              theme: theme.id,
              screen: screen.id,
              width,
              rail,
              file,
              horizontalScroll: scroll.scrollWidth > scroll.clientWidth,
              innerOverflow,
              violations: check.violations.map((v) => v.slice(0, 200)),
            })
            await page.close()
          }
      }
    }
  } finally {
    await browser.close()
    proc.kill("SIGTERM")
  }
  await writeFile(
    join(OUT, "results.json"),
    JSON.stringify([...kept, ...results], null, 2) + "\n",
  )
  for (const r of results)
    console.log(
      `${r.theme} ${r.screen} ${r.width}${r.rail ? " 접음" : ""}: 가로 스크롤 ${r.horizontalScroll ? "있음" : "없음"} · 안쪽 넘침 ${r.innerOverflow.length}${r.innerOverflow.length ? `(${r.innerOverflow.join(", ")})` : ""} · 렌더 검사 위반 ${r.violations.length}`,
    )
  console.log(`그림 ${results.length}장 → docs/screens-layout/`)
}

await main()
