// 먼저 순서 8(8-G) SC-6 연결 — 상태 견본(/layout-preview/connections · detail · new · reconnect · upload · manual ?state=)
// - 화면 · 상태 · 탭마다 × 360 · 768 · 1280 × 밝게 · 어둡게 — 그 상태의 글 · 가로 스크롤 0 · axe 0 · checkRender 0
// - 세 폭은 한 번에 세 쪽으로 함께 연다(쪽마다 다른 폭 — 같은 서버 · DB를 쓰지 않는 견본이라 서로 닿지 않음)
// 실제 화면의 동작(지금 수집 · 멈추기 · 파일 · 다시 연결 · 조회자)은 connections-screen.test.mjs
import { COPY } from "../../app/copy"
import { axeCheck } from "./axe.mjs"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { openPage } from "./open-page.mjs"
import { checkPage } from "./render.mjs"
import { startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const PORT = 3950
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

describe("SC-6 연결 상태 견본 (8-G)", () => {
  it("목록 여덟", { timeout: 300000 }, async () => {
    await sweep("/connections", [
      ["", "자동 멈춤"],
      ["state=empty", "아직 연결이 없습니다"],
      ["state=none", "조건에 맞는 연결이 없습니다"],
      ["state=loading", "연결"],
      ["state=error", "연결 목록을 불러오지 못했습니다"],
      ["state=many", "모의몰 P · 브랜드 B1"],
      ["state=long", "겨울 한정 팝업 스토어"],
      ["state=forbidden", VIEWER],
    ])
  })

  it("상세 스물셋(머리 · 알림 · 탭 셋)", { timeout: 600000 }, async () => {
    await sweep("/connections/detail", [
      ["", "끝내 실패하면 여기에 해결 안내가 나옵니다"],
      ["state=failed", "해결 안내 — "],
      ["state=auto", "연속 3번 끝내 실패해 자동으로 멈췄습니다"],
      ["state=paused", "멈춘 연결입니다 — 2026-12-18 09:02부터"],
      ["state=file", "파일 올리기"],
      ["state=file-empty", "아직 넣은 줄이 없습니다"],
      ["state=long", "겨울 한정 팝업 스토어"],
      ["state=success", "수집을 시작했습니다"],
      ["state=added", "파일로 넣는 곳을 만들었습니다"],
      ["state=reconnected", "다시 연결했습니다"],
      ["state=notfound", "연결을 찾을 수 없습니다"],
      ["state=error", "연결을 불러오지 못했습니다"],
      ["state=loading", "연결 상세"],
      ["state=forbidden", VIEWER],
      ["state=period", COPY.screens.connections.detail.overview.periodReset],
      ["state=chart-error", "최근 실행을 불러오지 못했습니다"],
      ["tab=history", "걸린 시간"],
      ["state=history-empty", "아직 끝난 실행이 없습니다"],
      ["state=history-many", "걸린 시간"],
      ["state=history-error", "기록을 불러오지 못했습니다"],
      ["tab=settings", "위험 구역"],
      ["tab=settings&state=file", "파일로 넣는 곳은 자격 증명"],
      ["tab=settings&state=forbidden", VIEWER],
    ])
  })

  it("연결 추가 열 · 다시 연결 열하나", { timeout: 600000 }, async () => {
    await sweep("/connections/new", [
      ["", "매출 CSV · 엑셀 · 손 입력"],
      ["state=api", "같은 곳을 두 번 연결하지 않습니다"],
      ["state=file", "연결 이름"],
      ["state=exists", "이 브랜드에는 이 종류의 파일 곳이 이미 있습니다"],
      ["state=invalid", "이름을 넣으십시오"],
      ["state=unknown", "모르는 곳입니다"],
      ["state=pick-error", "곳 목록을 불러오지 못했습니다"],
      ["state=error", "곳 목록을 불러오지 못했습니다"],
      ["state=loading", "연결 추가"],
      ["state=forbidden", VIEWER],
    ])
    await sweep("/connections/reconnect", [
      ["", "비밀 다시 만들기"],
      ["state=ok", "맞습니다 — 연결할 수 있습니다"],
      ["state=auth", "인증 정보가 맞지 않습니다"],
      ["state=unreachable", "모의 서버에 닿지 못했습니다"],
      ["state=rotated", "새 비밀을 칸에 넣었습니다"],
      ["state=failed", "저장하지 못했습니다"],
      ["state=file", "파일로 넣는 곳은 다시 연결이 없습니다"],
      ["state=notfound", "연결을 찾을 수 없습니다"],
      ["state=error", "연결을 불러오지 못했습니다"],
      ["state=loading", "연결 상세"],
      ["state=forbidden", VIEWER],
    ])
  })

  it("파일 올리기 열하나 · 손 입력 열하나", { timeout: 600000 }, async () => {
    await sweep("/connections/upload", [
      ["", "아직 고른 파일이 없습니다"],
      ["state=ready", "넣을 줄 1,240 · 틀린 줄 0"],
      ["state=bad", "틀린 줄 3개"],
      ["state=sheet", "이 파일은 넣을 수 없습니다"],
      ["state=done", "1,228줄을 넣었습니다"],
      ["state=failed", "넣지 못했습니다"],
      ["state=notfile", "API로 받는 곳은 파일을 올리지 않습니다"],
      ["state=notfound", "연결을 찾을 수 없습니다"],
      ["state=error", "연결을 불러오지 못했습니다"],
      ["state=loading", "파일 올리기"],
      ["state=forbidden", VIEWER],
    ])
    await sweep("/connections/manual", [
      ["", "줄 더하기"],
      ["state=rows", "줄 더하기"],
      ["state=errors", "틀린 칸 3개"],
      ["state=done", "2줄을 넣었습니다"],
      ["state=failed", "넣지 못했습니다"],
      ["state=ad", "노출(고름)"],
      ["state=notfile", "API로 받는 곳은 파일을 올리지 않습니다"],
      ["state=notfound", "연결을 찾을 수 없습니다"],
      ["state=error", "연결을 불러오지 못했습니다"],
      ["state=loading", "손 입력"],
      ["state=forbidden", VIEWER],
    ])
  })
})
