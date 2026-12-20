// 먼저 순서 6 판정 표 V19(plan a6-plan.md · T-20 · T-42 일부) — 수집 로그의 「확인 필요」 칸
// + 먼저 순서 8(8-D) 실행 목록 상태 견본(/layout-preview/collect/runs?state=) — 같은 판정 셋 · 줄 수 · 조회자 비활성
// + 8-E 작업 상세 서랍(…/runs?job=) · 사건 줄 쪽(/layout-preview/collect/events?state=) 상태 견본
// 실제 수집(모의 서버 사고)으로 판 충돌 · 「빠졌을 수 있음」을 만들고 고객사 A로 보면 두 줄이 보이고 고객사 B에는 0줄.
// 상태 견본(/layout-preview/collect/checks?state=)과 실제 화면을 360 · 768 · 1280 × 밝게 · 어둡게로 열어 가로 스크롤 0 · axe 0 · checkRender 0.
// CHECKS_SHOTS=<폴더>를 주면 같은 화면을 그림으로 남긴다(그림 판정 — 시안 B와 나란히)
import { createHash } from "node:crypto"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import axe from "axe-core"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { enqueue } from "../../lib/collect/queue.mjs"
import { runContext, runTenant } from "../../lib/collect/run.mjs"
import { accountId, newDb, q, resetQueue, windowAgo } from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { checkPage } from "./render.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3938
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
const WIDTHS = [360, 768, 1280]
const SCHEMES = /** @type {const} */ (["light", "dark"])
const STATES = ["", "empty", "loading", "error", "many", "long"]
const SHOTS = process.env.CHECKS_SHOTS
/** 화면 판정(axe 포함)은 한 화면 약 1-2초 — 상태 견본은 36화면 · 실제 화면은 수집 셋 + 6화면이라 기본 한도(60초)를 넘는다 */
const LONG_TEST = { timeout: 240000 }
/** screens.test.mjs와 같은 알려진 kriedombu-ui 결함(결정 D-006) — 이 규칙 · 이 요소만 건너뜀 */
const KNOWN = [
  {
    id: "label-content-name-mismatch",
    selector: 'button[data-slot="admin-user"]',
  },
  { id: "region", selector: ".kui-side-brand" },
]
const db = newDb(URL_A, "sss-e2e-checks")
/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
let runNo = 0

beforeAll(async () => {
  await resetQueue(URL_A)
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: {
      MOCK_ADMIN_KEY: ADMIN_KEY,
      MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
      LAYOUT_PREVIEW: "1",
    },
  })
  browser = await puppeteer.launch({ headless: true })
  if (SHOTS) await mkdir(SHOTS, { recursive: true })
})

afterAll(async () => {
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함
  await browser?.close()
  srv?.stop()
  await db.$disconnect()
})

async function fault(
  /** @type {string} */ source,
  /** @type {string} */ name,
  /** @type {string | undefined} */ param = undefined,
) {
  const r = await fetch(`${srv.base}/mock/_admin/faults`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ADMIN_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tenant: "a", source, fault: name, on: true, param }),
  })
  expect(r.status, await r.clone().text()).toBe(200)
}

/** 고객사 A · 브랜드 b1 계정 하나를 끝까지 받음 */
async function collect(
  /** @type {string} */ source,
  /** @type {"manual" | "recollect"} */ kind,
  /** @type {{ from: Date, to: Date }} */ win,
) {
  await enqueue(db, {
    kind,
    requestId: `chk-${source}-${Math.random()}`,
    accountIds: [await accountId(URL_A, "b1", source)],
    window: win,
  })
  const out = await runTenant(
    runContext(db, "a", `chk-run-${++runNo}`, {
      baseUrl: srv.base,
      sleep: async () => {},
    }),
  )
  expect(out.done).toBe(1)
}

async function fresh() {
  return openPage(await browser.createBrowserContext())
}

async function login(
  /** @type {import("puppeteer").Page} */ page,
  /** @type {"A" | "B"} */ who,
) {
  await page.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0" }),
    page.click(loginButton(who === "A" ? "demo-a" : "demo-b")),
  ])
}

