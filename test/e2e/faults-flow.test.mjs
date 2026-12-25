// 먼저 순서 8(8-J) 사고 스위치 → 다음 수집 → 끝내 실패 알림 — 판정 표 L7 · L10 · 시험 T-43 · REQ-10 · REQ-33(T-65의 화면 · 실제 수집 몫)
// - 화면에서 켠 사고(모의몰 P × F03 페이지 중간 실패 — 화면 스위치는 한 번 나는 꼴)가 다음 「지금 수집」에 나고, 요청 안 재시도로
//   넘어가도 사건 줄에 그 오류 유형(http_5xx)이 남음 · 다른 곳 · 다른 고객사(B)의 수집에는 없음(T-43 · REQ-10)
// - 재시도를 다 쓰면 끝내 실패 → 알림 한 건 · 알림함 · 모의 수신함(웹훅)에 한 번(REQ-33 · L10)
// - 같은 작업을 다시 돌려 또 끝내 실패해도 알림 · 웹훅이 겹치지 않음(REQ-33 「겹쳐 보내지 않음」)
// 끝내 실패까지 가려면 사고가 계속 나야 해서 관리 주소로 「sticky」(요청 안 재시도 셋 모두 실패)를 매번 켠다(화면 스위치에는 없는 꼴) ·
// 재시도 간격(1 · 5 · 30 · 120분)은 기다리지 않고 DB에서 「시도 4번 · 지금 다시」로 당긴다 — 재시도 규칙 자체는 test/db/queue.test.mjs가 본다 ·
// 한 계정만 돌게 연결 상세의 「지금 수집」(그 연결 하나)을 쓴다(다른 계정이 켠 사고를 먼저 가져가지 않게)
import { createHash } from "node:crypto"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { MAX_ATTEMPTS } from "../../lib/collect/config.mjs"
import { q, resetQueue, resetSettings, until } from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { press } from "./press.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const URL_B = env.DATABASE_URL_B
const PORT = 3956
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
const LONG = { timeout: 300000 }

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
/** 모의 수신함 받는 주소(it 1에서 만듦) */
let hook = ""

beforeAll(async () => {
  for (const url of [URL_A, URL_B]) {
    await resetQueue(url)
    await resetSettings(url)
    await q(url, "DELETE FROM mock.inbox")
  }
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
  for (const url of [URL_A, URL_B]) {
    await resetQueue(url) // 다음 파일이 빈 큐 · 꺼진 사고를 전제로 함
    await resetSettings(url)
    await q(url, "DELETE FROM mock.inbox")
  }
})

