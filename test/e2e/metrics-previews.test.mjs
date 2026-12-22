// 뒤 순서 14-F SC-12 운영 지표 — T-107 상태 견본(/layout-preview/collect/metrics ?state=) 여덟 × 360 · 768 · 1280 × 밝게 · 어둡게 —
// 그 상태의 글 · 가로 스크롤 0 · axe 0 · checkRender 0(recon-previews.test.mjs와 같은 판정 · 세 폭을 함께 엶).
// 콘솔 오류 0은 견본 쪽마다 연 쪽에서 모음. 실제 화면의 동작은 metrics-screen.test.mjs
import { axeCheck } from "./axe.mjs"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { openPage } from "./open-page.mjs"
import { checkPage } from "./render.mjs"
import { startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const PORT = 3965
const WIDTHS = [360, 768, 1280]
const SCHEMES = /** @type {const} */ (["light", "dark"])
/** 콘솔 오류 · 페이지 오류 */
const errors = /** @type {string[]} */ ([])
/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser

beforeAll(async () => {
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: { LAYOUT_PREVIEW: "1" },
  })
  browser = await puppeteer.launch({ headless: true })
})

afterAll(async () => {
  await browser?.close()
  await srv?.stop()
})

/** 가로 스크롤 · axe · checkRender(screens.test.mjs와 같은 판정) */
async function judge(/** @type {import("puppeteer").Page} */ page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  )
  const left = (await axeCheck(page)).left
  const render = (await checkPage(page)).violations
  return { overflow, axe: left, render }
}

/**
 * 상태마다 세 폭을 함께 열어 그 상태의 글 · 판정 셋을 모은다
 * @param {string} path /layout-preview 뒤
 * @param {[string, string][]} states [주소 뒤 ?…, 보여야 할 글]
 */
async function sweep(path, states) {
  const ctx = await browser.createBrowserContext()
  const pages = await Promise.all(WIDTHS.map(() => openPage(ctx)))
  for (const page of pages) {
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`${page.url()} 콘솔 ${m.text()}`)
    })
    page.on("pageerror", (e) => errors.push(`${page.url()} 페이지 ${e}`))
  }
  const out = []
  /** @type {string[]} */ const missing = []
  try {
    for (const scheme of SCHEMES)
      for (const [query, expectText] of states)
        out.push(
          ...(await Promise.all(
            pages.map(async (page, i) => {
              const width = WIDTHS[i]
              await page.setViewport({ width, height: 800 })
              await page.emulateMediaFeatures([
                { name: "prefers-color-scheme", value: scheme },
                { name: "prefers-reduced-motion", value: "reduce" },
              ])
              await page.goto(
                `${srv.base}/layout-preview${path}${query ? `?${query}` : ""}`,
                { waitUntil: "networkidle0" },
              )
              const text = await page.evaluate(() => document.body.innerText)
              if (
                !text.includes(expectText) ||
                text.includes("잠시 문제가 생겼습니다")
              )
                missing.push(`${query} ${width} ${scheme}: 「${expectText}」`)
              return { query, width, scheme, ...(await judge(page)) }
            }),
          )),
        )
  } finally {
    await ctx.close()
  }
  expect(missing).toEqual([])
  expect(out).toHaveLength(SCHEMES.length * WIDTHS.length * states.length)
  expect(
    out.filter((r) => r.overflow || r.axe.length || r.render.length),
  ).toEqual([])
}

describe("SC-12 운영 지표 상태 견본 (14-F · T-107)", () => {
  it("여덟 × 3폭 × 밝게 · 어둡게", { timeout: 600000 }, async () => {
    await sweep("/collect/metrics", [
      ["", "끝나지 않은 작업 3개는 셈에 넣지 않았습니다"],
      ["state=loading", "운영 지표"],
      ["state=empty", "이 기간에 수집 실행이 없습니다"],
      ["state=error", "지표를 불러오지 못했습니다"],
      ["state=rejected", "기간은 90일까지 고를 수 있습니다"],
      ["state=many", "정산서 L"],
      ["state=long", "해외 직구 전용관 제외 · 온라인 단독 판매 계정"],
      ["state=forbidden", "곳별"],
    ])
    expect(errors).toEqual([])
  })
})
