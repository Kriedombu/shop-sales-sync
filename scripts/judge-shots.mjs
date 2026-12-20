// 판정 아티팩트 그림 — 묶음마다 실제 화면(상태 견본 /layout-preview/…)과 시안 B(팔레트 2 — /design/palette/p2…)를 찍는다.
// 먼저 `pnpm build`. 사용: `pnpm d020:shots`(묶음 d020) · `pnpm judge:shots`(묶음 j8) → .shots/<묶음>/<id>-<밝게|어둡게>-<폭>.png
//   · .shots/<묶음>/results.json(쪽 가로 스크롤 · 쪽 높이 · d020은 「확인 필요」 표의 칸 수 · 표 안 가로 밀림). 그림은 커밋하지 않음
// d020(먼저 순서 8-K): 실제 SC-3 전체(runs?state=full)와 시안 B collect를 360 · 768 · 1280 × 밝게 · 어둡게 — D-020이 묻는 것:
//   ① 쪽 전체가 B만큼 찼는가 ② 「확인」 칸까지 일곱 칸 표가 768에서 견딜 만한가 ③ 표를 B처럼 세 칸으로 바꿀 것인가
// j8(먼저 순서 8 끝): 협업 요청 J-3 · J-4 · J-23 · J-24 · J-28 · J-29 · J-31 — 근거가 견본 주소뿐이던 화면 판정(밝게)
import { spawn } from "node:child_process"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import puppeteer from "puppeteer"
import { fullShot } from "./lib/full-shot.mjs"
import { assertPortFree } from "./lib/port-free.mjs"

const ROOT = join(import.meta.dirname, "..")
const PORT = 3193
const BASE = `http://127.0.0.1:${PORT}`
const DARK = /** @type {const} */ ([
  ["light", "밝게"],
  ["dark", "어둡게"],
])
const LIGHT = /** @type {const} */ ([["light", "밝게"]])
/** @typedef {{ id: string, url: (scheme: string) => string, widths: number[], schemes: readonly (readonly [string, string])[], full?: boolean }} Side */
/** @type {Record<string, Side[]>} */
const SETS = {
  d020: [
    {
      id: "real",
      url: () => "/layout-preview/collect/runs?state=full",
      widths: [360, 768, 1280],
      schemes: DARK,
      full: true,
    },
    {
      id: "sian",
      url: (scheme) =>
        `/design/palette/${scheme === "dark" ? "p2-dark" : "p2"}/collect`,
      widths: [360, 768, 1280],
      schemes: DARK,
      full: true,
    },
  ],
  j8: [
    // J-3 SC-2 머리 동작 — 창 위쪽만
    {
      id: "j3-sales",
      url: () => "/layout-preview/sales",
      widths: [360, 768, 1280],
      schemes: LIGHT,
    },
    // J-4 SC-7 비용 표 머리
    {
      id: "j4-costs",
      url: () => "/layout-preview/settings/costs",
      widths: [360, 1280],
      schemes: LIGHT,
    },
    // J-23 작업 상세 서랍(대표 작업 + 같은 실행의 작업)
    {
      id: "j23-drawer",
      url: () => "/layout-preview/collect/runs?job=fail",
      widths: [360, 1280],
      schemes: LIGHT,
    },
    // J-24 사고 스위치 — 실제(행렬) ↔ 시안(세로 줄)
    {
      id: "j24-real",
      url: () => "/layout-preview/collect/faults",
      widths: [360, 768, 1280],
      schemes: LIGHT,
      full: true,
    },
    {
      id: "j24-sian",
      url: () => "/design/palette/p2/faults",
      widths: [360, 1280],
      schemes: LIGHT,
      full: true,
    },
    // J-28 손 입력 — 광고비 곳 · 매출 곳 세 줄 ↔ 시안
    {
      id: "j28-ad",
      url: () => "/layout-preview/connections/manual?state=ad",
      widths: [360, 768, 1280],
      schemes: LIGHT,
      full: true,
    },
    {
      id: "j28-rows",
      url: () => "/layout-preview/connections/manual?state=rows",
      widths: [360, 768, 1280],
      schemes: LIGHT,
      full: true,
    },
    {
      id: "j28-sian",
      url: () => "/design/palette/p2/connections/file/manual",
      widths: [360, 1280],
      schemes: LIGHT,
      full: true,
    },
    // J-31 768 폭에서 표 안 가로 넘김(kui 표 — 부모 400-639) — 표가 있는 실제 화면 견본 전체 쪽
    ...[
      ["j31-sales", "/layout-preview/sales"],
      ["j31-runs", "/layout-preview/collect/runs?state=full"],
      ["j31-events", "/layout-preview/collect/events"],
      ["j31-connections", "/layout-preview/connections"],
      ["j31-history", "/layout-preview/connections/detail?tab=history"],
      ["j31-costs", "/layout-preview/settings/costs"],
      ["j31-members", "/layout-preview/settings/members"],
    ].map(([id, url]) => ({
      id,
      url: () => url,
      widths: [768],
      schemes: LIGHT,
      full: true,
    })),
    // J-29 알림 · 보고 설정 — 실제 ↔ 시안 NotifySian
    {
      id: "j29-real",
      url: () => "/layout-preview/settings/notify",
      widths: [360, 1280],
      schemes: LIGHT,
      full: true,
    },
    {
      id: "j29-sian",
      url: () => "/design/palette/p2/notifications",
      widths: [360, 1280],
      schemes: LIGHT,
      full: true,
    },
  ],
}
const SET = process.argv[2] ?? "d020"
const SIDES = SETS[SET]
if (!SIDES)
  throw new Error(`모르는 묶음 ${SET} — ${Object.keys(SETS).join(" · ")}`)
const OUT = join(ROOT, ".shots", SET)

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
      for (const [scheme, label] of side.schemes)
        for (const width of side.widths) {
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
              // 쪽 안에서 가로로 넘기는 칸(표 등) 가운데 가장 많이 밀리는 것(px)
              innerOverflow: Math.max(
                0,
                ...[...document.querySelectorAll("main *")]
                  .filter((e) =>
                    /(auto|scroll)/.test(getComputedStyle(e).overflowX),
                  )
                  .map((e) => e.scrollWidth - e.clientWidth),
              ),
            }))),
            ...(SET === "d020"
              ? { checks: await page.evaluate(checksMeasure) }
              : {}),
          }
          const file = `${side.id}-${label}-${width}.png`
          if (side.full) await fullShot(page, { path: join(OUT, file) })
          else
            await page.screenshot({
              path: join(OUT, file),
              captureBeyondViewport: false,
            })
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
      `${r.side} ${r.scheme} ${r.width}: 쪽 가로 스크롤 ${r.pageOverflow} · 칸 안 가로 밀림 ${r.innerOverflow} · 높이 ${r.height} · ${r.checks ? `확인 필요 ${JSON.stringify(r.checks)}` : ""}`,
    )
  if (bad) {
    console.error(`쪽 가로 스크롤 ${bad}건`)
    process.exitCode = 1
  }
}

await main()
