// 먼저 순서 8(8-I) 수집 로그 · 사건 줄 내려받기 — 판정 표 L8(결정 8-5 ① · REQ-21 · T-53의 수집 몫)
// - 주소: 세션 없으면 401 · 틀린 기간(E31 — 시작 > 끝 · 앞날 · 92일 넘음 · 꼴) 400 · 모르는/다른 고객사 작업 404 — 기록 0건
// - CSV · 엑셀: 머리 칸 · 파일 이름 · BOM · 줄 수 = DB(실행 요약 · 작업마다) · 기록 export 한 줄(표 · 꼴 · 기간 · 줄 수)
// - 조회자도 받음 · 다른 고객사 세션은 자기 DB만(A의 실행 ID 0건)
// - 화면: SC-3 「내려받기」 창(작업마다 한 줄) → 받은 파일 = 같은 주소 · SC-4.1 사건 줄 「내려받기 › CSV」 → 파일 줄 = 화면 표 줄
import { mkdir, readdir, readFile, rm } from "node:fs/promises"
import { join } from "node:path"
import puppeteer from "puppeteer"
import { readSheet } from "read-excel-file/node"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { addDays, kstDay } from "../../lib/collect/time.mjs"
import { parseCsv } from "../../lib/settings/sheet"
import { q, resetQueue, until } from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { press } from "./press.mjs"
import { login, loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3954
const TMP = join(import.meta.dirname, "../../.test-tmp/export-runs-e2e")
const TODAY = kstDay(Date.now())
const WEEK = `from=${addDays(TODAY, -6)}&to=${TODAY}`

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
/** @type {Record<string, string>} */ const cookie = {}
/** 사건이 가장 많은 작업(A) — 사건 줄 한 쪽(50줄) 안이라 화면 표 줄 = 파일 줄 */
let JOB = ""

beforeAll(async () => {
  await resetQueue(URL_A)
  await q(URL_A, "DELETE FROM operator_action WHERE kind = 'export'")
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    // 지금 수집이 모의 곳을 HTTP로 부름(같은 앱의 /mock/*)
    extraEnv: { MOCK_BASE_URL: `http://127.0.0.1:${PORT}` },
  })
  for (const a of ["demo-a", "demo-a-viewer", "demo-b"]) {
    const r = await login(srv.base, a)
    if (!r.cookie) throw new Error(`${a} 로그인 실패`)
    cookie[a] = r.cookie.value
  }
  browser = await puppeteer.launch({ headless: true })
  await rm(TMP, { recursive: true, force: true })
  await mkdir(TMP, { recursive: true })
  // 실행 하나를 실제로 돌림(지금 수집) → 큐가 빌 때까지
  const page = await pageFor("demo-a", join(TMP, "setup"))
  await page.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
  await press(page, "지금 수집")
  await until(
    async () => {
      const [r] = await q(
        URL_A,
        "SELECT count(*)::int AS n, count(*) FILTER (WHERE status IN ('queued', 'running'))::int AS open FROM collect_job",
      )
      return r.n > 0 && r.open === 0 ? true : null
    },
    { timeoutMs: 240000, what: "지금 수집 끝" },
  )
  await page.browserContext().close()
  const [j] = await q(
    URL_A,
    "SELECT job_id::text AS id FROM job_event GROUP BY job_id HAVING count(*) <= 50 ORDER BY count(*) DESC, job_id LIMIT 1",
  )
  JOB = j.id
}, 300000)

afterAll(async () => {
  await browser?.close()
  srv?.stop()
  await q(URL_A, "DELETE FROM operator_action WHERE kind = 'export'")
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함
})

/** @param {string} path @param {string} [account] */
const get = (path, account) =>
  fetch(`${srv.base}${path}`, {
    headers: account ? { Cookie: `__Host-sid=${cookie[account]}` } : {},
  })
/** 내려받기 기록(최근 것부터) */
const exports = () =>
  q(
    URL_A,
    "SELECT detail FROM operator_action WHERE kind = 'export' ORDER BY occurred_at DESC, id DESC",
  )
