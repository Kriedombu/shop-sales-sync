// 판정 표 D15(T-45 일부): 로그인 화면 · 보호된 틀을 360 · 768 · 1280 × 밝게 · 어둡게로 열고
// 페이지 가로 스크롤 0 · axe 위반 0 · checkRender 위반 0. 사용자 메뉴의 로그아웃이 이 세션을 없애는지도 본다
import { caseBudget } from "./budget.mjs"
import { KNOWN, axeCheck } from "./axe.mjs"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { openPage } from "./open-page.mjs"
import { checkPage } from "./render.mjs"
import { loginButton, startServer } from "./server.mjs"

const WIDTHS = [360, 768, 1280]
const SCHEMES = /** @type {const} */ (["light", "dark"])
const APP_PATHS = [
  "/",
  "/collect",
  "/collect/faults",
  "/settings/costs",
  "/settings/members",
]
const TENANT_A = loginButton("demo-a")
// 사용자 메뉴 단추 — kui AdminFrame 아래 영역의 사람 단추(data-slot). 이름은 aria-label 속성이 아니라 접근성 트리의 이름으로 읽는다:
// kui v0.12.0이 「이름 = 보이는 글」(WCAG 2.5.3)로 aria-label을 숨은 글로 바꾸자 속성으로 고르던 시험이 단추를 못 찾았다
const USER_MENU = 'button[data-slot="admin-user"]'
/** 접근 가능한 이름(화면 낭독기가 읽는 이름) — Chrome 트리는 앞뒤 공백을 남기므로 accname처럼 공백을 하나로 · 앞뒤를 뗀다
 * @param {import("puppeteer").Page} page @param {import("puppeteer").ElementHandle<Element>} el */
const nameOf = async (page, el) =>
  (
    (await page.accessibility.snapshot({ root: el, interestingOnly: false }))
      ?.name ?? ""
  )
    .replace(/\s+/g, " ")
    .trim()

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
/** 알려진 결함이 실제로 난 것(id) */
const seenKnown = new Set()

beforeAll(async () => {
  srv = await startServer({ port: 3103, tenantEnv: inject("tenantEnv") })
  browser = await puppeteer.launch({ headless: true })
})
afterAll(async () => {
  await browser?.close()
  await srv?.stop()
})

/** 쿠키를 나누지 않는 새 창(로그인한 창과 손님 창이 섞이지 않게) */
async function fresh() {
  return openPage(await browser.createBrowserContext())
}

/** @param {import("puppeteer").Page} page */
async function login(page) {
  await page.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0" }),
    page.click(TENANT_A),
  ])
  expect(new URL(page.url()).pathname).toBe("/")
}

/**
 * 한 화면의 세 판정. 가로 스크롤은 문서 전체가 화면보다 넓은지(표 안 스크롤은 허용 — 3-C 측정과 같음)
 * @param {import("puppeteer").Page} page
 * @param {{ maxPrimary?: number }} [opts]
 */
async function judge(page, opts) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  )
  const found = await axeCheck(page)
  for (const id of found.knownHit) seenKnown.add(id)
  const axeViolations = found.left
  const render = (await checkPage(page, opts)).violations
  return { overflow, axe: axeViolations, render }
}

/** @param {import("puppeteer").Page} page @param {number} width @param {"light" | "dark"} scheme */
async function frame(page, width, scheme) {
  await page.setViewport({ width, height: 800 })
  await page.emulateMediaFeatures([
    { name: "prefers-color-scheme", value: scheme },
    { name: "prefers-reduced-motion", value: "reduce" },
  ])
}

