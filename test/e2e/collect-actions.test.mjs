// 먼저 순서 8(8-J) 수집 로그를 화면에서 다룸 — 판정 표 L1 · L2 · L5 · 시험 T-42 · T-40(화면 몫) · T-73 · T-76 · T-77 · T-78
// - 실행 하나 = 작업 둘(하나 정상 · 하나 끝내 실패) → 실행 목록 「일부만 성공」(T-76) · 소요 칸 = 마지막 작업 끝 − 받은 때(T-77)
// - 「실행 ID 복사」 · 「링크 복사」 · 「작업 ID 복사」 → 클립보드 = 그 ID · 링크는 같은 고객사에서만 그 실행이 보임(T-73)
// - 서랍 「확인함」 → 머리 띠 「끝내 실패 N건」에서 빠짐 · 사람 행동 줄(T-78 · L5)
// - 서랍 「다시 돌리기」 → 그 작업이 다시 돌아 정상 · 「깨웠다」 rerun · 기록(T-42 · L1) → 실행은 「정상」
// - 「기간 다시 수집」 창: 31일 넘음은 창 안 오류 · 작업 0건 · 맞는 기간 · 곳 하나 → 그 기간 · 그 곳만(T-40 · T-42 · L2)
// - 연결 목록 「데이터 늦음」: 반영 기준 날짜가 어제보다 앞인 연결만(T-76)
// 입력 검증의 Server Action 몫(시작 > 끝 · 앞날 · 꼴)은 test/e2e/auth.test.mjs D15 — 날짜 고르기가 그 값을 막아 화면으로는 못 보냄
import { caseBudget } from "./budget.mjs"
import { createHash } from "node:crypto"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { enqueue } from "../../lib/collect/queue.mjs"
import { runContext, runTenant } from "../../lib/collect/run.mjs"
import { addDays, kstDay, kstStart } from "../../lib/collect/time.mjs"
import { baseItems } from "../../lib/mock/data.mjs"
import {
  accountId,
  newDb,
  q,
  resetQueue,
  until,
  windowAgo,
} from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { press, pressAction } from "./press.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3955
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
const TODAY = kstDay(Date.now())
const db = newDb(URL_A, "sss-e2e-collect-actions")
const LONG = { timeout: 180000 }

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
/** 실행 하나(작업 둘) · 정상 작업 · 끝내 실패 작업 */
const run = { trigger: "", ok: "", failed: "" }

beforeAll(async () => {
  await resetQueue(URL_A)
  await q(
    URL_A,
    "DELETE FROM operator_action WHERE kind IN ('job.ack', 'job.rerun')",
  )
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: {
      MOCK_ADMIN_KEY: ADMIN_KEY,
      MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
    },
  })
  browser = await puppeteer.launch({ headless: true })
  // 실행 하나에 작업 둘 — 모의몰 P는 실제로 받고, 모의몰 O는 끝내 실패한 것으로 둔다(재시도를 다 쓴 상태)
  const p = await accountId(URL_A, "b1", "mall-p")
  const o = await accountId(URL_A, "b1", "mall-o")
  const r = await enqueue(db, {
    kind: "manual",
    requestId: `ca-${Math.random()}`,
    operatorId: "demo-a",
    accountIds: [p, o],
    window: windowAgo(3, 1),
  })
  run.trigger = r.triggerId
  const jobs = await q(
    URL_A,
    "SELECT id::text, account_id::text AS acc FROM collect_job WHERE trigger_id = $1::uuid",
    [r.triggerId],
  )
  run.ok = jobs.find((j) => j.acc === p).id
  run.failed = jobs.find((j) => j.acc === o).id
  await q(
    URL_A,
    `UPDATE collect_job SET status = 'failed_final', attempts = 5, last_error_type = 'http_5xx',
       started_at = clock_timestamp(), finished_at = clock_timestamp() WHERE id = $1::uuid`,
    [run.failed],
  )
  const out = await runTenant(
    runContext(db, "a", "ca-run", { baseUrl: srv.base, sleep: async () => {} }),
  )
  expect(out.done).toBe(1)
  // 소요가 「마지막 작업 끝 − 받은 때」인지 가리려면 두 작업의 끝이 달라야 한다(같은 순간이면 처음 끝 · 마지막 끝이 같아 0초)
  await q(
    URL_A,
    "UPDATE trigger_log SET received_at = clock_timestamp() - interval '10 minutes' WHERE id = $1::uuid",
    [run.trigger],
  )
  for (const [id, after] of [
    [run.ok, "3 minutes 12 seconds"],
    [run.failed, "1 minute 5 seconds"],
  ])
    await q(
      URL_A,
      `UPDATE collect_job j SET started_at = t.received_at, finished_at = t.received_at + $2::interval
       FROM trigger_log t WHERE t.id = j.trigger_id AND j.id = $1::uuid`,
      [id, after],
    )
}, 180000)

