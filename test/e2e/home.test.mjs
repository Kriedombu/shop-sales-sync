// 로그인 화면 → 데모 계정 버튼 → 첫 화면을 실제 Chrome(Puppeteer)으로 누르고 kriedombu-ui 렌더 검사(checkRender)를 건다
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { openPage } from "./open-page.mjs"
import { checkPage } from "./render.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser

beforeAll(async () => {
  srv = await startServer({ port: 3101, tenantEnv: inject("tenantEnv") })
  browser = await puppeteer.launch({ headless: true })
})
afterAll(async () => {
  await browser?.close()
  await srv?.stop()
})

describe("로그인 → 첫 화면", () => {
  it("로그인 없이 첫 화면을 열면 로그인으로 · 버튼을 누르면 첫 화면 · 렌더 검사 위반 없음", async () => {
    const page = await openPage(browser)
    const res = await page.goto(srv.base, { waitUntil: "networkidle0" })
    expect(res?.status()).toBe(200)
    expect(new URL(page.url()).pathname).toBe("/login")
    expect(await page.$eval("h1", (el) => el.textContent)).toContain("로그인")
    expect((await checkPage(page, { maxPrimary: 2 })).violations).toEqual([])

    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle0" }),
      page.click(loginButton("demo-a")),
    ])
    expect(new URL(page.url()).pathname).toBe("/")
    expect(await page.$eval("h1", (el) => el.textContent)).toContain(
      "통합 매출",
    )
    expect(await page.content()).toContain("고객사 A")
    expect((await checkPage(page, { maxPrimary: 2 })).violations).toEqual([])
  })
})

describe("배치 견본(3-C)", () => {
  it("LAYOUT_PREVIEW 없이 띄운 앱에서는 견본 주소가 모두 404", async () => {
    for (const path of [
      "/layout-preview",
      "/layout-preview/collect",
      "/layout-preview/collect/jobs/sample",
      "/layout-preview/faults",
      "/layout-preview/faults/panels",
      "/layout-preview/collect/checks",
      "/layout-preview/settings/costs",
      "/layout-preview/settings/members",
    ]) {
      const res = await fetch(`${srv.base}${path}`, { redirect: "manual" })
      expect([path, res.status]).toEqual([path, 404])
    }
  })
})