describe("D15 로그인 화면 · 보호된 틀", () => {
  it(
    "360 · 768 · 1280 × 밝게 · 어둡게: 가로 스크롤 0 · axe 0 · checkRender 0",
    caseBudget(SCHEMES.length * WIDTHS.length * APP_PATHS.length),
    async () => {
      const out = /** @type {Record<string, unknown>[]} */ ([])
      const guest = await fresh()
      const signed = await fresh()
      await login(signed)
      for (const scheme of SCHEMES)
        for (const width of WIDTHS) {
          await frame(guest, width, scheme)
          await guest.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
          // 색 모드가 실제로 바뀌었는지(어둡게 판정이 밝은 화면을 재는 일을 막음)
          expect(
            await guest.$eval("html", (el) => el.getAttribute("data-theme")),
          ).toBe(scheme)
          expect(new URL(guest.url()).pathname).toBe("/login")
          out.push({
            path: "/login",
            width,
            scheme,
            ...(await judge(guest, { maxPrimary: 2 })),
          })
          await frame(signed, width, scheme)
          for (const path of APP_PATHS) {
            await signed.goto(`${srv.base}${path}`, {
              waitUntil: "networkidle0",
            })
            expect(new URL(signed.url()).pathname).toBe(path)
            out.push({ path, width, scheme, ...(await judge(signed)) })
          }
          // 360은 옆 메뉴가 서랍 — 연 상태도 잰다
          if (width === 360) {
            await signed.click('button[aria-label="메뉴 열기"]')
            await signed.waitForFunction(
              (sel) =>
                [...document.querySelectorAll(sel)].some(
                  (e) => /** @type {HTMLElement} */ (e).offsetParent !== null,
                ),
              { timeout: 5000 },
              USER_MENU,
            )
            out.push({
              path: "/collect/faults (메뉴 열림)",
              width,
              scheme,
              ...(await judge(signed)),
            })
          }
        }
      const bad = out.filter(
        (r) =>
          r.overflow !== 0 ||
          /** @type {string[]} */ (r.axe).length ||
          /** @type {unknown[]} */ (r.render).length,
      )
      expect(out).toHaveLength(
        SCHEMES.length * (WIDTHS.length * (APP_PATHS.length + 1) + 1),
      )
      expect(bad).toEqual([])
    },
  )

  it("머리말: 담당자 · 「고객사 A · 지원자 개인 데모」 — 360은 메뉴를 열면 보인다", async () => {
    const page = await fresh()
    await login(page)
    await frame(page, 1280, "light")
    const menu = await page.$(USER_MENU)
    if (!menu) throw new Error("사용자 메뉴 단추가 없음")
    const label = await nameOf(page, menu)
    expect(label).toMatch(/^사용자 메뉴/)
    expect(label).toContain("고객사 A 운영 담당자")
    expect(label).toContain("고객사 A · 지원자 개인 데모")

    await frame(page, 360, "light")
    await page.reload({ waitUntil: "networkidle0" })
    /** 화면에 보이는 사용자 메뉴 버튼의 이름들 */
    const shown = async () => {
      /** @type {string[]} */ const names = []
      for (const el of await page.$$(USER_MENU))
        if (
          await el.evaluate(
            (e) => /** @type {HTMLElement} */ (e).offsetParent !== null,
          )
        )
          names.push(await nameOf(page, el))
      return names
    }
    expect(await shown()).toEqual([])
    await page.click('button[aria-label="메뉴 열기"]')
    await page.waitForFunction(
      (sel) =>
        [...document.querySelectorAll(sel)].some(
          (e) => /** @type {HTMLElement} */ (e).offsetParent !== null,
        ),
      { timeout: 5000 },
      USER_MENU,
    )
    const names = await shown()
    expect(names).toHaveLength(1)
    expect(names[0]).toContain("고객사 A · 지원자 개인 데모")
  })

  it("사용자 메뉴의 로그아웃 → 로그인 화면 · 그 쿠키로는 다시 들어가지 못함", async () => {
    const page = await fresh()
    await frame(page, 1280, "light")
    await login(page)
    const before = (await page.cookies()).find((c) => c.name === "__Host-sid")
    expect(before?.value).toBeTruthy()

    await page.click(USER_MENU)
    const item = await page.waitForSelector(
      '::-p-aria([name="로그아웃"][role="menuitem"])',
      {
        timeout: 5000,
      },
    )
    expect(await item?.evaluate((el) => el.textContent?.trim())).toBe(
      "로그아웃",
    )
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle0" }),
      item?.click(),
    ])
    expect(new URL(page.url()).pathname).toBe("/login")

    // 브라우저 밖에서 옛 쿠키로 보호된 화면을 열면 로그인으로(세션이 DB에서 없어짐)
    const res = await fetch(`${srv.base}/collect`, {
      redirect: "manual",
      headers: { Cookie: `__Host-sid=${before?.value}` },
    })
    expect([303, 307]).toContain(res.status)
    expect(res.headers.get("location") ?? "").toMatch(
      /^\/login\?next=%2Fcollect/,
    )
  })

  it("알려진 kriedombu-ui 결함이 아직 나는지 — 고쳐졌으면 KNOWN에서 지운다", () => {
    expect([...seenKnown].sort()).toEqual(KNOWN.map((k) => k.id).sort())
  })
})
