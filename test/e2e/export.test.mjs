// 먼저 순서 7-G 내보내기 — T-53(빌드한 앱 + 실제 PostgreSQL)
// - 주소: 세션 없으면 401 · 틀린 요청(E31)은 400 · 파일 · 기록 0건 · 조회자도 됨 · 다른 고객사 줄 0건 · 내보낼 때마다 기록 export 한 줄
// - 화면: SC-2 「내보내기」 메뉴로 받은 파일 숫자 = 화면 표 숫자 · 그림(PNG) · PDF(인쇄 매체에서 옆 칸 · 머리 동작 빠짐)
// - SC-7: 조회자가 비용 내보내기 → 넣기와 같은 꼴
import { mkdir, readdir, readFile, rm } from "node:fs/promises"
import { join } from "node:path"
import puppeteer from "puppeteer"
import { readSheet } from "read-excel-file/node"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { parseCsv } from "../../lib/settings/sheet"
import { setCosts } from "../../lib/settings/write"
import { newDb, q, resetQueue, resetSettings, until } from "../collect-kit.mjs"
import { seedSales } from "../sales-seed.mjs"
import { openPage } from "./open-page.mjs"
import { login, loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3948
const TMP = join(import.meta.dirname, "../../.test-tmp/export-e2e")
const PERIOD = "from=2026-11-30&to=2026-12-02"
const LONG = 180000
const db = newDb(URL_A, "sss-export-e2e")

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
/** @type {Record<string, string>} */ const cookie = {}

beforeAll(async () => {
  Object.assign(process.env, env)
  await seedSales(db, URL_A)
  await resetSettings(env.DATABASE_URL_B)
  srv = await startServer({ port: PORT, tenantEnv: env })
  for (const a of ["demo-a", "demo-a-viewer", "demo-b"]) {
    const r = await login(srv.base, a)
    if (!r.cookie) throw new Error(`${a} 로그인 실패`)
    cookie[a] = r.cookie.value
  }
  browser = await puppeteer.launch({ headless: true })
  await rm(TMP, { recursive: true, force: true })
  await mkdir(TMP, { recursive: true })
})
afterAll(async () => {
  await browser?.close()
  await srv?.stop()
  await resetQueue(URL_A)
  await resetSettings(URL_A)
  await db.$disconnect()
})

/** @param {string} path @param {string} [account] */
const get = (path, account) =>
  fetch(`${srv.base}${path}`, {
    headers: account ? { Cookie: `__Host-sid=${cookie[account]}` } : {},
  })
const exports = async () =>
  (
    await q(
      URL_A,
      "select count(*)::int n from operator_action where kind = 'export'",
    )
  )[0].n
/** @param {ArrayBuffer | Uint8Array} b */
const csvOf = (b) => parseCsv(new TextDecoder().decode(b))

describe("내보내기 주소", () => {
  it("세션 없으면 401 · 틀린 요청은 400(E31) — 기록 0건", async () => {
    const before = await exports()
    expect(
      (await get(`/api/export/channels?format=csv&${PERIOD}`)).status,
    ).toBe(401)
    for (const bad of [
      `/api/export/channels?format=csv&from=2026-11-01&to=2026-12-02`, // 32일
      `/api/export/channels?format=csv&from=2026-12-02&to=2026-11-30`, // 시작 > 끝
      `/api/export/channels?format=csv&from=2026-12-01&to=2099-01-01`, // 앞날
      `/api/export/orders?format=csv&${PERIOD}`, // 모르는 표
      `/api/export/channels?format=pdf&${PERIOD}`, // 꼴
      `/api/export/channels?${PERIOD}`, // 꼴 없음
      `/api/export/costs?format=csv&kind=rent`, // 모르는 비용
    ]) {
      const r = await get(bad, "demo-a")
      expect(r.status, bad).toBe(400)
      expect((await r.json()).code).toBe("INVALID")
    }
    expect(await exports()).toBe(before)
  })

  it("CSV · 엑셀 — 머리 · 파일 이름 · BOM · 합 · 기록 한 줄씩", async () => {
    const before = await exports()
    const csv = await get(`/api/export/channels?format=csv&${PERIOD}`, "demo-a")
    expect(csv.status).toBe(200)
    expect(csv.headers.get("content-type")).toBe("text/csv; charset=utf-8")
    expect(csv.headers.get("content-disposition")).toBe(
      'attachment; filename="sales-channels-2026-11-30-2026-12-02.csv"',
    )
    expect(csv.headers.get("cache-control")).toBe("no-store")
    const bytes = new Uint8Array(await csv.arrayBuffer())
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    const rows = csvOf(bytes)
    expect(rows[0]).toEqual([
      "채널",
      "매출(원)",
      "주문 수",
      "반영 기준",
      "상태",
    ])
    expect(rows.slice(1).reduce((x, r) => x + Number(r[1]), 0)).toBe(48000)

    const xlsx = await get(`/api/export/ads?format=xlsx&${PERIOD}`, "demo-a")
    expect(xlsx.status).toBe(200)
    expect(xlsx.headers.get("content-disposition")).toContain(
      "sales-ads-2026-11-30-2026-12-02.xlsx",
    )
    const sheet = await readSheet(Buffer.from(await xlsx.arrayBuffer()))
    expect(sheet.slice(1).reduce((x, r) => x + Number(r[1]), 0)).toBe(8000)
    expect(await exports()).toBe(before + 2)
  })

  it("조회자도 내보냄 · 다른 고객사 세션은 자기 DB만(A의 줄 0건)", async () => {
    const v = await get(
      `/api/export/products?format=csv&${PERIOD}`,
      "demo-a-viewer",
    )
    expect(v.status).toBe(200)
    const b = await get(`/api/export/channels?format=csv&${PERIOD}`, "demo-b")
    expect(b.status).toBe(200)
    const rows = csvOf(await b.arrayBuffer()).slice(1)
    expect(rows.reduce((x, r) => x + Number(r[1]), 0)).toBe(0)
  })
})

/** 내려받기 폴더를 정한 새 창(쿠키를 나누지 않음)에 로그인 @param {string} account @param {string} dir */
async function pageFor(account, dir) {
  const ctx = await browser.createBrowserContext({
    downloadBehavior: { policy: "allow", downloadPath: dir },
  })
  const page = await openPage(ctx)
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0" }),
    page.click(loginButton(account)),
  ])
  return page
}

