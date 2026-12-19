// 먼저 순서 8(8-H) SC-8 알림 — 상태 견본(/layout-preview/notifications · settings/notify · mock-inbox ?state=)
// - 화면 · 상태마다 × 360 · 768 · 1280 × 밝게 · 어둡게 — 그 상태의 글 · 가로 스크롤 0 · axe 0 · checkRender 0
// - 판정 · 세 폭 함께 열기는 connections-previews.test.mjs와 같음
// 실제 화면의 동작(실패 → 알림 → 읽음 · 설정 저장 · 모의 수신함 · 조회자)은 notifications-screen.test.mjs
import axe from "axe-core"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { openPage } from "./open-page.mjs"
import { checkPage } from "./render.mjs"
import { startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const PORT = 3952
const WIDTHS = [360, 768, 1280]
const SCHEMES = /** @type {const} */ (["light", "dark"])
/** screens.test.mjs와 같은 알려진 kriedombu-ui 결함(결정 D-006) — 이 규칙 · 이 요소만 건너뜀 */
const KNOWN = [
  {
    id: "label-content-name-mismatch",
    selector: 'button[data-slot="admin-user"]',
  },
  { id: "region", selector: ".kui-side-brand" },
  // kui ListDetailPage는 부모 800 아래에서 상세를 보이면(showDetail) 머리(h1)를 display:none으로 숨긴다 — kui 예시
  // list-detail-page도 같음(협업 K-9) · 그 상태의 이 규칙만 건너뜀(넓은 폭은 h1이 보여 그대로 검사)
  {
    id: "page-has-heading-one",
    selector: "html:has(.kui-list-detail[data-show-detail])",
  },
]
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
  srv?.stop()
})

/** 가로 스크롤 · axe · checkRender(screens.test.mjs와 같은 판정) */
async function judge(/** @type {import("puppeteer").Page} */ page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  )
  await page.evaluate(axe.source)
  const left = await page.evaluate(async (known) => {
    const r = await /** @type {any} */ (window).axe.run(document)
    /** @type {string[]} */ const out = []
    for (const v of r.violations)
      for (const n of v.nodes) {
        const el = document.querySelector(n.target.join(" "))
        if (!known.some((k) => k.id === v.id && el?.matches(k.selector)))
          out.push(`${v.id}: ${n.target.join(" ")}`)
      }
    return out
  }, KNOWN)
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

describe("SC-8 알림 상태 견본 (8-H)", () => {
  it("알림함 열하나", { timeout: 400000 }, async () => {
    await sweep("/notifications", [
      ["", "수집 끝내 실패 — 모의몰 P · 브랜드 A1"],
      ["state=read", "안 읽은 알림 0개"],
      ["state=none", "고른 종류의 알림이 없습니다"],
      ["state=empty", "새 알림이 없습니다"],
      ["state=many", "더 보기(50개 중 15개 보임)"],
      ["state=long", "겨울 한정 상품 전용"],
      ["state=viewer", "조회자도 알림을 봅니다"],
      ["state=done", "모두 읽음으로 표시했습니다"],
      ["state=failed", "읽음으로 표시하지 못했습니다"],
      ["state=error", "알림을 불러오지 못했습니다"],
      ["state=loading", "알림"],
    ])
  })

  it("알림 · 보고 설정 열셋", { timeout: 500000 }, async () => {
    await sweep("/settings/notify", [
      ["", "보내지 못한 알림 2건"],
      ["state=none", "모의 수신함을 만들면 웹훅을 볼 수 있습니다"],
      ["state=off", "꺼짐 — 알림함에만 쌓입니다"],
      ["state=dropped", "버린 알림 3건"],
      ["state=long", "웹훅 주소"],
      ["state=invalid", "고칠 칸 2개"],
      ["state=saved", "저장했습니다"],
      ["state=failed", "저장하지 못했습니다"],
      ["state=made", "모의 수신함을 만들고 웹훅을 켰습니다"],
      ["state=make-error", "모의 수신함을 만들지 못했습니다"],
      ["state=error", "알림 설정을 불러오지 못했습니다"],
      ["state=loading", "알림 · 보고"],
      ["state=forbidden", "관리자만 볼 수 있습니다"],
    ])
  })

  it("모의 수신함 열(앱 셸 밖)", { timeout: 400000 }, async () => {
    await sweep("/mock-inbox", [
      ["", "수집 끝내 실패 — 모의몰 P · 브랜드 A1"],
      ["state=picked", "idempotency-key"],
      ["state=gone", "이 웹훅을 찾을 수 없습니다"],
      ["state=empty", "받은 웹훅이 없습니다"],
      ["state=empty-picked", "받은 웹훅이 없습니다"],
      ["state=many", "주간 보고 — 2026-12-08 - 2026-12-14"],
      ["state=long", "idempotency-key"],
      ["state=notfound", "찾을 수 없습니다 — 주소의 수신함 키를 확인하세요"],
      ["state=error", "수신함을 불러오지 못했습니다"],
      ["state=loading", "모의 수신함"],
    ])
  })
})
