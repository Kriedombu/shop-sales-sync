// 디자인 게이트 ② 와이어프레임 — /design/wire/*(LAYOUT_PREVIEW=1)를 360 · 1280으로 찍고, 지금 배치(/layout-preview/*)도 같은 폭으로 나란히 찍는다
// 먼저 `pnpm build`. 사용: `pnpm wire:shots` → docs/wire/*.png + docs/wire/results.json(가로 스크롤 · 렌더 검사 위반 수 · 마지막 줄이 덜 찬 칸 묶음)
import { spawn } from "node:child_process"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import puppeteer from "puppeteer"
import { checkPage } from "../test/e2e/render.mjs"
import { fullShot } from "./lib/full-shot.mjs"
import { assertPortFree } from "./lib/port-free.mjs"

const ROOT = join(import.meta.dirname, "..")
const OUT = join(ROOT, "docs/wire")
const PORT = 3191
const BASE = `http://127.0.0.1:${PORT}`
const WIDTHS = [360, 1280]

/** 와이어프레임 · 지금 배치 짝(지금 배치가 없는 화면은 now 없음) */
const SCREENS = [
  { id: "sc2-sales", wire: "/design/wire", now: "/layout-preview" },
  {
    id: "sc3-collect",
    wire: "/design/wire/collect",
    now: "/layout-preview/collect",
  },
  {
    id: "sc4-job",
    wire: "/design/wire/collect/job",
    now: "/layout-preview/collect/jobs/sample",
  },
  { id: "sc6-connections", wire: "/design/wire/connections" },
  { id: "sc6-connection", wire: "/design/wire/connections/detail" },
  { id: "sc7-costs", wire: "/design/wire/costs" },
  { id: "sc7-targets", wire: "/design/wire/costs/targets" },
  { id: "sc9-members", wire: "/design/wire/members" },
  // W8 — 남은 부분 한 묶음(먼저 순서 8 · docs/와이어프레임.md 「W8」)
  { id: "sc1-invite", wire: "/design/wire/invite" },
  { id: "sc2-ask", wire: "/design/wire/ask" },
  { id: "sc2-tiles", wire: "/design/wire/tiles" },
  { id: "sc3-recollect", wire: "/design/wire/collect/recollect" },
  { id: "sc3-resync", wire: "/design/wire/collect/resync" },
  { id: "sc3-cancel", wire: "/design/wire/collect/cancel" },
  { id: "sc3-download", wire: "/design/wire/collect/download" },
  { id: "sc4-events", wire: "/design/wire/collect/job/events" },
  { id: "sc5-faults", wire: "/design/wire/faults" },
  { id: "sc6-add", wire: "/design/wire/connections/new" },
  {
    id: "sc6-add-credentials",
    wire: "/design/wire/connections/new/credentials",
  },
  { id: "sc6-history", wire: "/design/wire/connections/detail/history" },
  { id: "sc6-settings", wire: "/design/wire/connections/detail/settings" },
  { id: "sc6-upload", wire: "/design/wire/connections/file/upload" },
  { id: "sc6-manual", wire: "/design/wire/connections/file/manual" },
  { id: "sc8-settings", wire: "/design/wire/notifications" },
  { id: "sc8-inbox", wire: "/design/wire/alerts" },
  { id: "sc8-mock-inbox", wire: "/design/wire/mock-inbox" },
  // W12 — 승인형 에이전트(뒤 순서 12 · docs/와이어프레임.md 「W12」)
  { id: "sc2-proposal", wire: "/design/wire/ask/proposal" },
  { id: "sc2-approve", wire: "/design/wire/ask/approve" },
  { id: "sc10-agent", wire: "/design/wire/agent" },
  { id: "sc10-run", wire: "/design/wire/agent/run" },
  // W13 · W14 — 입금 대조 · 운영 지표(뒤 순서 13 · 14 · docs/와이어프레임.md 「W13 · W14」)
  { id: "sc11-recon", wire: "/design/wire/recon" },
  { id: "sc11-case", wire: "/design/wire/recon/case" },
  { id: "sc11-resolve", wire: "/design/wire/recon/resolve" },
  { id: "sc11-undo", wire: "/design/wire/recon/undo" },
  { id: "sc11-link", wire: "/design/wire/recon/link" },
  { id: "sc6-bank-pick", wire: "/design/wire/connections/new/bank" },
  { id: "sc6-bank-auth", wire: "/design/wire/connections/new/bank/auth" },
  {
    id: "sc6-bank-accounts",
    wire: "/design/wire/connections/new/bank/accounts",
  },
  { id: "sc6-bank", wire: "/design/wire/connections/bank" },
  { id: "sc12-metrics", wire: "/design/wire/metrics" },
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
      const r = await fetch(`${BASE}/design/wire`)
      if (r.status === 200) break
      if (r.status === 404)
        throw new Error("와이어프레임이 404 — 빌드가 오래됐는지 확인")
    } catch (e) {
      if (e instanceof Error && e.message.includes("404")) throw e
    }
    if (Date.now() > end) throw new Error("60초 안에 뜨지 않음")
    await new Promise((r) => setTimeout(r, 200))
  }
  return proc
}

