// 먼저 순서 7-F — SC-7 비용 · 목표 · SC-9 멤버 · 역할 · 초대 받기를 빌드한 앱 + 실제 PostgreSQL에서 브라우저로 누른다
// - 표 저장 하나 = 한 트랜잭션(바꾼 줄 · 기록 한 줄) · 엑셀 · CSV 넣기(틀린 줄이면 줄 번호 · 0건) · 목표 양식
// - 초대 → 링크 → 받기 → 새 멤버로 들어옴 · 새 링크(앞 링크 못 씀) · 거두기 · 역할 바꾸기 · 빼기(확인 창)
// - 조회자는 보기만(입력 · 저장 · 초대 비활성) — 서버 거절은 auth.test.mjs D12가 모든 액션을 직접 부름
// - 실제 화면을 360 · 768 · 1280 × 밝게 · 어둡게로 열어 가로 스크롤 0 · axe 0 · checkRender 0
import { caseBudget } from "./budget.mjs"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { axeCheck } from "./axe.mjs"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { kstToday } from "../../lib/sales/query"
import { q, resetSettings } from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { checkPage } from "./render.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3947
const TMP = join(import.meta.dirname, "../../.test-tmp/settings-e2e")
const WIDTHS = [360, 768, 1280]
const SCHEMES = /** @type {const} */ (["light", "dark"])
/** 브라우저 흐름은 저장 · 새로 고침을 기다리므로 기본 한도(60초)를 넘을 수 있다 */
const LONG = 240000

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser

beforeAll(async () => {
  await resetSettings(URL_A)
  srv = await startServer({ port: PORT, tenantEnv: env })
  browser = await puppeteer.launch({ headless: true })
  await mkdir(TMP, { recursive: true })
})
afterAll(async () => {
  await browser?.close()
  await srv?.stop()
  await resetSettings(URL_A)
})

/** 쿠키를 나누지 않는 새 창에서 계정으로 로그인한 뒤 path로 @param {string} account @param {string} path */
async function as(account, path) {
  const page = await openPage(await browser.createBrowserContext())
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0" }),
    page.click(loginButton(account)),
  ])
  await page.goto(`${srv.base}${path}`, { waitUntil: "networkidle0" })
  return page
}

/** 접근 가능한 이름으로 찾기 @param {import("puppeteer").Page} page @param {string} name @param {string} [role] */
const aria = (page, name, role) =>
  page.locator(`::-p-aria([name="${name}"]${role ? `[role="${role}"]` : ""})`)

/** 글이 보일 때까지 @param {import("puppeteer").Page} page @param {string} text */
const seen = (page, text) =>
  page.waitForFunction(
    (t) => document.body.innerText.includes(t),
    { timeout: 30000 },
    text,
  )

/** 글이 사라질 때까지 @param {import("puppeteer").Page} page @param {string} text */
const gone = (page, text) =>
  page.waitForFunction(
    (t) => !document.body.innerText.includes(t),
    { timeout: 30000 },
    text,
  )

/**
 * 느린 망: 새로 고침(RSC GET)은 refresh ms, 서버 액션(POST)은 action ms 늦게 보냄.
 * 저장 · 넣기 안내가 뜬 뒤 새로 고침이 도착하는 틈을 매번 만든다 — 그 틈에 구역을 통째로 다시
 * 붙이면(key) 안내 · 진행 중인 넣기의 결과가 사라지던 결함(7-H)이 매번 드러난다
 * @param {import("puppeteer").Page} page @param {{ refresh: number, action: number }} ms
 */
async function slowNetwork(page, ms) {
  await page.setRequestInterception(true)
  page.on("request", (r) => {
    if (r.isInterceptResolutionHandled()) return
    const h = r.headers()
    const wait =
      r.method() === "GET" && h.rsc === "1"
        ? ms.refresh
        : r.method() === "POST" && h["next-action"]
          ? ms.action
          : 0
    if (wait) setTimeout(() => void r.continue().catch(() => {}), wait)
    else void r.continue()
  })
}

/** 입력 칸 글을 바꿈 @param {import("puppeteer").Page} page @param {string} name @param {string} value */
async function fill(page, name, value) {
  const el = await aria(page, name, "textbox").waitHandle()
  await el.click({ count: 3 })
  await page.keyboard.press("Backspace")
  await el.type(value)
}