/** 폴더에 끝난 파일 하나가 생길 때까지 @param {string} dir @param {RegExp} name */
const fileIn = (dir, name) =>
  /** @type {Promise<string>} */ (
    until(
      async () => {
        const f = (await readdir(dir)).find(
          (x) => name.test(x) && !x.endsWith(".crdownload"),
        )
        return f ? join(dir, f) : null
      },
      { timeoutMs: 30000, what: `${name} 내려받기` },
    )
  )

/** 메뉴 열고 항목 누르기 @param {import("puppeteer").Page} page @param {string} button @param {string} item */
async function pick(page, button, item) {
  await page.locator(`::-p-aria([name="${button}"][role="button"])`).click()
  await page.locator(`::-p-aria([name="${item}"][role="menuitem"])`).click()
}

describe("SC-2 화면에서 내보내기", () => {
  it(
    "채널별 CSV 파일 숫자 = 화면 표 숫자",
    async () => {
      const dir = join(TMP, "csv")
      await mkdir(dir, { recursive: true })
      const page = await pageFor("demo-a", dir)
      await page.goto(`${srv.base}/?${PERIOD}`, { waitUntil: "networkidle0" })
      // 화면 표: 「채널별 매출」 표의 줄마다 채널 · 매출 칸 글
      const screen = await page.$eval('[aria-label="채널별 매출"]', (t) =>
        [...t.querySelectorAll('[role="row"]')]
          .slice(1)
          .map((r) =>
            [
              ...r.querySelectorAll(
                '[role="rowheader"],[role="gridcell"],[role="cell"]',
              ),
            ].map((c) => /** @type {HTMLElement} */ (c).innerText.trim()),
          ),
      )
      await pick(page, "내보내기", "채널별 CSV")
      const file = csvOf(await readFile(await fileIn(dir, /\.csv$/)))
      const won = (/** @type {string} */ s) => Number(s.replace(/[^\d-]/g, ""))
      expect(screen.length).toBe(file.length - 1)
      expect(screen.map((r) => [r[0], won(r[1])])).toEqual(
        file.slice(1).map((r) => [r[0], Number(r[1])]),
      )
      await page.browserContext().close()
    },
    LONG,
  )

  it(
    "그림(PNG) · PDF(인쇄 매체에서 옆 칸 · 머리 동작이 빠짐)",
    async () => {
      const dir = join(TMP, "png")
      await mkdir(dir, { recursive: true })
      const page = await pageFor("demo-a", dir)
      await page.goto(`${srv.base}/?${PERIOD}`, { waitUntil: "networkidle0" })
      await pick(page, "내보내기", "그림(PNG)")
      const png = await readFile(
        await fileIn(dir, /^sales-2026-11-30-2026-12-02\.png$/),
      )
      expect([...png.subarray(0, 8)]).toEqual([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ])
      expect(png.length).toBeGreaterThan(20000)
      // PDF: 메뉴는 브라우저 인쇄 창을 연다(헤드리스는 창이 없음) → 같은 인쇄 매체로 그려 본다
      await page.emulateMediaType("print")
      const hidden = await page.evaluate(() => {
        // 조상까지 본 보임(checkVisibility) — 제 display만 보면 숨은 부모 안의 단추도 「보임」이 된다(K-3 헛짚음의 원인)
        const shown = (/** @type {Element | null} */ el) =>
          !!el && el.checkVisibility()
        const button = [...document.querySelectorAll("button")].find(
          (b) => b.textContent?.trim() === "내보내기",
        )
        return {
          nav: shown(document.querySelector('[data-slot="side-nav"]')),
          exportButton: shown(button ?? null),
          table: shown(document.querySelector('[aria-label="채널별 매출"]')),
          // 보이면 디자인 시스템에 보낼 증거(협업 K-3 — 템플릿 · 속성과 바깥 HTML)
          evidence:
            button && shown(button)
              ? (
                  button.closest("[data-slot]")?.outerHTML ?? button.outerHTML
                ).slice(0, 600)
              : null,
        }
      })
      // 머리 보조 동작(내보내기 등)은 인쇄에서 빠짐(kriedombu-ui PageHead 동작 줄 data-print-hide — 협업 K-3 회신)
      expect(hidden).toEqual({
        nav: false,
        exportButton: false,
        table: true,
        evidence: null,
      })
      const pdf = await page.pdf({ format: "A4" })
      expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe("%PDF-")
      await page.browserContext().close()
    },
    LONG,
  )
})

