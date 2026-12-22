// 뒤 순서 14-F SC-12 운영 지표 실제 화면(REQ-50 · 결정 D-049) — 견본 쪽 그림 판정은 metrics-previews.test.mjs
// - T-102: 모두 받은 뒤 모의몰 P에 사고(F03 sticky — 요청 안 재시도 셋 모두 실패)를 켜고 그 연결 하나를 끝내 실패까지 → 곳별 표의
//   모의몰 P 줄 실패율 · 걸린 시간이 DB에서 따로 센 값과 같고(걸린 시간은 이 시험이 JS로 이어 붙인 백분위 — 앱 SQL을 빌리지 않음),
//   다른 곳은 실패 0 · 「실패 n건 보기」가 수집 로그 실행 목록을 곳 · 끝내 실패만 · 기간으로 걸어 엶(그 작업이 든 실행 하나)
// - T-103: 실행 없는 기간 → 지표 칸 「–」 · 「이 기간에 수집 실행이 없습니다」 · 조회자도 같은 숫자 ·
//   지표를 읽지 못함(읽는 표 이름을 잠깐 바꿔 주입) → 지표 자리만 오류 · 기간 줄 그대로 · 서버 로그 한 줄 → 되돌리고 「다시 시도」로 숫자가 돌아옴
// 끝내 실패까지 가는 법은 faults-flow.test.mjs와 같음(관리 주소로 sticky · 재시도 간격은 DB에서 「시도 4번 · 지금 다시」로 당김)
import { createHash } from "node:crypto"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { COPY } from "../../app/copy"
import { pctOf, tookText } from "../../app/(app)/collect/metrics/format"
import { MAX_ATTEMPTS } from "../../lib/collect/config.mjs"
import { FAULT_SOURCES, faultSourceOf } from "../../lib/faults/catalog.mjs"
import {
  accountId,
  q,
  resetQueue,
  resetSettings,
  until,
} from "../collect-kit.mjs"
import { axeCheck } from "./axe.mjs"
import { openPage } from "./open-page.mjs"
import { press } from "./press.mjs"
import { checkPage } from "./render.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3964
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
const LONG = { timeout: 300000 }
const M = COPY.screens.metrics
const TABLE = `[aria-label="${M.sources.label}"] tbody tr`
const RUNS = '[aria-label="실행 목록"] tbody tr'
const WEEK = "/collect/metrics?range=7d"
const P_NAME = /** @type {{ name: string }} */ (faultSourceOf("mall-p")).name

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
/** 콘솔 오류 · 페이지 오류(모든 쪽) */
const errors = /** @type {string[]} */ ([])

beforeAll(async () => {
  await resetQueue(URL_A)
  await resetSettings(URL_A)
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: {
      MOCK_ADMIN_KEY: ADMIN_KEY,
      MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
    },
  })
  browser = await puppeteer.launch({ headless: true })
})

afterAll(async () => {
  await browser?.close()
  await srv?.stop()
  await resetQueue(URL_A) // 다음 파일이 빈 큐 · 꺼진 사고를 전제로 함
  await resetSettings(URL_A)
})

/** 로그인한 새 창 @param {string} account */
async function pageFor(account, width = 1280) {
  const page = await openPage(await browser.createBrowserContext())
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`${account} 콘솔 ${m.text()}`)
  })
  page.on("pageerror", (e) => errors.push(`${account} 페이지 ${e}`))
  await page.setViewport({ width, height: 900 })
  await page.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0" }),
    page.click(loginButton(account)),
  ])
  return page
}

/** 글이 보일 때까지 — 안 되면 그때 쪽 글을 남김 @param {import("puppeteer").Page} page @param {string} text */
async function seeText(page, text) {
  try {
    await page.waitForFunction(
      (t) => document.body.innerText.includes(t),
      { timeout: 15000 },
      text,
    )
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText)
    throw new Error(
      `안 보임: ${text} (${page.url()})\n${body.slice(0, 1500)}`,
      {
        cause: e,
      },
    )
  }
}

