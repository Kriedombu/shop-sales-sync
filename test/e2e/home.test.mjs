// 첫 화면을 실제 Chrome(Puppeteer)으로 열고 kriedombu-ui 렌더 검사(checkRender)를 건다
// 빌드된 앱(next build 뒤)을 이 시험 안에서 띄우고 끝나면 내린다
import { spawn } from "node:child_process"
import { join } from "node:path"
import puppeteer from "puppeteer"
import { checkPage } from "./render.mjs"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../..")
const PORT = 3101
const BASE = `http://127.0.0.1:${PORT}`
/** @type {import("node:child_process").ChildProcess} */ let server
/** @type {import("puppeteer").Browser} */ let browser

// 서버가 응답할 때까지 상태를 조회한다(고정 시간 기다림 없음)
async function waitReady() {
  const end = Date.now() + 60000
  while (Date.now() < end) {
    if (server.exitCode !== null)
      throw new Error(`next start가 끝남(${server.exitCode})`)
    try {
      const r = await fetch(BASE)
      if (r.status === 200) return
    } catch {
      // 아직 안 뜸
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error("60초 안에 뜨지 않음")
}

beforeAll(async () => {
  server = spawn(
    join(ROOT, "node_modules/.bin/next"),
    ["start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: ROOT,
      stdio: "ignore",
    },
  )
  await waitReady()
  browser = await puppeteer.launch({ headless: true })
})
afterAll(async () => {
  await browser?.close()
  server?.kill("SIGTERM")
})

describe("첫 화면", () => {
  it("제목이 보이고 렌더 검사 위반이 없다", async () => {
    const page = await browser.newPage()
    const res = await page.goto(BASE, { waitUntil: "networkidle0" })
    expect(res?.status()).toBe(200)
    const h1 = await page.$eval("h1", (el) => el.textContent)
    expect(h1).toContain("매출 · 광고비 통합")
    const { violations } = await checkPage(page, { maxPrimary: 2 })
    expect(violations).toEqual([])
  })
})