/** @param {ArrayBuffer | Uint8Array} b */
const csvOf = (b) => parseCsv(new TextDecoder().decode(b))
/** 이 주에 든 실행 · 사람 행동 줄 수(실행 요약 = 둘을 합친 시간 줄) */
async function weekCounts() {
  const [r] = await q(
    URL_A,
    `SELECT (SELECT count(*)::int FROM trigger_log WHERE (received_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN $1::date AND $2::date) AS runs,
            (SELECT count(*)::int FROM collect_job j JOIN trigger_log t ON t.id = j.trigger_id
               WHERE (t.received_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN $1::date AND $2::date) AS jobs`,
    [addDays(TODAY, -6), TODAY],
  )
  return r
}

describe("수집 로그 · 사건 줄 내려받기 주소 (8-I)", () => {
  it("세션 없으면 401 · 틀린 요청 400 · 모르는/다른 고객사 작업 404 — 기록 0건", async () => {
    const before = (await exports()).length
    expect((await get(`/api/export/runs?format=csv&${WEEK}`)).status).toBe(401)
    for (const bad of [
      `/api/export/runs?format=csv&from=${TODAY}&to=${addDays(TODAY, -1)}`, // 시작 > 끝
      `/api/export/runs?format=csv&from=${TODAY}&to=${addDays(TODAY, 1)}`, // 앞날
      `/api/export/runs?format=csv&from=${addDays(TODAY, -92)}&to=${TODAY}`, // 93일
      `/api/export/runs?format=csv&from=2026-13-01&to=${TODAY}`, // 꼴
      `/api/export/runs?format=pdf&${WEEK}`, // 형식
    ]) {
      const r = await get(bad, "demo-a")
      expect(r.status, bad).toBe(400)
      expect((await r.json()).code).toBe("INVALID")
    }
    for (const [job, who] of [
      ["00000000-0000-4000-8000-000000000000", "demo-a"],
      ["x' or 1=1", "demo-a"],
      [JOB, "demo-b"], // A의 작업을 B 세션으로
    ]) {
      const r = await get(
        `/api/export/events?format=csv&job=${encodeURIComponent(job)}`,
        who,
      )
      expect(r.status, `${who} ${job}`).toBe(404)
    }
    expect((await exports()).length).toBe(before)
  })

  it("CSV · 엑셀 — 머리 · 파일 이름 · BOM · 줄 수 = DB · 기록 한 줄씩", async () => {
    const want = await weekCounts()
    expect(want.runs).toBeGreaterThan(0)
    const sum = await get(`/api/export/runs?format=csv&${WEEK}`, "demo-a")
    expect(sum.status).toBe(200)
    expect(sum.headers.get("content-type")).toBe("text/csv; charset=utf-8")
    expect(sum.headers.get("content-disposition")).toBe(
      `attachment; filename="collect-runs-${addDays(TODAY, -6)}-${TODAY}.csv"`,
    )
    expect(sum.headers.get("cache-control")).toBe("no-store")
    const bytes = new Uint8Array(await sum.arrayBuffer())
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    const rows = csvOf(bytes)
    expect(rows[0].slice(0, 3)).toEqual(["시작(UTC)", "ID", "계기"])
    // 실행 줄(작업 칸이 참) 수 = DB 실행 수 · 사람 행동 줄은 작업 칸이 빔 · ID는 줄마다 하나
    expect(rows.slice(1).filter((r) => r[4] !== "").length).toBe(want.runs)
    expect(new Set(rows.slice(1).map((r) => r[1])).size).toBe(rows.length - 1)

    const jobs = await get(
      `/api/export/runs?format=xlsx&jobs=1&${WEEK}`,
      "demo-a",
    )
    expect(jobs.status).toBe(200)
    expect(jobs.headers.get("content-disposition")).toContain(
      `collect-runs-${addDays(TODAY, -6)}-${TODAY}.xlsx`,
    )
    const sheet = await readSheet(Buffer.from(await jobs.arrayBuffer()))
    expect(sheet[0].slice(0, 4)).toEqual([
      "실행 ID",
      "실행 시작(UTC)",
      "계기",
      "작업 ID",
    ])
    expect(sheet.length - 1).toBe(want.jobs)

    const ev = await get(`/api/export/events?format=csv&job=${JOB}`, "demo-a")
    expect(ev.status).toBe(200)
    expect(ev.headers.get("content-disposition")).toBe(
      `attachment; filename="collect-events-${JOB.slice(0, 8)}.csv"`,
    )
    const evRows = csvOf(await ev.arrayBuffer())
    const [{ n }] = await q(
      URL_A,
      "SELECT count(*)::int AS n FROM job_event WHERE job_id = $1::uuid",
      [JOB],
    )
    expect(evRows.length - 1).toBe(n)
    expect(new Set(evRows.slice(1).map((r) => `${r[2]}|${r[3]}`))).toEqual(
      new Set([`a|${JOB}`]),
    )

    const log = (await exports()).slice(0, 3).map((r) => r.detail)
    expect(log).toEqual([
      { table: "events", format: "csv", job: JOB, rows: n },
      expect.objectContaining({ table: "runs", format: "xlsx", jobs: true }),
      expect.objectContaining({
        table: "runs",
        format: "csv",
        jobs: false,
        from: addDays(TODAY, -6),
        to: TODAY,
      }),
    ])
  })

  it("조회자도 받음 · 다른 고객사 세션은 자기 DB만(A의 실행 ID 0건)", async () => {
    const v = await get(`/api/export/runs?format=csv&${WEEK}`, "demo-a-viewer")
    expect(v.status).toBe(200)
    const ids = new Set(
      (await q(URL_A, "SELECT id::text FROM trigger_log")).map((r) => r.id),
    )
    const b = await get(`/api/export/runs?format=csv&${WEEK}`, "demo-b")
    expect(b.status).toBe(200)
    const bIds = csvOf(await b.arrayBuffer())
      .slice(1)
      .map((r) => r[1])
    expect(bIds.filter((id) => ids.has(id))).toEqual([])
  })
})