const triggers = async () =>
  (await q(URL_A, "SELECT count(*)::int AS n FROM trigger_log"))[0].n

/** 누른 뒤 큐가 가라앉을 때까지(faults-flow.test.mjs와 같은 판정) @param {number} before */
const settled = (before) =>
  until(
    async () => {
      const [r] = await q(
        URL_A,
        `SELECT (SELECT count(*)::int FROM trigger_log) AS t,
           (SELECT count(*)::int FROM collect_job WHERE status IN ('queued', 'running')
              OR (status = 'retry_wait' AND next_run_at <= clock_timestamp())) AS open`,
      )
      return r.t > before && r.open === 0 ? true : null
    },
    { timeoutMs: 120000, what: "수집이 가라앉음" },
  )

/** 관리 주소로 모의몰 P × F03 sticky(켤 때마다 세 번 남) */
async function sticky() {
  const r = await fetch(`${srv.base}/mock/_admin/faults`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ADMIN_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      tenant: "a",
      source: "mall-p",
      fault: "fail_page",
      on: true,
      param: "sticky",
    }),
  })
  expect(r.status, await r.clone().text()).toBe(200)
}

/** 연결 상세의 「지금 수집」(그 연결 하나) → 가라앉을 때까지 @param {import("puppeteer").Page} page @param {string} account */
async function collectOne(page, account) {
  await page.goto(`${srv.base}/connections/${account}`, {
    waitUntil: "networkidle0",
  })
  const before = await triggers()
  await press(page, "지금 수집", "main")
  await settled(before)
}

/** percentile_cont와 같은 이어 붙인 백분위(소수 첫째) — 앱 SQL을 빌리지 않고 이 시험이 셈 @param {number[]} xs @param {number} p */
function cont(xs, p) {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const at = p * (s.length - 1)
  const lo = Math.floor(at)
  const v = s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (at - lo)
  return Math.round(v * 10) / 10
}

/** 곳마다 끝난 작업(완료 · 끝내 실패) — 파일 받기 · 파일 곳은 뺌(D-049) */
async function expectedBySource() {
  const rows = await q(
    URL_A,
    `SELECT a.source_code AS src, j.status::text AS st,
       extract(epoch FROM j.finished_at - j.started_at)::float8 AS sec
     FROM collect_job j JOIN source_account a ON a.id = j.account_id
     JOIN source s ON s.code = a.source_code AND s.transport = 'api'
     WHERE j.kind <> 'file' AND j.status IN ('done', 'failed_final')`,
  )
  /** @type {Map<string, { jobs: number, failed: number, secs: number[] }>} */
  const by = new Map()
  for (const r of rows) {
    const c = by.get(r.src) ?? { jobs: 0, failed: 0, secs: [] }
    c.jobs++
    if (r.st === "failed_final") c.failed++
    c.secs.push(r.sec)
    by.set(r.src, c)
  }
  return by
}

/** 곳별 표의 줄 글 @param {import("puppeteer").Page} page */
const tableRows = (page) =>
  page.$$eval(TABLE, (rs) =>
    rs.map((r) => /** @type {HTMLElement} */ (r).innerText),
  )

/** 지표 칸 · 곳별 표 글(조회자 견줌용) @param {import("puppeteer").Page} page */
const numbersOf = async (page) => ({
  tiles: await page.$eval(
    `[aria-label="${M.tiles.label}"]`,
    (e) => /** @type {HTMLElement} */ (e).innerText,
  ),
  rows: await tableRows(page),
})

