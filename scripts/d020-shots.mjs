// D-020 다시 견주기(먼저 순서 8-K) — 실제 SC-3 전체(/layout-preview/collect/runs?state=full — 실제 부품 CollectView에 실행 목록 +
// 「확인 필요」 견본 줄)와 시안 B(팔레트 2 — /design/palette/p2{,-dark}/collect)를 360 · 768 · 1280 × 밝게 · 어둡게로 찍는다.
// 먼저 `pnpm build`. 사용: `pnpm d020:shots` → .shots/d020/{real|sian}-{밝게|어둡게}-{폭}.png(커밋하지 않음 · 판정 아티팩트에 씀)
//   · .shots/d020/results.json(쪽 가로 스크롤 · 「확인 필요」 표의 칸 수 · 표 안 가로 밀림 · 쪽 높이)
// D-020이 묻는 것: ① 쪽 전체가 B만큼 찼는가 ② 「확인」 칸까지 일곱 칸 표가 768에서 견딜 만한가 ③ 표를 B처럼 세 칸으로 바꿀 것인가
import { spawn } from "node:child_process"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import puppeteer from "puppeteer"
import { fullShot } from "./lib/full-shot.mjs"
import { assertPortFree } from "./lib/port-free.mjs"

const ROOT = join(import.meta.dirname, "..")
const OUT = join(ROOT, ".shots/d020")
const PORT = 3193
const BASE = `http://127.0.0.1:${PORT}`
const WIDTHS = [360, 768, 1280]
const SCHEMES = /** @type {const} */ ([
  ["light", "밝게"],
  ["dark", "어둡게"],
])
const SIDES = [
  {
    id: "real",
    url: () => "/layout-preview/collect/runs?state=full",
  },
  {
    id: "sian",
    url: (/** @type {string} */ scheme) =>
      `/design/palette/${scheme === "dark" ? "p2-dark" : "p2"}/collect`,
  },
]

async function startServer() {
  await assertPortFree(PORT)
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
      const r = await fetch(`${BASE}/layout-preview/collect/runs?state=full`)
      if (r.status === 200) break
      if (r.status === 404)
        throw new Error("견본이 404 — 빌드가 오래됐는지 확인")
    } catch (e) {
      if (e instanceof Error && e.message.includes("404")) throw e
    }
    if (Date.now() > end) throw new Error("60초 안에 뜨지 않음")
    await new Promise((r) => setTimeout(r, 200))
  }
  return proc
}

/** 「확인 필요」 칸 — 제목이 「확인 필요」인 구역의 첫 표(없으면 카드 목록) */
function checksMeasure() {
  const heads = [...document.querySelectorAll("h2, h3")].filter((h) =>
    h.textContent?.trim().startsWith("확인 필요"),
  )
  // 제목에서 위로 올라가며 표나 목록을 품은 첫 조상
  /** @param {Element} h */
  const up = (h) => {
    for (let e = h.parentElement; e; e = e.parentElement)
      if (e.querySelector("table, [role='list'], ul")) return e
    return null
  }
  const sec = heads.map(up).find(Boolean) ?? null
  const table = sec?.querySelector("table") ?? null
  /** @param {Element | null} el */
  const scroller = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (/(auto|scroll)/.test(cs.overflowX) && e.scrollWidth > e.clientWidth)
        return e
    }
    return null
  }
  const sc = scroller(table)
  return {
    found: Boolean(sec),
    form: table ? "표" : sec ? "카드 · 목록" : "없음",
    columns: table ? table.querySelectorAll("thead th").length : null,
    /** 표 안 가로 밀림(px) — 0이면 칸이 폭 안에 다 들어감 */
    innerOverflow: sc ? sc.scrollWidth - sc.clientWidth : 0,
  }
}

async function main() {
  await rm(OUT, { recursive: true, force: true })
  await mkdir(OUT, { recursive: true })
  const proc = await startServer()
  const browser = await puppeteer.launch({ headless: true })
  /** @type {Record<string, unknown>[]} */ const results = []
  let bad = 0
  try {
    const page = await browser.newPage()
    for (const side of SIDES)
      for (const [scheme, label] of SCHEMES)
        for (const width of WIDTHS) {
          await page.setViewport({ width, height: 900 })
          await page.emulateMediaFeatures([
            { name: "prefers-color-scheme", value: scheme },
            { name: "prefers-reduced-motion", value: "reduce" },
          ])
          const url = side.url(scheme)
          const res = await page.goto(`${BASE}${url}`, {
            waitUntil: "networkidle0",
          })
          if (res?.status() !== 200)
            throw new Error(`${url} → ${res?.status()}`)
          await page.evaluate(() => document.fonts.ready)
          const m = {
            ...(await page.evaluate(() => ({
              pageOverflow:
                document.documentElement.scrollWidth -
                document.documentElement.clientWidth,
              height: document.documentElement.scrollHeight,
            }))),
            checks: await page.evaluate(checksMeasure),
          }
          const file = `${side.id}-${label}-${width}.png`
          await fullShot(page, { path: join(OUT, file) })
          if (m.pageOverflow > 0) bad++
          results.push({ side: side.id, scheme: label, width, url, file, ...m })
        }
  } finally {
    await browser.close()
    proc.kill()
  }
  await writeFile(join(OUT, "results.json"), JSON.stringify(results, null, 2))
  for (const r of results)
    console.log(
      `${r.side} ${r.scheme} ${r.width}: 쪽 가로 스크롤 ${r.pageOverflow} · 높이 ${r.height} · 확인 필요 ${JSON.stringify(r.checks)}`,
    )
  if (bad) {
    console.error(`쪽 가로 스크롤 ${bad}건`)
    process.exitCode = 1
  }
}

await main()