async function frame(
  /** @type {import("puppeteer").Page} */ page,
  /** @type {number} */ width,
  /** @type {"light" | "dark"} */ scheme,
) {
  await page.setViewport({ width, height: 800 })
  await page.emulateMediaFeatures([
    { name: "prefers-color-scheme", value: scheme },
    { name: "prefers-reduced-motion", value: "reduce" },
  ])
}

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
 * 그 화면이 실제로 그려졌는지 — 오류 쪽(500)도 가로 스크롤 · axe · 렌더 판정은 통과하므로 따로 본다
 * (먼저 순서 6: 로딩 견본이 500이었는데 판정 셋이 통과한 일)
 * @param {import("puppeteer").Page} page
 * @param {string} state
 */
async function shown(page, state) {
  const h = await page.$$eval("h1, h2", (els) =>
    els.map((e) => e.textContent?.trim()),
  )
  const text = await page.evaluate(() => document.body.innerText)
  const rows = (await rowsOf(page)).length
  const expectOf = /** @type {Record<string, () => boolean>} */ ({
    "": () => rows === 4,
    empty: () => text.includes("확인할 것이 없습니다"),
    loading: () => h.includes("확인 필요") && rows === 0,
    error: () => text.includes("확인 필요 목록을 불러오지 못했습니다"),
    many: () => rows === 20,
    long: () => rows === 4 && text.includes("브랜드 A1(고객사 A"),
    real: () => rows === 2,
  })
  return {
    title: h[0] === "수집 로그",
    notError: !text.includes("잠시 문제가 생겼습니다"),
    state: expectOf[state](),
  }
}

const RUN_STATES = [
  "",
  "empty",
  "loading",
  "error",
  "many",
  "long",
  "forbidden",
  // SC-3 전체(실행 + 「확인 필요」 견본 줄) — D-020 다시 견주기 그림(pnpm d020:shots)과 같은 쪽
  "full",
]

/** 실행 목록 견본이 그 상태로 그려졌는지 */
async function runsShown(
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string} */ state,
) {
  const text = await page.evaluate(() => document.body.innerText)
  const rows =
    (await page.$$eval('[aria-label="실행 목록"] tbody tr', (t) => t.length)) ||
    0
  const expectOf = /** @type {Record<string, () => boolean>} */ ({
    "": () =>
      rows === 7 &&
      text.includes("끝내 실패 1건") &&
      text.includes("멈춘 연결 1곳") &&
      text.includes("사람 행동"),
    empty: () => text.includes("아직 수집한 적이 없습니다"),
    loading: () => text.includes("실행"),
    error: () =>
      text.includes("실행 목록을 불러오지 못했습니다") &&
      text.includes("오늘 실행을 불러오지 못했습니다"),
    many: () => rows === 20 && text.includes("전체 47건"),
    long: () => rows === 7 && text.includes("다시 받기 요청 건"),
    forbidden: () => text.includes("관리자만 할 수 있습니다"),
    full: () =>
      rows === 7 &&
      text.includes("261216-0012") &&
      text.includes("2026-12-15|M1-08"),
  })
  return {
    title:
      (await page.$eval("h1", (e) => e.textContent?.trim())) === "수집 로그",
    notError: !text.includes("잠시 문제가 생겼습니다"),
    state: expectOf[state](),
  }
}

/** 「확인 필요」의 줄 — 넓으면 표의 칸 글 · 부모 900 아래면 카드(목록 항목) 하나의 글(D-020 ①).
 *  kui 표는 좁은 폭용 목록(ul)을 같은 이름으로 함께 그려 두므로 표 줄이 있으면 표 줄만 센다 */
const rowsOf = (/** @type {import("puppeteer").Page} */ page) =>
  page.evaluate(() => {
    const trs = [
      ...document.querySelectorAll('[aria-label="확인 필요 목록"] tbody tr'),
    ]
    if (trs.length)
      return trs.map((tr) =>
        [...tr.querySelectorAll("th, td")].map((c) => c.textContent?.trim()),
      )
    return [
      ...document.querySelectorAll('ul[aria-label="확인 필요 목록"] > li'),
    ].map((li) => [/** @type {HTMLElement} */ (li).innerText.trim()])
  })