afterAll(async () => {
  await browser?.close()
  await srv?.stop()
  await q(
    URL_A,
    "DELETE FROM operator_action WHERE kind IN ('job.ack', 'job.rerun')",
  )
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함
  await db.$disconnect()
})

/** 로그인한 새 창(클립보드 읽기 허용) @param {"demo-a" | "demo-b"} account */
async function pageFor(account) {
  const ctx = await browser.createBrowserContext()
  await ctx.overridePermissions(srv.base, [
    "clipboard-read",
    "clipboard-write",
    "clipboard-sanitized-write",
  ])
  const page = await openPage(ctx)
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0" }),
    page.click(loginButton(account)),
  ])
  return page
}

/** @param {import("puppeteer").Page} page */
const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText())

/** 글이 쪽에 보일(see) · 사라질 때까지 — 안 되면 무엇을 기다렸는지와 그때 쪽 글을 남김 @param {import("puppeteer").Page} page @param {string} text */
async function waitText(page, text, see = true, timeout = 15000) {
  try {
    await page.waitForFunction(
      (t, want) => document.body.innerText.includes(t) === want,
      { timeout },
      text,
      see,
    )
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText)
    throw new Error(
      `${see ? "안 보임" : "안 사라짐"}: ${text} (${page.url()})\n${body.slice(0, 1500)}`,
      { cause: e },
    )
  }
}
/** @param {import("puppeteer").Page} page @param {string} text */
const seeText = (page, text) => waitText(page, text, true)
/** @param {import("puppeteer").Page} page @param {string} text */
const noText = (page, text) => waitText(page, text, false)

/** 실행 목록 표의 줄(머리 줄 빼고) — 칸 이름 → 글 @param {import("puppeteer").Page} page */
const tableRows = (page) =>
  page.evaluate(() => {
    const table = [...document.querySelectorAll("main table")].find((t) =>
      [...t.querySelectorAll("th")].some(
        (h) => h.textContent?.trim() === "소요",
      ),
    )
    if (!table) return null
    // 상태 칸 머리에는 칸 폭을 잡는 숨은 글(상태 이름 모두)이 붙어 있다 → 「상태」로
    const heads = [...table.querySelectorAll("thead th")].map((h) => {
      const t = h.textContent?.trim() ?? ""
      return t.startsWith("상태") ? "상태" : t
    })
    return [...table.querySelectorAll("tbody tr")].map((tr) =>
      Object.fromEntries(
        [...tr.querySelectorAll("th, td")].map((c, i) => [
          heads[i],
          c.textContent?.trim() ?? "",
        ]),
      ),
    )
  })

/** 실행 목록 화면과 같은 꼴(app/(app)/collect/job-view.ts tookText를 따로 씀 — 시험이 앱 글 함수를 믿지 않게) */
function tookText(/** @type {number} */ ms) {
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}초`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}분 ${s % 60}초`
  return `${Math.floor(m / 60)}시간 ${m % 60}분`
}

/** 이 실행의 소요(ms) — 받은 때부터 마지막 작업이 끝난 때까지(DB에서 따로 셈) */
async function runTook() {
  const [r] = await q(
    URL_A,
    `SELECT (extract(epoch FROM (max(j.finished_at) - t.received_at)) * 1000)::bigint AS ms
     FROM trigger_log t JOIN collect_job j ON j.trigger_id = t.id WHERE t.id = $1::uuid GROUP BY t.received_at`,
    [run.trigger],
  )
  return Number(r.ms)
}

/** 작업을 여는 주소 둘(서랍 · 쪽) */
const jobPaths = (/** @type {string} */ id) => [
  `/collect?job=${id}`,
  `/collect/jobs/${id}`,
]