describe("S7 비용 · 목표(SC-7 · T-50 · T-63 · W7-2)", () => {
  it(
    "표에서 두 곳의 새 값 → 저장 하나 → 「저장했습니다」 · 두 줄 · 기록 한 줄(via table)",
    async () => {
      const page = await as("demo-a", "/settings/costs")
      const today = kstToday()
      await fill(page, "모의몰 P 새 값(%)", "9.9")
      await fill(page, "모의몰 C 새 값(%)", "11.5")
      await seen(page, "바뀐 곳 2")
      await aria(page, "저장", "button").click()
      await seen(page, `저장했습니다. 2줄 · ${today}부터 적용합니다.`)
      expect(
        await q(
          URL_A,
          "select target, value::float v, effective_from::text d from cost_rate order by target",
        ),
      ).toEqual([
        { target: "mall-c", v: 11.5, d: today },
        { target: "mall-p", v: 9.9, d: today },
      ])
      const log = await q(
        URL_A,
        "select kind, detail->>'via' via, jsonb_array_length(detail->'rows') n from operator_action",
      )
      expect(log).toEqual([{ kind: "cost.set", via: "table", n: 2 }])
      // 새로 고친 화면의 지금 값 · 바뀐 내역
      await seen(page, "9.9%")
      await page.close()
    },
    LONG,
  )

  it(
    "틀린 값 → 그 칸 아래 까닭 · 「저장하지 못했습니다」 · 0건",
    async () => {
      const page = await as("demo-a", "/settings/costs")
      const before = await q(URL_A, "select count(*)::int n from cost_rate")
      await fill(page, "모의몰 O 새 값(%)", "105")
      await aria(page, "저장", "button").click()
      await seen(page, "0 이상 100 미만으로 넣으십시오")
      await seen(page, "저장하지 못했습니다")
      expect(await q(URL_A, "select count(*)::int n from cost_rate")).toEqual(
        before,
      )
      await page.close()
    },
    LONG,
  )

  it(
    "CSV 넣기: 맞는 파일 → 「파일에서 2줄」 · 틀린 줄이 있는 파일 → 줄 번호 · 하나도 넣지 않음",
    async () => {
      const page = await as("demo-a", "/settings/costs?tab=cogs_rate")
      await slowNetwork(page, { refresh: 700, action: 2500 })
      const good = join(TMP, "cogs.csv")
      await writeFile(
        good,
        "\uFEFF대상,값,적용 시작일\r\n브랜드 A1,35,2026-12-01\r\nb2,42%,2026-12-01\r\n",
      )
      const input = await page.waitForSelector(
        '[data-slot="file-button"] input[type="file"], input[type="file"]',
      )
      await input?.uploadFile(good)
      await seen(page, "파일에서 2줄을 넣었습니다.")
      expect(
        await q(
          URL_A,
          "select target, value::float v from cost_rate where kind = 'cogs_rate' order by target",
        ),
      ).toEqual([
        { target: "b1", v: 35 },
        { target: "b2", v: 42 },
      ])
      const bad = join(TMP, "cogs-bad.csv")
      await writeFile(
        bad,
        "대상,값,적용 시작일\n브랜드 A1,36,2026-12-10\n브랜드 Z9,40,2026-12-10\nb2,100,2026-12-10\n",
      )
      // 새로 고침이 오기 전에 둘째 파일을 넣는다 — 넣는 동안 새로 고침이 도착해도 오류 안내가 남아야 함
      const before = await q(URL_A, "select count(*)::int n from cost_rate")
      await input?.uploadFile(bad)
      await seen(page, "파일을 넣지 못했습니다")
      await seen(page, "3줄: 대상을 찾을 수 없습니다")
      await seen(page, "4줄: 0 이상 100 미만으로")
      expect(await q(URL_A, "select count(*)::int n from cost_rate")).toEqual(
        before,
      )
      await page.close()
    },
    LONG,
  )

  it(
    "목표 넣기: 매출 · 광고비 넣고 광고 대비 매출 비움 → 두 목표 · 기록 한 줄",
    async () => {
      const page = await as("demo-a", "/settings/costs?tab=targets")
      await slowNetwork(page, { refresh: 700, action: 0 })
      await fill(page, "매출 목표", "120000000")
      await fill(page, "광고비 목표", "24000000")
      await aria(page, "목표 저장", "button").click()
      const month = kstToday().slice(0, 7)
      await seen(page, `저장했습니다. ${month}부터 적용합니다.`)
      // 새로 고침이 도착해 표가 그려진 뒤에도 저장 안내가 남음
      await gone(page, "아직 넣은 목표가 없습니다")
      await seen(page, `저장했습니다. ${month}부터 적용합니다.`)
      expect(
        await q(
          URL_A,
          "select metric::text m, value::float v from sales_target order by metric",
        ),
      ).toEqual([
        { m: "sales", v: 120000000 },
        { m: "ad_cost", v: 24000000 },
      ])
      await page.close()
    },
    LONG,
  )
})