describe("SC-7 비용 내보내기", () => {
  it(
    "조회자가 판매 수수료 CSV를 받음 — 넣기와 같은 머리 · 모든 줄",
    async () => {
      await resetSettings(URL_A)
      await setCosts({ db, operatorId: "demo-a", tenant: "a" }, "e1", {
        kind: "fee_rate",
        via: "table",
        rows: [
          { target: "mall-p", value: 10.5, effectiveFrom: "2026-12-01" },
          { target: "mall-c", value: 12, effectiveFrom: "2026-11-01" },
        ],
      })
      const dir = join(TMP, "costs")
      await mkdir(dir, { recursive: true })
      const page = await pageFor("demo-a-viewer", dir)
      await page.goto(`${srv.base}/settings/costs`, {
        waitUntil: "networkidle0",
      })
      await pick(page, "내보내기", "CSV로 내려받기")
      const file = csvOf(
        await readFile(await fileIn(dir, /^costs-fee_rate-.*\.csv$/)),
      )
      expect(file).toEqual([
        ["대상", "값", "적용 시작일"],
        ["모의몰 C", "12", "2026-11-01"],
        ["모의몰 P", "10.5", "2026-12-01"],
      ])
      expect(
        await q(
          URL_A,
          "select operator_id, detail->>'table' t, detail->>'kind' k from operator_action where kind = 'export'",
        ),
      ).toEqual([{ operator_id: "demo-a-viewer", t: "costs", k: "fee_rate" }])
      await page.browserContext().close()
    },
    LONG,
  )
})
