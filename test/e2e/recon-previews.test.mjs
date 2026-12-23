// 뒤 순서 13-F SC-11 입금 대조 · SC-11.1 – SC-11.3 서랍 · SC-6.7 통장 연결 — 상태 견본(/layout-preview/recon ?state= · &drawer= ·
// /layout-preview/connections/new/bank ?state=) × 360 · 768 · 1280 × 밝게 · 어둡게 — 그 상태의 글 · 가로 스크롤 0 · axe 0 · checkRender 0
// (connections-previews.test.mjs와 같은 판정 · 세 폭을 함께 엶). 실제 화면의 동작은 recon-screen.test.mjs
import { axeCheck } from "./axe.mjs"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { openPage } from "./open-page.mjs"
import { checkPage } from "./render.mjs"
import { startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const PORT = 3962
const WIDTHS = [360, 768, 1280]
const SCHEMES = /** @type {const} */ (["light", "dark"])
const VIEWER = "관리자만 할 수 있습니다"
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

describe("SC-11 입금 대조 · SC-6.7 통장 연결 상태 견본 (13-F)", () => {
  it("목록 아홉", { timeout: 600000 }, async () => {
    await sweep("/recon", [
      ["", "정산서 O — 3일째 받지 못했습니다"],
      ["state=empty", "아직 대조할 입금이 없습니다"],
      ["state=filtered", "이 조건에 맞는 건이 없습니다"],
      ["state=loading", "입금 대조"],
      ["state=error", "대조 건을 불러오지 못했습니다"],
      ["state=many", "불일치 64"],
      ["state=long", "브랜드 A1 겨울 시즌 한정 협업 라인"],
      ["state=rejected", "기간은 90일까지 고를 수 있습니다"],
      ["state=forbidden", "조회자로 보고 있습니다"],
    ])
  })

  it("한 건 서랍 아홉 · 처리 · 되돌리기 열", { timeout: 900000 }, async () => {
    await sweep("/recon", [
      ["drawer=diff", "정산서 줄 비교 — 다른 줄 3개"],
      ["drawer=missing", "이어진 입금이 없습니다"],
      ["drawer=manual", "정산서 줄 비교 — 다른 줄 12개"],
      ["drawer=resolved", "되돌리기"],
      ["drawer=notfound", "찾을 수 없습니다"],
      ["drawer=error", "대조 건을 불러오지 못했습니다"],
      ["drawer=loading", "입금 대조"],
      ["state=forbidden&drawer=manual", VIEWER],
      ["state=forbidden&drawer=resolve", VIEWER],
      ["drawer=resolve", "불일치 건 처리"],
      ["drawer=resolve-pending", "불일치 건 처리"],
      ["drawer=resolve-invalid", "까닭을 고르십시오"],
      ["drawer=resolve-failed", "처리하지 못했습니다"],
      ["drawer=resolve-long", "198 / 200"],
      ["drawer=resolved-done", "처리했습니다"],
      ["drawer=undo", "처리를 되돌리시겠습니까?"],
      ["drawer=undo-pending", "처리를 되돌리시겠습니까?"],
      ["drawer=undo-error", "되돌리지 못했습니다"],
      ["drawer=undo-conflict", "처리한 건이 아닙니다 — 그사이 되돌렸습니다"],
      ["drawer=undo-done", "되돌렸습니다 — 다시 「불일치」에 있습니다"],
    ])
  })

  it("이어 붙이기 열", { timeout: 900000 }, async () => {
    await sweep("/recon", [
      ["drawer=link", "금액이 맞습니다"],
      ["drawer=link-one", "+ 차이 처리"],
      ["drawer=link-pending", "고른 합계(2건)"],
      ["drawer=link-failed", "이어 붙이지 못했습니다"],
      ["drawer=link-empty", "짝 없는 후보가 없습니다"],
      ["drawer=link-many", "정산서는 10건까지 고를 수 있습니다"],
      ["drawer=link-missing", "맞출 정산서"],
      ["drawer=link-done", "이어 붙였습니다 — 다시 셈했습니다"],
      ["state=forbidden&drawer=link", VIEWER],
    ])
  })

  it("통장 연결 열아홉", { timeout: 900000 }, async () => {
    await sweep("/connections/new/bank", [
      ["", "모의 계정 · 시드 값으로 채움"],
      ["state=none", "찾는 은행이 없습니까?"],
      ["state=unavailable", "데모에서는 모의은행 K만 연결할 수 있습니다"],
      ["state=noaccount", "모의은행 K 계정이 없습니다"],
      ["state=error", "불러오지 못했습니다"],
      ["state=lost", "인증이 풀렸습니다 — 은행을 다시 고르십시오"],
      ["state=loading", "연결 추가"],
      ["state=forbidden", VIEWER],
      ["state=auth", "시드 값을 받는 중"],
      ["state=auth-filled", "빠른조회 비밀번호"],
      ["state=auth-pending", "빠른조회 비밀번호"],
      ["state=auth-rejected", "인증하지 못했습니다"],
      ["state=auth-unreachable", "은행에 닿지 못했습니다"],
      ["state=accounts", "정산 받는 통장"],
      ["state=accounts-invalid", "계좌를 하나 이상 고르십시오"],
      ["state=accounts-none", "이 인증으로 볼 수 있는 계좌가 없습니다"],
      ["state=accounts-many", "브랜드 A2 수납 통장 6"],
      ["state=accounts-pending", "정산 받는 통장"],
      ["state=accounts-failed", "연결하지 못했습니다"],
    ])
  })
})