describe("S9 멤버 · 역할 · 초대(SC-9 · T-79 · D-023)", () => {
  /** 초대 창 → 링크 @param {import("puppeteer").Page} page @param {string} name */
  async function invite(page, name) {
    await aria(page, "초대", "button").click()
    await fill(page, "이름", name)
    await aria(page, "링크 만들기", "button").click()
    await seen(page, `초대 링크를 만들었습니다 — ${name}(조회자)`)
    return page.$eval("code", (c) => c.textContent ?? "")
  }

  it(
    "초대 → 링크 → 받기 화면(고객사 · 이름 · 역할) → 들어가기 → 새 멤버로 통합 매출 · 같은 링크는 「쓸 수 없습니다」",
    async () => {
      const admin = await as("demo-a", "/settings/members")
      const url = await invite(admin, "새 조회 담당")
      expect(url).toMatch(/\/invite\/a\.[A-Za-z0-9_-]{43}$/)
      const path = new URL(url).pathname
      const guest = await openPage(await browser.createBrowserContext())
      await guest.goto(`${srv.base}${path}`, { waitUntil: "networkidle0" })
      await seen(guest, "새 조회 담당")
      await seen(guest, "조회자")
      await Promise.all([
        guest.waitForNavigation({ waitUntil: "networkidle0" }),
        aria(guest, "들어가기", "button").click(),
      ])
      expect(new URL(guest.url()).pathname).toBe("/")
      await guest.goto(`${srv.base}/settings/members`, {
        waitUntil: "networkidle0",
      })
      await seen(guest, "관리자만 할 수 있습니다")
      const other = await openPage(await browser.createBrowserContext())
      await other.goto(`${srv.base}${path}`, { waitUntil: "networkidle0" })
      await seen(other, "이 초대 링크는 쓸 수 없습니다")
      // 관리자 화면에 새 멤버
      await admin.reload({ waitUntil: "networkidle0" })
      await seen(admin, "새 조회 담당")
      for (const p of [admin, guest, other]) await p.close()
    },
    LONG,
  )

  it(
    "대기 중 초대: 새 링크 → 앞 링크 못 씀 · 새 링크 받기 화면 · 거두기(확인 창) → 새 링크도 못 씀 · 목록에서 빠짐",
    async () => {
      const admin = await as("demo-a", "/settings/members")
      const first = new URL(await invite(admin, "다시 받을 담당")).pathname
      await aria(admin, "『다시 받을 담당』 행 메뉴", "button").click()
      await aria(admin, "새 링크 만들기", "menuitem").click()
      await seen(admin, "새 초대 링크를 만들었습니다 — 다시 받을 담당")
      const second = new URL(
        await admin.$eval("code", (c) => c.textContent ?? ""),
      ).pathname
      expect(second).not.toBe(first)
      const guest = await openPage(await browser.createBrowserContext())
      await guest.goto(`${srv.base}${first}`, { waitUntil: "networkidle0" })
      await seen(guest, "이 초대 링크는 쓸 수 없습니다")
      await guest.goto(`${srv.base}${second}`, { waitUntil: "networkidle0" })
      await seen(guest, "다시 받을 담당")
      await aria(admin, "『다시 받을 담당』 행 메뉴", "button").click()
      await aria(admin, "초대 거두기", "menuitem").click()
      await aria(admin, "거두기", "button").click()
      await seen(admin, "다시 받을 담당 초대를 거뒀습니다.")
      await guest.goto(`${srv.base}${second}`, { waitUntil: "networkidle0" })
      await seen(guest, "이 초대 링크는 쓸 수 없습니다")
      expect(
        await q(
          URL_A,
          "select kind from operator_action where kind like 'member.invite%' order by id",
        ),
      ).toEqual(
        expect.arrayContaining([
          { kind: "member.invite.renew" },
          { kind: "member.invite.revoke" },
        ]),
      )
      for (const p of [admin, guest]) await p.close()
    },
    LONG,
  )

  it(
    "역할 바꾸기 → 「바꿨습니다」 · 빼기(확인 창) → 목록에서 빠짐 · 그 담당자 세션 없어짐",
    async () => {
      const admin = await as("demo-a", "/settings/members")
      const url = await invite(admin, "바뀔 담당")
      const guest = await openPage(await browser.createBrowserContext())
      await guest.goto(`${srv.base}${new URL(url).pathname}`, {
        waitUntil: "networkidle0",
      })
      await Promise.all([
        guest.waitForNavigation({ waitUntil: "networkidle0" }),
        aria(guest, "들어가기", "button").click(),
      ])
      await admin.reload({ waitUntil: "networkidle0" })
      await aria(admin, "『바뀔 담당』 행 메뉴", "button").click()
      await aria(admin, "관리자로 바꾸기", "menuitem").click()
      await seen(admin, "바꿨습니다 — 바뀔 담당은 이제 관리자입니다.")
      await aria(admin, "『바뀔 담당』 행 메뉴", "button").click()
      await aria(admin, "멤버에서 빼기", "menuitem").click()
      await aria(admin, "빼기", "button").click()
      await seen(admin, "바꿨습니다 — 바뀔 담당을 멤버에서 뺐습니다.")
      // 뺀 멤버의 세션은 다음 요청부터 로그인으로
      await guest.goto(`${srv.base}/settings/members`, {
        waitUntil: "networkidle0",
      })
      expect(new URL(guest.url()).pathname).toBe("/login")
      for (const p of [admin, guest]) await p.close()
    },
    LONG,
  )
})