/** 내려받기 폴더를 정한 새 창에 로그인 @param {string} account @param {string} dir */
async function pageFor(account, dir) {
  await mkdir(dir, { recursive: true })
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

/** 보이는 동작을 누르고, 없으면 「더보기」 메뉴에서 고름 @param {import("puppeteer").Page} page @param {string} name */
async function action(page, name) {
  const direct = await page.evaluate(
    (n) =>
      [...document.querySelectorAll("main button")].some(
        (b) => b.getClientRects().length > 0 && b.textContent?.trim() === n,
      ),
    name,
  )
  if (direct) return press(page, name, "main")
  await press(page, "더보기", "main")
  await page.locator(`::-p-aria([name="${name}"][role="menuitem"])`).click()
}

describe("화면에서 내려받기 (8-I)", () => {
  it(
    "SC-3 「내려받기」 창(작업마다 한 줄) → 받은 파일 줄 = DB 작업 수 · 조회자도",
    { timeout: 120000 },
    async () => {
      for (const account of ["demo-a", "demo-a-viewer"]) {
        const dir = join(TMP, `runs-${account}`)
        const page = await pageFor(account, dir)
        await page.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
        await action(page, "내려받기")
        await page.waitForSelector('[role="dialog"]')
        const box = await page.waitForSelector(
          '::-p-aria([name="작업마다 한 줄(끄면 실행 요약만)"])',
        )
        await box?.click()
        await press(page, "내려받기", '[role="dialog"]')
        const file = await fileIn(dir, /^collect-runs-.*\.csv$/)
        const rows = csvOf(await readFile(file))
        expect(rows[0][0]).toBe("실행 ID")
        expect(rows.length - 1).toBe((await weekCounts()).jobs)
        await page.waitForFunction(() =>
          document.body.innerText.includes("수집 로그를 내려받았습니다"),
        )
        await page.browserContext().close()
      }
    },
  )

  it(
    "SC-4.1 사건 줄 「내려받기 › CSV」 → 파일 줄 = 화면 표 줄",
    { timeout: 120000 },
    async () => {
      const dir = join(TMP, "events")
      const page = await pageFor("demo-a", dir)
      await page.goto(`${srv.base}/collect/jobs/${JOB}`, {
        waitUntil: "networkidle0",
      })
      const shown = await page.$$eval(
        "main table tbody tr",
        (trs) => trs.length,
      )
      expect(shown).toBeGreaterThan(0)
      await action(page, "내려받기")
      await page.locator('::-p-aria([name="CSV"][role="menuitem"])').click()
      const file = await fileIn(dir, /^collect-events-.*\.csv$/)
      const rows = csvOf(await readFile(file))
      expect(rows.length - 1).toBe(shown)
      await page.browserContext().close()
    },
  )
})