describe("SC-12 운영 지표 실제 화면 (14-F)", () => {
  it(
    "T-102 사고를 켜고 끝내 실패 → 모의몰 P 줄 실패율 · 걸린 시간 = 따로 센 값 · 다른 곳 실패 0 · 실패 링크 → 곳 · 끝내 실패만 · 기간으로 건 실행 목록",
    LONG,
    async () => {
      const a = await pageFor("demo-a")
      // 모두 받기(사고 없음)
      await a.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      const before = await triggers()
      await press(a, "지금 수집")
      await settled(before)
      const clean = await expectedBySource()
      expect(clean.get("mall-p")?.failed).toBe(0)

      // 모의몰 P 브랜드 하나를 끝내 실패까지
      const acc = await accountId(URL_A, "b1", "mall-p")
      await sticky()
      await collectOne(a, acc)
      await q(
        URL_A,
        "UPDATE collect_job SET attempts = $1, next_run_at = clock_timestamp() WHERE status = 'retry_wait' AND account_id = $2::uuid",
        [MAX_ATTEMPTS - 1, acc],
      )
      await sticky()
      await collectOne(a, acc)
      const [failedJob] = await q(
        URL_A,
        "SELECT id::text, trigger_id::text AS trig FROM collect_job WHERE status = 'failed_final'",
      )
      expect(failedJob).toBeDefined()

      const want = await expectedBySource()
      const p = /** @type {NonNullable<ReturnType<typeof want.get>>} */ (
        want.get("mall-p")
      )
      expect(p.failed).toBe(1)
      expect(p.jobs).toBe(
        /** @type {{ jobs: number }} */ (clean.get("mall-p")).jobs + 1,
      )

      await a.goto(`${srv.base}${WEEK}`, { waitUntil: "networkidle0" })
      const rows = await tableRows(a)
      // 곳별 표는 API 곳 모두 · 모두 받았으니 곳마다 끝난 작업이 있음
      expect(rows).toHaveLength(FAULT_SOURCES.length)
      expect(want.size).toBe(FAULT_SOURCES.length)
      for (const [src, c] of want) {
        const name = /** @type {{ name: string }} */ (faultSourceOf(src)).name
        const row = rows.find((r) => r.startsWith(name))
        expect(row, `${src} 줄`).toBeDefined()
        const pct = /** @type {string} */ (pctOf(c))
        expect(row).toContain(M.sources.rateCell(pct, c.failed, c.jobs))
        expect(row).toContain(tookText(cont(c.secs, 0.5)))
        expect(row).toContain(tookText(cont(c.secs, 0.95)))
        if (src !== "mall-p") expect(c.failed, src).toBe(0)
      }
      // 마지막 상태: 모의몰 P는 끝내 실패(SC-2 규칙 — 계정마다 가장 최근 작업 중 가장 나쁜 것)
      expect(rows.find((r) => r.startsWith(P_NAME))).toContain(
        COPY.screens.sales.states.failed,
      )
      // 지표 칸 합계 = 곳 합
      const all = [...want.values()].reduce(
        (s, c) => ({ jobs: s.jobs + c.jobs, failed: s.failed + c.failed }),
        { jobs: 0, failed: 0 },
      )
      await seeText(a, M.tiles.rateHint(all.failed, all.jobs))
      // 그림 판정(실제 데이터 — 견본은 metrics-previews)
      expect(
        await a.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0)
      expect((await axeCheck(a)).left).toEqual([])
      expect((await checkPage(a)).violations).toEqual([])

      // 곳 줄의 실패 링크 → 실행 목록(곳 · 끝내 실패만 · 기간)
      const pct = /** @type {string} */ (pctOf(p))
      const link = M.sources.rateCell(pct, p.failed, p.jobs)
      await Promise.all([
        a.waitForNavigation({ waitUntil: "networkidle0" }),
        a.evaluate((t) => {
          const el = [...document.querySelectorAll("a")].find(
            (x) => x.textContent?.trim() === t,
          )
          if (!el) throw new Error(`링크 없음 ${t}`)
          el.click()
        }, link),
      ])
      const url = new URL(a.url())
      expect(url.pathname).toBe("/collect")
      expect(url.searchParams.get("source")).toBe("mall-p")
      expect(url.searchParams.get("failed")).toBe("1")
      expect(url.searchParams.get("from")).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      await seeText(a, P_NAME)
      await seeText(a, COPY.screens.collect.table.linked.failed)
      // 그 작업이 든 실행 하나만
      expect(await a.$$eval(RUNS, (t) => t.length)).toBe(1)
      const runIds = await q(
        URL_A,
        "SELECT DISTINCT trigger_id::text AS t FROM collect_job WHERE status = 'failed_final'",
      )
      expect(runIds).toEqual([{ t: failedJob.trig }])
      // 「거르기 풀기」 → 모든 실행
      await Promise.all([
        a.waitForNavigation({ waitUntil: "networkidle0" }),
        a.evaluate((t) => {
          const el = [...document.querySelectorAll("a")].find(
            (x) => x.textContent?.trim() === t,
          )
          el?.click()
        }, COPY.screens.collect.table.clear),
      ])
      expect(new URL(a.url()).searchParams.get("source")).toBeNull()
      expect(await a.$$eval(RUNS, (t) => t.length)).toBe(await triggers())
      await a.browserContext().close()
    },
  )

  it(
    "T-103 실행 없는 기간 「–」 · 조회자도 같은 숫자 · 읽지 못하면 지표 자리만 오류 → 「다시 시도」로 돌아옴",
    LONG,
    async () => {
      // 앞 시험이 쌓은 실행이 있어야 함(조회자 견줌)
      expect(await triggers()).toBeGreaterThan(0)
      const a = await pageFor("demo-a")
      const v = await pageFor("demo-a-viewer")

      // 실행 없는 기간(지난해 한 주)
      await a.goto(
        `${srv.base}/collect/metrics?from=2025-12-01&to=2025-12-07`,
        {
          waitUntil: "networkidle0",
        },
      )
      await seeText(a, M.none)
      const tiles = await a.$eval(
        `[aria-label="${M.tiles.label}"]`,
        (e) => /** @type {HTMLElement} */ (e).innerText,
      )
      expect(tiles).toContain(M.dash)
      expect(tiles).toContain(M.tiles.noJobs)
      expect(await a.$$(TABLE)).toHaveLength(0)

      // 조회자: 같은 기간 · 같은 숫자
      await a.goto(`${srv.base}${WEEK}`, { waitUntil: "networkidle0" })
      await v.goto(`${srv.base}${WEEK}`, { waitUntil: "networkidle0" })
      const mine = await numbersOf(a)
      expect(mine.rows.length).toBeGreaterThan(0)
      expect(await numbersOf(v)).toEqual(mine)

      // 읽지 못함 — 지표가 읽는 표 이름을 잠깐 바꿈(이 파일 안에서만 · 끝에 꼭 되돌림)
      const logBefore = srv.stderr().length
      await q(URL_A, "ALTER TABLE collect_job RENAME TO collect_job_hidden")
      try {
        await a.goto(`${srv.base}${WEEK}`, { waitUntil: "networkidle0" })
        await seeText(a, M.loadError)
        // 기간 줄은 그대로 · 지표 칸 · 표는 없음
        await seeText(a, M.presets["7d"])
        expect(await a.$$(`[aria-label="${M.tiles.label}"]`)).toHaveLength(0)
        expect(await a.$$(TABLE)).toHaveLength(0)
        expect(srv.stderr().slice(logBefore)).toMatch(/운영 지표 읽기 실패 \S+/)
      } finally {
        await q(URL_A, "ALTER TABLE collect_job_hidden RENAME TO collect_job")
      }
      await press(a, "다시 시도")
      await a.waitForSelector(TABLE, { timeout: 15000 })
      expect(await numbersOf(a)).toEqual(mine)

      for (const pg of [a, v]) await pg.browserContext().close()
      // 서버가 처리한 읽기 실패 말고는 콘솔 · 페이지 오류 0
      expect(errors).toEqual([])
    },
  )
})