/** 보이는 옆 메뉴 링크로 이동(화면 안 이동) @param {import("puppeteer").Page} page @param {string} href */
async function navTo(page, href) {
  await page.evaluate((h) => {
    /** @type {HTMLElement[]} */
    const links = [...document.querySelectorAll(`nav a[href="${h}"]`)].map(
      (x) => /** @type {HTMLElement} */ (x),
    )
    const a = links.find((x) => x.offsetParent !== null)
    if (!a) throw new Error(`옆 메뉴에 ${h} 없음`)
    a.click()
  }, href)
  await page.waitForFunction((h) => location.pathname === h, {}, href)
}

describe("뒤로 · 앞으로로 돌아오면 다시 받음(이월 장부 C-030)", () => {
  it(
    "C-030 다른 관리자가 비용을 바꿈 → 다른 화면 → 뒤로 → 새 값 · 앞으로 → 통합 매출",
    async () => {
      const page = await as("demo-a", "/settings/costs")
      await aria(page, "모의몰 L 새 값(%)", "textbox").waitHandle()
      expect(await page.evaluate(() => document.body.innerText)).not.toContain(
        "6.4%",
      )
      await navTo(page, "/")
      // 다른 관리자(다른 창 · 같은 고객사)가 저장
      const other = await as("demo-a", "/settings/costs")
      await fill(other, "모의몰 L 새 값(%)", "6.4")
      await aria(other, "저장", "button").click()
      await seen(other, "저장했습니다.")
      await other.close()
      await page.evaluate(() => history.back())
      await page.waitForFunction(() => location.pathname === "/settings/costs")
      await seen(page, "6.4%")
      await page.evaluate(() => history.forward())
      await page.waitForFunction(() => location.pathname === "/")
      await page.close()
    },
    LONG,
  )
})

describe("다른 탭에서 계정이 바뀜(팩토리 결함 꼴 계정-10 ② · R-337)", () => {
  it(
    "탭 A(고객사 A 비용) · 탭 B에서 고객사 B로 로그인 → 탭 A가 새로 읽어 고객사 B · 탭 B 로그아웃 → 탭 A는 로그인으로",
    async () => {
      const a = await as("demo-a", "/settings/costs")
      await seen(a, "고객사 A")
      const b = await openPage(a.browserContext())
      await b.setViewport({ width: 1280, height: 900 })
      // 로그아웃 없이 다른 계정으로 로그인(로그인 화면의 체험 단추와 같은 요청) → 탭 B가 새 세션의 화면을 엶
      await b.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      await b.evaluate(() =>
        fetch("/api/session", {
          method: "POST",
          body: new URLSearchParams({ account: "demo-b" }),
          redirect: "manual",
        }),
      )
      await b.goto(`${srv.base}/`, { waitUntil: "networkidle0" })
      await seen(b, "고객사 B")
      // 탭 A: 옛 고객사 화면 그대로 두면 저장이 고객사 B로 간다 — 새로 읽어 고객사 B
      await seen(a, "고객사 B")
      expect(await a.evaluate(() => document.body.innerText)).not.toContain(
        "고객사 A",
      )
      // 탭 B 로그아웃 → 탭 A는 로그인으로
      await b.click('button[data-slot="admin-user"]')
      await aria(b, "로그아웃", "menuitem").click()
      await b.waitForFunction(() => location.pathname === "/login")
      await a.waitForFunction(() => location.pathname === "/login", {
        timeout: 30000,
      })
      await a.browserContext().close()
    },
    LONG,
  )
})