describe("V19 수집 로그 「확인 필요」 (T-20 · T-42 일부)", () => {
  it(
    "실제 수집으로 생긴 판 충돌 · 빠졌을 수 있음이 고객사 A에 보이고 B에는 0줄",
    LONG_TEST,
    async () => {
      const win = windowAgo(3, 1)
      await collect("mall-p", "manual", win)
      await fault("mall-p", "same_rev_diff")
      await collect("mall-p", "recollect", win)
      await fault("mall-o", "shift_remove", "many")
      await collect("mall-o", "manual", windowAgo(10, 1))
      const conflict = (
        await q(
          URL_A,
          `SELECT vc.external_id, cr.amount_won::text AS cur, ir.amount_won::text AS inc, cr.revision
         FROM version_conflict vc JOIN raw_record cr ON cr.id = vc.current_raw_id
         JOIN raw_record ir ON ir.id = vc.incoming_raw_id`,
        )
      )[0]
      expect(conflict).toBeTruthy()
      const won = (/** @type {string} */ v) =>
        `${BigInt(v).toLocaleString("ko-KR")}원`

      const a = await fresh()
      await frame(a, 1280, "light")
      await login(a, "A")
      await a.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      expect(await a.content()).toContain(
        "집계는 앞서 유효하던 판 그대로입니다",
      )
      const rows = await rowsOf(a)
      expect(rows).toHaveLength(2)
      const c = rows.find((r) => r[1] === conflict.external_id)
      expect(c?.[0]).toContain("모의몰 P")
      expect(c?.[2]).toContain(`같은 수정 버전(${conflict.revision})`)
      expect(c?.slice(3, 5)).toEqual([won(conflict.cur), won(conflict.inc)])
      const g = rows.find((r) => r[0]?.includes("모의몰 O"))
      expect(g?.[2]).toContain("빠진 건이 있을 수 있습니다")
      expect(g?.[2]).toContain("기간 다시 수집을 누르세요")

      const out = []
      for (const scheme of SCHEMES)
        for (const width of WIDTHS) {
          await frame(a, width, scheme)
          await a.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
          expect(await shown(a, "real"), `${width} ${scheme}`).toMatchObject({
            title: true,
            notError: true,
          })
          out.push({ width, scheme, ...(await judge(a)) })
          if (SHOTS)
            await a.screenshot({
              path: join(SHOTS, `real-${scheme}-${width}.png`),
              fullPage: true,
            })
        }
      expect(
        out.filter((r) => r.overflow || r.axe.length || r.render.length),
      ).toEqual([])

      const b = await fresh()
      await frame(b, 1280, "light")
      await login(b, "B")
      await b.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      expect(await rowsOf(b)).toEqual([])
      // B는 수집한 적이 없다 — 시안 B의 「빈」 상태(쪽 전체 안내 · 먼저 순서 8). A의 줄은 0
      expect(await b.content()).toContain("아직 수집한 적이 없습니다")
    },
  )

  it(
    "상태 견본(기본 · 빈 · 로딩 · 오류 · 많음 · 긴 문자열) × 3폭 × 밝게 · 어둡게: 가로 스크롤 0 · axe 0 · checkRender 0",
    LONG_TEST,
    async () => {
      const page = await fresh()
      const out = []
      for (const scheme of SCHEMES)
        for (const width of WIDTHS)
          for (const state of STATES) {
            await frame(page, width, scheme)
            await page.goto(
              `${srv.base}/layout-preview/collect/checks${state ? `?state=${state}` : ""}`,
              { waitUntil: "networkidle0" },
            )
            expect(
              await shown(page, state),
              `${state} ${width} ${scheme}`,
            ).toEqual({
              title: true,
              notError: true,
              state: true,
            })
            // D-020 ①: 부모 900 아래(768 · 360)는 줄마다 카드(목록) · 넓으면 일곱 칸 표 — 폭을 잰 뒤 바뀌므로 그 꼴이 될 때까지
            if (state === "" || state === "long")
              await page
                .waitForFunction(
                  (wide) =>
                    Boolean(
                      document.querySelector(
                        wide
                          ? '[aria-label="확인 필요 목록"] tbody'
                          : 'ul[aria-label="확인 필요 목록"]',
                      ),
                    ) &&
                    (wide ||
                      !document.querySelector(
                        '[aria-label="확인 필요 목록"] tbody',
                      )),
                  { timeout: 10000, polling: 100 },
                  width >= 1280,
                )
                .catch(() => {
                  throw new Error(
                    `${state || "기본"} ${width} ${scheme}: 확인 필요가 ${width >= 1280 ? "표" : "카드"} 꼴이 아님`,
                  )
                })
            out.push({ state, width, scheme, ...(await judge(page)) })
            if (SHOTS)
              await page.screenshot({
                path: join(
                  SHOTS,
                  `${state || "default"}-${scheme}-${width}.png`,
                ),
                fullPage: true,
              })
          }
      expect(out).toHaveLength(SCHEMES.length * WIDTHS.length * STATES.length)
      expect(
        out.filter((r) => r.overflow || r.axe.length || r.render.length),
      ).toEqual([])
      // 많음: 한 쪽 20줄 · 쪽 넘김 / 긴 문자열: 말줄임
      await frame(page, 1280, "light")
      await page.goto(`${srv.base}/layout-preview/collect/checks?state=many`, {
        waitUntil: "networkidle0",
      })
      expect(await rowsOf(page)).toHaveLength(20)
      expect(
        await page.$(
          'nav[aria-label="확인 필요 쪽"] a[href="/collect?checks=2"]',
        ),
      ).toBeTruthy()
    },
  )
  it(
    "실행 목록 상태 견본(기본 · 빈 · 로딩 · 오류 · 많음 · 긴 문자열 · 조회자) × 3폭 × 밝게 · 어둡게: 가로 스크롤 0 · axe 0 · checkRender 0",
    { timeout: 300000 },
    async () => {
      const page = await fresh()
      const out = []
      for (const scheme of SCHEMES)
        for (const width of WIDTHS)
          for (const state of RUN_STATES) {
            await frame(page, width, scheme)
            await page.goto(
              `${srv.base}/layout-preview/collect/runs${state ? `?state=${state}` : ""}`,
              { waitUntil: "networkidle0" },
            )
            expect(
              await runsShown(page, state),
              `${state} ${width} ${scheme}`,
            ).toEqual({ title: true, notError: true, state: true })
            out.push({ state, width, scheme, ...(await judge(page)) })
            if (SHOTS)
              await page.screenshot({
                path: join(
                  SHOTS,
                  `runs-${state || "default"}-${scheme}-${width}.png`,
                ),
                fullPage: true,
              })
          }
      expect(out).toHaveLength(
        SCHEMES.length * WIDTHS.length * RUN_STATES.length,
      )
      expect(
        out.filter((r) => r.overflow || r.axe.length || r.render.length),
      ).toEqual([])
      // 조회자: 바꾸는 동작은 비활성 · 내려받기는 그대로 · 「지금 수집」 주요 단추 없음.
      // 머리 보조 동작은 둘까지 보이고 나머지는 「더보기」 메뉴(kriedombu-ui 머리 규칙 — 시안 B와 같은 순서)
      await frame(page, 1280, "light")
      await page.goto(
        `${srv.base}/layout-preview/collect/runs?state=forbidden`,
        {
          waitUntil: "networkidle0",
        },
      )
      const visible = await page.$$eval("main button", (bs) =>
        bs.map((b) => ({ t: b.textContent?.trim(), off: b.disabled })),
      )
      for (const t of ["지금 수집", "기간 다시 수집"])
        expect(visible.find((b) => b.t === t)?.off, t).toBe(true)
      for (const b of await page.$$("main button"))
        if ((await b.evaluate((x) => x.textContent?.trim())) === "더보기") {
          await b.click()
          break
        }
      await page.waitForSelector('[role="menuitem"]')
      const items = await page.$$eval('[role="menuitem"]', (ms) =>
        ms.map((m) => ({
          t: m.textContent?.trim(),
          off: m.getAttribute("aria-disabled") === "true",
        })),
      )
      expect(items).toEqual([
        { t: "처음부터 다시 받기", off: true },
        { t: "내려받기", off: false },
      ])
    },
  )
  it(
    "작업 상세 서랍 상태 견본(끝내 실패 · 기다림 · 재시도 대기 · 많음 · 긴 문자열 · 확인함 · 없음 · 오류 · 조회자) × 3폭 × 밝게 · 어둡게",
    { timeout: 300000 },
    async () => {
      const page = await fresh()
      const JOBS = /** @type {[string, string, string][]} */ ([
        ["fail", "", "연결 정보가 거절되었습니다"],
        ["empty", "", "아직 받은 페이지가 없습니다"],
        ["running", "", "재시도 대기"],
        ["many", "", "41쪽"],
        ["long", "", "위탁 판매 채널 묶음"],
        ["acked", "", "김운영 ·"],
        ["notfound", "", "작업을 찾을 수 없습니다"],
        ["error", "", "작업 상세를 불러오지 못했습니다"],
        ["fail", "forbidden", "관리자만 할 수 있습니다"],
      ])
      const out = []
      for (const scheme of SCHEMES)
        for (const width of WIDTHS)
          for (const [job, state, expectText] of JOBS) {
            await frame(page, width, scheme)
            await page.goto(
              `${srv.base}/layout-preview/collect/runs?job=${job}${state ? `&state=${state}` : ""}`,
              { waitUntil: "networkidle0" },
            )
            await page.waitForSelector('[role="dialog"]')
            const text = await page.$eval(
              '[role="dialog"]',
              (d) => /** @type {HTMLElement} */ (d).innerText,
            )
            expect(
              text.includes(expectText),
              `${job} ${state} ${width} ${scheme}`,
            ).toBe(true)
            out.push({ job, state, width, scheme, ...(await judge(page)) })
            if (SHOTS)
              await page.screenshot({
                path: join(
                  SHOTS,
                  `job-${job}${state ? `-${state}` : ""}-${scheme}-${width}.png`,
                ),
              })
          }
      expect(out).toHaveLength(SCHEMES.length * WIDTHS.length * JOBS.length)
      expect(
        out.filter((r) => r.overflow || r.axe.length || r.render.length),
      ).toEqual([])
    },
  )

  it(
    "사건 줄 쪽 상태 견본(기본 · 빈 · 로딩 · 없음 · 오류 · 많음 · 긴 문자열 · 조회자) × 3폭 × 밝게 · 어둡게: 추적 칸 아홉",
    { timeout: 300000 },
    async () => {
      const page = await fresh()
      const EV = /** @type {[string, string][]} */ ([
        ["", "끝내 실패"],
        ["empty", "아직 일어난 일이 없습니다"],
        ["loading", "사건 줄"],
        ["notfound", "작업을 찾을 수 없습니다"],
        ["error", "사건 줄을 불러오지 못했습니다"],
        ["many", "사건 137개"],
        ["long", "retry-after-reconnect"],
        ["forbidden", "관리자만 할 수 있습니다"],
      ])
      const out = []
      for (const scheme of SCHEMES)
        for (const width of WIDTHS)
          for (const [state, expectText] of EV) {
            await frame(page, width, scheme)
            await page.goto(
              `${srv.base}/layout-preview/collect/events${state ? `?state=${state}` : ""}`,
              { waitUntil: "networkidle0" },
            )
            const text = await page.evaluate(() => document.body.innerText)
            expect(
              text.includes(expectText),
              `${state} ${width} ${scheme}`,
            ).toBe(true)
            expect(text.includes("잠시 문제가 생겼습니다")).toBe(false)
            out.push({ state, width, scheme, ...(await judge(page)) })
            if (SHOTS)
              await page.screenshot({
                path: join(
                  SHOTS,
                  `events-${state || "default"}-${scheme}-${width}.png`,
                ),
                fullPage: true,
              })
          }
      expect(out).toHaveLength(SCHEMES.length * WIDTHS.length * EV.length)
      expect(
        out.filter((r) => r.overflow || r.axe.length || r.render.length),
      ).toEqual([])
      // 추적 칸 아홉(명세 SC-4) — 열 머리 그대로
      await frame(page, 1280, "light")
      await page.goto(`${srv.base}/layout-preview/collect/events`, {
        waitUntil: "networkidle0",
      })
      expect(
        await page.$$eval('[aria-label="사건"] thead th', (ths) =>
          ths.map((t) => t.textContent?.trim()),
        ),
      ).toEqual([
        "발생 시각",
        "사건",
        "요청 ID",
        "고객사",
        "작업 ID",
        "임대 번호",
        "오류 유형",
        "재시도",
        "복구 시각",
      ])
    },
  )
})