/** 로그인한 새 창 @param {string} account */
async function pageFor(account) {
  const page = await openPage(await browser.createBrowserContext())
  await page.setViewport({ width: 1280, height: 900 })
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

/** 「깨웠다」 수(누른 동작이 서버에 닿았는지 견줌) @param {string} url */
const triggers = async (url) =>
  (await q(url, "SELECT count(*)::int AS n FROM trigger_log"))[0].n

/**
 * 누른 뒤 큐가 가라앉을 때까지 — 「깨웠다」가 before보다 늘고, 기다림 · 받는 중 · 때가 된 재시도 대기가 0
 * (늘었는지 보지 않으면 앞 실행이 이미 가라앉아 있어 누르자마자 통과한다)
 * @param {string} url @param {number} before
 */
async function settled(url, before) {
  /** @type {unknown} */
  let last = null
  try {
    await until(
      async () => {
        const [r] = await q(
          url,
          `SELECT (SELECT count(*)::int FROM trigger_log) AS t,
             (SELECT count(*)::int FROM collect_job WHERE status IN ('queued', 'running')
                OR (status = 'retry_wait' AND next_run_at <= clock_timestamp())) AS open`,
        )
        last = r
        return r.t > before && r.open === 0 ? true : null
      },
      { timeoutMs: 120000, what: "수집이 가라앉음" },
    )
  } catch (e) {
    const jobs = await q(
      url,
      "SELECT status::text, attempts, next_run_at > clock_timestamp() AS later, kind::text FROM collect_job ORDER BY created_at",
    )
    throw new Error(
      `가라앉지 않음 — 깨웠다 앞 ${before} · 마지막 ${JSON.stringify(last)} · 작업 ${JSON.stringify(jobs)}`,
      { cause: e },
    )
  }
}

/** 곳별 작업 상태 · 오류 유형 @param {string} url */
const jobsBySource = (url) =>
  q(
    url,
    `SELECT a.source_code AS src, j.id::text, j.status::text AS st, j.attempts, j.last_error_type AS err
     FROM collect_job j JOIN source_account a ON a.id = j.account_id ORDER BY a.source_code, a.brand_id`,
  )

/** 사건 줄의 오류 유형 → 곳 @param {string} url */
const errorEvents = (url) =>
  q(
    url,
    `SELECT DISTINCT a.source_code AS src, e.error_type AS err FROM job_event e
     JOIN collect_job j ON j.id = e.job_id JOIN source_account a ON a.id = j.account_id
     WHERE e.error_type IS NOT NULL ORDER BY 1, 2`,
  )

/** 끝내 실패 알림(작업 → 줄 수) */
const finalNotes = async () =>
  Object.fromEntries(
    (
      await q(
        URL_A,
        "SELECT subject->>'job' AS job, count(*)::int AS n FROM notification WHERE kind = 'job_failed_final' GROUP BY 1",
      )
    ).map((r) => [r.job, r.n]),
  )

/** 웹훅이 모두 보내질 때까지 → 모의 수신함 받은 수 */
async function inboxAfterSend() {
  await until(
    async () => {
      const [r] = await q(
        URL_A,
        "SELECT count(*) FILTER (WHERE status <> 'sent')::int AS left FROM webhook_delivery",
      )
      return r.left === 0 ? true : null
    },
    { timeoutMs: 60000, what: "웹훅 보냄" },
  )
  const r = await fetch(hook, { headers: { Accept: "application/json" } })
  expect(r.status).toBe(200)
  return /** @type {{ items: unknown[] }} */ (await r.json()).items.length
}

/** 관리 주소로 모의몰 P × F03 sticky를 켬(고객사 A — 켤 때마다 세 번 남) */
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

/** 연결 상세의 「지금 수집」(그 연결 하나) → 큐가 가라앉을 때까지 @param {import("puppeteer").Page} page @param {string} account */
async function collectOne(page, account) {
  await page.goto(`${srv.base}/connections/${account}`, {
    waitUntil: "networkidle0",
  })
  const before = await triggers(URL_A)
  await press(page, "지금 수집", "main")
  await settled(URL_A, before)
}

/** 모의몰 P의 재시도 대기 작업을 「시도 4번 · 지금 다시」로(재시도 간격을 기다리지 않음) */
const lastTry = () =>
  q(
    URL_A,
    `UPDATE collect_job SET attempts = $1, next_run_at = clock_timestamp()
     WHERE status = 'retry_wait' AND account_id IN (SELECT id FROM source_account WHERE source_code = 'mall-p')`,
    [MAX_ATTEMPTS - 1],
  )

describe("사고 스위치 → 다음 수집 → 끝내 실패 알림 (8-J · L7 · L10)", () => {
  it(
    "T-43 · REQ-10 화면에서 켠 사고가 다음 수집에 나고 사건 줄에 그 오류 유형 · 다른 곳 · 다른 고객사에는 없음",
    LONG,
    async () => {
      const a = await pageFor("demo-a")
      // 웹훅 받는 곳(다음 시험의 L10 몫)
      await a.goto(`${srv.base}/settings/notify`, { waitUntil: "networkidle0" })
      await press(a, "모의 수신함 만들기")
      await seeText(a, "모의 수신함을 만들고 웹훅을 켰습니다")
      hook = (await q(URL_A, "SELECT url FROM webhook_endpoint"))[0].url

      await a.goto(`${srv.base}/collect/faults`, { waitUntil: "networkidle0" })
      await a.evaluate(() =>
        /** @type {HTMLElement} */ (
          document.querySelector(
            '[aria-label="모의몰 P — F03 페이지 중간 실패"]',
          )
        ).click(),
      )
      await seeText(
        a,
        "켰습니다. 사고를 정한 횟수만큼 내면 꺼지고, 내지 못해도 30분 뒤 자동으로 꺼집니다.",
      )

      await a.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      const beforeA = await triggers(URL_A)
      await press(a, "지금 수집")
      await settled(URL_A, beforeA)
      // 실행 목록의 「옛 판」 칸(F08 · D-038)
      await a.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      await seeText(a, "옛 판")
      // 한 번 나는 사고라 요청 안 재시도로 넘어가 모두 정상 — 그래도 사건 줄에는 모의몰 P의 http_5xx 하나
      const jobs = await jobsBySource(URL_A)
      expect(jobs.filter((j) => j.st !== "done")).toEqual([])
      expect(await errorEvents(URL_A)).toEqual([
        { src: "mall-p", err: "http_5xx" },
      ])
      const [hit] = await q(
        URL_A,
        "SELECT job_id::text AS id FROM job_event WHERE error_type = 'http_5xx'",
      )
      await a.goto(`${srv.base}/collect/jobs/${hit.id}`, {
        waitUntil: "networkidle0",
      })
      await seeText(a, "http_5xx")
      // 넘어간 오류는 문장으로(F03 · D-038 — 기록만 있고 화면에 문장이 없던 꼴)
      await seeText(a, "서버 오류를 다시 시도해 넘어갔습니다")
      // 켠 사고는 한 번 쓰였음(모의 서버 기록)
      expect(
        await q(
          URL_A,
          "SELECT source_code, fault, fired FROM mock.fault WHERE fault = 'fail_page'",
        ),
      ).toEqual([{ source_code: "mall-p", fault: "fail_page", fired: 1 }])

      // 고객사 B: 같은 「지금 수집」인데 사고 없음
      const b = await pageFor("demo-b")
      await b.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      const beforeB = await triggers(URL_B)
      await press(b, "지금 수집")
      await settled(URL_B, beforeB)
      const bJobs = await jobsBySource(URL_B)
      expect(bJobs.length).toBeGreaterThan(0)
      expect(bJobs.filter((j) => j.st !== "done")).toEqual([])
      expect(await errorEvents(URL_B)).toEqual([])
      for (const pg of [a, b]) await pg.browserContext().close()
    },
  )

  it(
    "REQ-33 · L10 재시도를 다 쓰면 끝내 실패 → 알림 한 건 · 알림함 · 모의 수신함 한 번 · 다시 돌려 또 끝내 실패해도 겹치지 않음",
    LONG,
    async () => {
      expect(hook).not.toBe("")
      const [acc] = await q(
        URL_A,
        "SELECT id::text FROM source_account WHERE source_code = 'mall-p' ORDER BY brand_id LIMIT 1",
      )
      const a = await pageFor("demo-a")
      // 첫 시도: 실패 → 재시도 대기
      await sticky()
      await collectOne(a, acc.id)
      const [first] = await q(
        URL_A,
        "SELECT id::text, status::text AS st, attempts FROM collect_job WHERE account_id = $1::uuid ORDER BY created_at DESC LIMIT 1",
        [acc.id],
      )
      expect(first).toMatchObject({ st: "retry_wait", attempts: 1 })
      // 재시도 대기의 해결 안내는 「다시 돌리기」를 권하지 않음(REQ-36 · D-038)
      await a.goto(`${srv.base}/collect?job=${first.id}`, {
        waitUntil: "networkidle0",
      })
      await seeText(a, "곳의 서버가 응답하지 못했습니다")
      await seeText(a, "자동으로 다시 시도합니다")
      // 마지막 시도: 끝내 실패 → 알림 한 건 · 웹훅 한 번
      await lastTry()
      await sticky()
      await collectOne(a, acc.id)
      const final = async () =>
        (
          await q(
            URL_A,
            "SELECT status::text AS st, attempts FROM collect_job WHERE id = $1::uuid",
            [first.id],
          )
        )[0]
      expect(await final()).toEqual({
        st: "failed_final",
        attempts: MAX_ATTEMPTS,
      })
      expect(await finalNotes()).toEqual({ [first.id]: 1 })
      const sent = await inboxAfterSend()
      expect(sent).toBe(1)
      // 알림함: 그 알림이 보이고 옆 메뉴에 안 읽은 수
      await a.goto(`${srv.base}/notifications`, { waitUntil: "networkidle0" })
      await seeText(a, "수집 끝내 실패 — 모의몰 P")
      await seeText(a, "알림 1")

      // 같은 작업을 다시 돌림 → 또 실패 → 끝내 실패까지 → 알림 · 웹훅 그대로
      await sticky()
      await a.goto(`${srv.base}/collect?job=${first.id}`, {
        waitUntil: "networkidle0",
      })
      await seeText(a, "끝내 실패했으면 다시 돌리기를 누르십시오")
      await press(a, "다시 돌리기")
      await seeText(a, "다시 돌리기를 시작했습니다")
      await until(
        async () => ((await final()).st === "retry_wait" ? true : null),
        { timeoutMs: 120000, what: "다시 돌린 작업이 또 실패" },
      )
      await lastTry()
      await sticky()
      await collectOne(a, acc.id)
      expect(await final()).toEqual({
        st: "failed_final",
        attempts: MAX_ATTEMPTS,
      })
      expect(await finalNotes()).toEqual({ [first.id]: 1 })
      expect(await inboxAfterSend()).toBe(sent)
      await a.browserContext().close()
    },
  )
})