describe("권한 없음(조회자 — E26)", () => {
  it(
    "비용 · 목표: 문구 · 표 읽기 전용 · 파일 넣기 비활성 · 목표 저장 비활성 / 멤버: 초대 비활성 · 행 메뉴 비활성",
    async () => {
      const page = await as("demo-a-viewer", "/settings/costs")
      await seen(page, "관리자만 할 수 있습니다")
      expect(
        await page.$$eval(".kui-etable input", (xs) =>
          xs.every(
            (x) =>
              /** @type {HTMLInputElement} */ (x).readOnly ||
              /** @type {HTMLInputElement} */ (x).disabled,
          ),
        ),
      ).toBe(true)
      // 숨은 파일 입력이 아니라 누르는 단추가 비활성
      expect(
        await page.$$eval("button", (bs) =>
          bs
            .filter((b) => b.textContent?.includes("엑셀 · CSV로 넣기"))
            .map(
              (b) =>
                /** @type {HTMLButtonElement} */ (b).disabled ||
                b.getAttribute("aria-disabled") === "true",
            ),
        ),
      ).toEqual([true])
      await page.goto(`${srv.base}/settings/costs?tab=targets`, {
        waitUntil: "networkidle0",
      })
      expect(
        await aria(page, "목표 저장", "button")
          .map(
            (b) =>
              /** @type {HTMLButtonElement} */ (b).disabled ||
              b.getAttribute("aria-disabled") === "true",
          )
          .wait(),
      ).toBe(true)
      await page.goto(`${srv.base}/settings/members`, {
        waitUntil: "networkidle0",
      })
      expect(
        await aria(page, "초대", "button")
          .map(
            (b) =>
              /** @type {HTMLButtonElement} */ (b).disabled ||
              b.getAttribute("aria-disabled") === "true",
          )
          .wait(),
      ).toBe(true)
      expect(
        await page.$$eval('button[aria-label$="행 메뉴"]', (bs) =>
          bs.every(
            (b) =>
              /** @type {HTMLButtonElement} */ (b).disabled ||
              b.getAttribute("aria-disabled") === "true",
          ),
        ),
      ).toBe(true)
      await page.close()
    },
    LONG,
  )
})

/** 실제 화면 판정의 쪽 넷 */
const SETTINGS_PATHS = [
  "/settings/costs",
  "/settings/costs?tab=targets",
  "/settings/members",
  "/invite/a.nope",
]

describe("실제 화면 판정(D15와 같은 셋)", () => {
  it(
    "비용 · 목표 · 멤버 · 초대 받기(쓸 수 없는 링크) — 360 · 768 · 1280 × 밝게 · 어둡게",
    caseBudget(SETTINGS_PATHS.length * WIDTHS.length * SCHEMES.length),
    async () => {
      const page = await as("demo-a", "/settings/costs")
      const bad = []
      for (const path of SETTINGS_PATHS)
        for (const width of WIDTHS)
          for (const scheme of SCHEMES) {
            await page.setViewport({ width, height: 900 })
            await page.emulateMediaFeatures([
              { name: "prefers-color-scheme", value: scheme },
              { name: "prefers-reduced-motion", value: "reduce" },
            ])
            await page.goto(`${srv.base}${path}`, { waitUntil: "networkidle0" })
            const overflow = await page.evaluate(
              () =>
                document.documentElement.scrollWidth -
                document.documentElement.clientWidth,
            )
            const left = (await axeCheck(page)).left
            const render = (await checkPage(page)).violations
            if (overflow > 0 || left.length || render.length)
              bad.push({ path, width, scheme, overflow, left, render })
          }
      expect(bad).toEqual([])
      await page.close()
    },
  )
})