describe("수집 로그를 화면에서 다룸 (8-J · L1 · L2 · L5)", () => {
  it(
    "T-76 일부만 성공 · T-77 소요 = 끝 − 시작 · T-73 실행 ID · 링크 복사 → 같은 고객사에서만 그 실행",
    caseBudget(jobPaths("").length),
    async () => {
      const page = await pageFor("demo-a")
      await page.goto(`${srv.base}/collect?q=${run.trigger}`, {
        waitUntil: "networkidle0",
      })
      const rows = await tableRows(page)
      expect(rows).toHaveLength(1)
      const row = /** @type {Record<string, string>[]} */ (rows)[0]
      expect(row["상태"]).toBe("일부만 성공")
      expect(row["작업"]).toBe("2")
      expect(row["소요"]).toBe(tookText(await runTook()))
      expect(row["소요"]).toBe("3분 12초")

      // 줄 메뉴 → 실행 ID 복사
      await page.click("main table tbody button[aria-haspopup]")
      await page
        .locator('::-p-aria([name="실행 ID 복사"][role="menuitem"])')
        .click()
      await seeText(page, "복사했습니다")
      expect(await clipboard(page)).toBe(run.trigger)
      await page.click("main table tbody button[aria-haspopup]")
      await page
        .locator('::-p-aria([name="링크 복사"][role="menuitem"])')
        .click()
      await until(
        async () => ((await clipboard(page)) !== run.trigger ? true : null),
        { timeoutMs: 5000, what: "링크 복사" },
      )
      const link = await clipboard(page)
      expect(link).toBe(`${srv.base}/collect?q=${run.trigger}`)

      // 같은 링크: A 다른 창에서는 그 실행 하나 · B 세션에서는 0줄
      const again = await pageFor("demo-a")
      await again.goto(link, { waitUntil: "networkidle0" })
      expect((await tableRows(again))?.map((r) => r["작업"])).toEqual(["2"])
      const b = await pageFor("demo-b")
      await b.goto(link, { waitUntil: "networkidle0" })
      // B는 자기 DB만 — A의 실행 줄이 없다(B가 수집한 적 없으면 「아직 수집한 적 없음」, 있으면 「맞는 실행 없음」)
      expect((await tableRows(b)) ?? []).toEqual([])
      const bText = await b.evaluate(() => document.body.innerText)
      expect(bText).not.toContain("일부만 성공")
      expect(bText).toMatch(
        /고른 조건에 맞는 실행이 없습니다|아직 수집한 적이 없습니다/,
      )

      // 서랍의 작업 ID 복사 → 그 작업 · B에서 같은 작업 주소는 「찾을 수 없음」
      await page.goto(`${srv.base}/collect?job=${run.failed}`, {
        waitUntil: "networkidle0",
      })
      await page.locator('::-p-aria([name="작업 ID 복사"])').click()
      await until(
        async () => ((await clipboard(page)) === run.failed ? true : null),
        { timeoutMs: 5000, what: "작업 ID 복사" },
      )
      for (const path of jobPaths(run.failed)) {
        await b.goto(`${srv.base}${path}`, { waitUntil: "networkidle0" })
        await seeText(b, "작업을 찾을 수 없습니다")
      }
      for (const p of [page, again, b]) await p.browserContext().close()
    },
  )

  it(
    "T-78 · L5 서랍 「확인함」 → 머리 띠 「끝내 실패」에서 빠짐 · 누가 · 사람 행동 줄 하나",
    LONG,
    async () => {
      const page = await pageFor("demo-a")
      await page.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      await seeText(page, "끝내 실패 1건 — 모의몰 O")
      await page.goto(`${srv.base}/collect?job=${run.failed}`, {
        waitUntil: "networkidle0",
      })
      await press(page, "확인함")
      await seeText(page, "확인함을 남겼습니다")
      await page.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      await noText(page, "끝내 실패 1건")
      expect(
        await q(
          URL_A,
          "SELECT operator_id, detail->>'jobId' AS job FROM operator_action WHERE kind = 'job.ack'",
        ),
      ).toEqual([{ operator_id: "demo-a", job: run.failed }])
      expect(
        await q(URL_A, "SELECT acked_by FROM collect_job WHERE id = $1::uuid", [
          run.failed,
        ]),
      ).toEqual([{ acked_by: "demo-a" }])
      // 사람 행동 줄로 보임
      await page.goto(`${srv.base}/collect?trigger=action`, {
        waitUntil: "networkidle0",
      })
      await seeText(page, "끝내 실패 확인함")
      await page.browserContext().close()
    },
  )

  it(
    "T-73 서랍 안 링크 「사건 줄 전체 보기」 → 그 작업의 사건 줄 화면에 머묾(서랍 닫기가 링크 이동을 덮지 않음 — R-328)",
    LONG,
    async () => {
      const page = await pageFor("demo-a")
      await page.goto(`${srv.base}/collect?job=${run.failed}`, {
        waitUntil: "networkidle0",
      })
      await page
        .locator('::-p-aria([name="사건 줄 전체 보기"][role="link"])')
        .click()
      const at = `/collect/jobs/${run.failed}`
      await page.waitForFunction(
        (p) => location.pathname === p,
        {
          timeout: 15000,
        },
        at,
      )
      // 늦게 끝난 닫기 이동이 수집 로그로 되돌리지 않는지 — 사건 줄 제목이 보이고 주소가 그대로
      await page.waitForFunction(
        () => document.querySelector("main h1")?.textContent === "사건 줄",
        { timeout: 15000 },
      )
      await new Promise((r) => setTimeout(r, 1500))
      expect(new URL(page.url()).pathname).toBe(at)
      await page.browserContext().close()
    },
  )

  it(
    "T-42 · L1 서랍 「다시 돌리기」 → 그 작업이 재시도 0으로 다시 돌아 정상 · 「깨웠다」 rerun · 기록 → 실행은 「정상」",
    LONG,
    async () => {
      const page = await pageFor("demo-a")
      await page.goto(`${srv.base}/collect?job=${run.failed}`, {
        waitUntil: "networkidle0",
      })
      await press(page, "다시 돌리기")
      await seeText(page, "다시 돌리기를 시작했습니다")
      await until(
        async () => {
          const [j] = await q(
            URL_A,
            "SELECT status::text AS st FROM collect_job WHERE id = $1::uuid",
            [run.failed],
          )
          return j.st === "done" ? true : null
        },
        { timeoutMs: 120000, what: "다시 돌린 작업이 끝남" },
      )
      expect(
        await q(
          URL_A,
          "SELECT kind::text, operator_id, enqueued FROM trigger_log WHERE kind = 'rerun'",
        ),
      ).toEqual([{ kind: "rerun", operator_id: "demo-a", enqueued: 1 }])
      expect(
        await q(
          URL_A,
          "SELECT detail->>'jobId' AS job FROM operator_action WHERE kind = 'job.rerun'",
        ),
      ).toEqual([{ job: run.failed }])
      const [raw] = await q(
        URL_A,
        "SELECT count(*)::int AS n FROM raw_record WHERE job_id = $1::uuid",
        [run.failed],
      )
      expect(raw.n).toBeGreaterThan(0)
      await page.goto(`${srv.base}/collect?q=${run.trigger}`, {
        waitUntil: "networkidle0",
      })
      const rows = /** @type {Record<string, string>[]} */ (
        await tableRows(page)
      )
      expect(rows.map((r) => r["상태"])).toEqual(["정상"])
      expect(rows[0]["소요"]).toBe(tookText(await runTook()))
      await page.browserContext().close()
    },
  )

  it(
    "T-40 · T-42 · L2 「기간 다시 수집」 창: 31일 넘음은 창 안 오류 · 0건 → 곳 하나 · 맞는 기간은 그 기간 · 그 곳만",
    LONG,
    async () => {
      const page = await pageFor("demo-a")
      await page.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      const jobs = async () =>
        (await q(URL_A, "SELECT count(*)::int AS n FROM collect_job"))[0].n
      const before = await jobs()
      await pressAction(page, "기간 다시 수집")
      const dialog = '[role="dialog"]'
      await page.waitForSelector(dialog)
      // 곳 하나: 모의몰 P
      await page.click(`${dialog} button[aria-haspopup="listbox"]`)
      await page.locator('::-p-aria([name="모의몰 P"][role="option"])').click()
      /** 날짜 고르기 창에 시작 · 종료를 쳐 넣고 적용 @param {string} from @param {string} to */
      const range = async (from, to) => {
        await press(page, "기간", dialog)
        const panel = '[data-slot="date-range-picker-panel"]'
        await page.waitForSelector(`${panel} [role="spinbutton"]`)
        const segs = await page.$$(`${panel} [role="spinbutton"]`)
        expect(segs.length).toBeGreaterThanOrEqual(6)
        const parts = [...from.split("-"), ...to.split("-")]
        for (const [i, v] of parts.entries()) {
          await segs[i].click()
          await page.keyboard.type(v)
        }
        await press(page, "적용", panel)
        await page.waitForSelector(panel, { hidden: true })
      }
      const from40 = addDays(TODAY, -40)
      await range(from40, addDays(TODAY, -1))
      await press(page, "다시 수집", dialog)
      await seeText(page, "한 번에 31일까지 다시 받을 수 있습니다")
      expect(await jobs()).toBe(before)

      const from = addDays(TODAY, -5)
      const to = addDays(TODAY, -3)
      await range(from, to)
      await press(page, "다시 수집", dialog)
      await seeText(page, "기간 다시 수집을 시작했습니다")
      const made = await q(
        URL_A,
        `SELECT a.source_code AS src, j.window_from AS f, j.window_to AS t
         FROM collect_job j JOIN source_account a ON a.id = j.account_id
         JOIN trigger_log g ON g.id = j.trigger_id WHERE g.kind = 'recollect'`,
      )
      expect(made.length).toBeGreaterThan(0)
      for (const m of made) {
        expect(m.src).toBe("mall-p")
        expect(new Date(m.f).getTime()).toBe(kstStart(from))
        expect(new Date(m.t).getTime()).toBe(kstStart(addDays(to, 1)))
      }
      const [all] = await q(
        URL_A,
        "SELECT count(*)::int AS n FROM source_account a JOIN source s ON s.code = a.source_code WHERE a.source_code = 'mall-p' AND a.paused_at IS NULL",
      )
      expect(made).toHaveLength(all.n)
      await page.browserContext().close()
    },
  )

  it(
    "T-74 「처음부터 다시 받기」(모의몰 P) → 60일 원본 외부 ID = 모의 서버가 만든 주문 번호 · 외부 ID마다 한 줄(중복 0)",
    LONG,
    async () => {
      const page = await pageFor("demo-a")
      await page.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      await pressAction(page, "처음부터 다시 받기")
      const dialog = '[role="alertdialog"], [role="dialog"]'
      await page.waitForSelector(dialog)
      await page.click(`:is(${dialog}) button[aria-haspopup="listbox"]`)
      await page.locator('::-p-aria([name="모의몰 P"][role="option"])').click()
      await press(page, "다시 받기", dialog)
      await seeText(page, "처음부터 다시 받기를 시작했습니다")
      await until(
        async () => {
          const [r] = await q(
            URL_A,
            `SELECT count(*)::int AS n, count(*) FILTER (WHERE j.status <> 'done')::int AS open
             FROM collect_job j JOIN trigger_log t ON t.id = j.trigger_id WHERE t.kind = 'resync'`,
          )
          return r.n > 0 && r.open === 0 ? true : null
        },
        { timeoutMs: 170000, what: "처음부터 다시 받기 끝" },
      )
      const accounts = await q(
        URL_A,
        "SELECT id::text, brand_id FROM source_account WHERE source_code = 'mall-p' ORDER BY brand_id",
      )
      expect(accounts.length).toBeGreaterThan(0)
      // 오늘은 지금 시각까지 생긴 건만이라 견주는 동안 늘 수 있다 → 어제까지(모의 서버가 주는 60일 = 오늘 − 59일부터)
      const from = addDays(TODAY, -59)
      const to = addDays(TODAY, -1)
      const days = []
      for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
      for (const a of accounts) {
        const want = days
          .flatMap((d) => baseItems("mall-p", "a", a.brand_id, d, Date.now()))
          .map((x) => String(x.order_no))
          .sort()
        const got = await q(
          URL_A,
          `SELECT external_id AS id FROM raw_record
           WHERE account_id = $1::uuid AND business_day BETWEEN $2::date AND $3::date ORDER BY 1`,
          [a.id, from, to],
        )
        expect(got.length, a.brand_id).toBe(want.length)
        expect(got.map((r) => r.id)).toEqual(want)
      }
      await page.browserContext().close()
    },
  )

  it(
    "T-76 연결 목록 「데이터 늦음」: 반영 기준 날짜가 어제보다 앞인 연결만",
    LONG,
    async () => {
      const late = await accountId(URL_A, "b2", "mall-c")
      const mark = (
        /** @type {string} */ where,
        /** @type {string} */ day,
        /** @type {unknown[]} */ args = [],
      ) =>
        q(
          URL_A,
          `UPDATE source_account SET watermark = jsonb_build_object('last_window_to', $1::text, 'last_success_at', now()::text) WHERE ${where}`,
          [day, ...args],
        )
      // 모든 API 연결은 어제까지 반영(정상) · 하나만 사흘 전까지(늦음)
      await mark(
        "source_code IN (SELECT code FROM source WHERE transport = 'api')",
        addDays(TODAY, -1),
      )
      await mark("id = $2::uuid", addDays(TODAY, -3), [late])
      const page = await pageFor("demo-a")
      await page.goto(`${srv.base}/connections?state=late`, {
        waitUntil: "networkidle0",
      })
      const links = await page.$$eval(
        "main table tbody a[href^='/connections/']",
        (as) => as.map((a) => a.getAttribute("href")),
      )
      expect(links).toEqual([`/connections/${late}`])
      await seeText(page, "데이터 늦음")
      await page.browserContext().close()
    },
  )
})