async function main() {
  await rm(OUT, { recursive: true, force: true })
  await mkdir(OUT, { recursive: true })
  const proc = await startServer()
  const browser = await puppeteer.launch({ headless: true })
  const results = []
  try {
    for (const screen of SCREENS)
      for (const kind of /** @type {const} */ (["wire", "now"])) {
        const path = screen[kind]
        if (!path) continue
        for (const width of WIDTHS) {
          const page = await browser.newPage()
          await page.setViewport({ width, height: 900 })
          await page.emulateMediaFeatures([
            { name: "prefers-reduced-motion", value: "reduce" },
          ])
          const res = await page.goto(`${BASE}${path}`, {
            waitUntil: "networkidle0",
          })
          if (res?.status() !== 200)
            throw new Error(`${path} → ${res?.status()}`)
          await page.evaluate(() => document.fonts.ready)
          const scroll = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
            height: document.documentElement.scrollHeight,
          }))
          const check = await checkPage(page, { maxPrimary: 2 })
          // 격자 마지막 줄이 덜 찬 칸 묶음(예: 4칸이 한 줄 3칸 격자에 놓여 3 + 1) — 칸 수가 열 수로 나누어떨어지지 않음
          const orphans = await page.evaluate(() =>
            [...document.querySelectorAll("ul")]
              .filter((ul) => getComputedStyle(ul).display === "grid")
              .map((ul) => {
                const cols = getComputedStyle(ul)
                  .gridTemplateColumns.split(" ")
                  .filter(Boolean).length
                const n = ul.children.length
                return { label: ul.getAttribute("aria-label") ?? "", cols, n }
              })
              .filter((g) => g.cols > 1 && g.n > 1 && g.n % g.cols !== 0)
              .map((g) => `${g.label.slice(0, 40)} ${g.n}칸 / ${g.cols}열`),
          )
          // 서랍(SC-4)은 화면에 겹치므로 첫 화면만 · 나머지는 페이지 전체
          const full = screen.id !== "sc4-job"
          const file = `${kind}-${screen.id}-${width}.png`
          await (full
            ? fullShot(page, { path: join(OUT, file) })
            : page.screenshot({
                path: join(OUT, file),
                captureBeyondViewport: false,
              }))
          results.push({
            screen: screen.id,
            kind,
            width,
            file,
            horizontalScroll: scroll.scrollWidth > scroll.clientWidth,
            orphans,
            violations: check.violations.length,
            // 위반은 글 한 줄씩(kriedombu-ui/testing checkRender — violations: string[])
            rules: [...new Set(check.violations)],
          })
          console.log(
            `${file} 가로 스크롤 ${scroll.scrollWidth > scroll.clientWidth ? "있음" : "0"} · 검사 ${check.violations.length} · 덜 찬 줄 ${orphans.length ? orphans.join(", ") : 0}`,
          )
          await page.close()
        }
      }
  } finally {
    await browser.close()
    proc.kill()
  }
  await writeFile(
    join(OUT, "results.json"),
    JSON.stringify(results, null, 2) + "\n",
  )
  const bad = results.filter(
    (r) => r.horizontalScroll || r.violations || r.orphans.length,
  )
  if (bad.length) {
    console.error(`문제 ${bad.length}건 — results.json`)
    process.exitCode = 1
  }
}

await main()
