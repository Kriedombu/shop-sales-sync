// 뒤 순서 12-E AI 질문 · 승인형 에이전트 — 빌드한 앱의 실제 화면(시험 T-86 · T-88 · T-81 화면 몫)
// - T-86: 모의 모드 띠 「모의 응답 — 실제 AI를 부르지 않습니다」 · 키를 넣어 띄워도 쪽 · 응답 어디에도 키가 없음 · 실행 줄 mode=mock · 토큰 0
// - T-88: 에이전트 기록 목록 → 한 건 서랍(질문 → 모델 왕복 → 도구 → 답 · 제안 → 결정 → 실행 시간줄) · 다른 고객사의 실행 주소는
//   「기록을 찾을 수 없습니다」(목록 · /agent/<ID> 넘김 모두) · 조회자는 서랍을 보지만 승인 · 거절은 비활성 + 「관리자만 할 수 있습니다」
// - T-81 화면 몫: 급증 캠페인을 묻고 → 제안 카드 → 승인 확인 창 「승인하고 실행」 → 카드 결과 글 · 매체 예산 = 제안 금액(HTTP로 읽음)
// 모의 매체는 이 앱의 /mock 경로(MOCK_BASE_URL = 이 서버) · 급증 줄은 매체 G 캠페인 G1-01에 넣고 끝에 되돌림(test/db/agent-approve.test.mjs와 같은 꼴)
import { caseBudget } from "./budget.mjs"
import { createHash } from "node:crypto"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { accountId, q } from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { press, pressAction } from "./press.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const URL_B = env.DATABASE_URL_B
const PORT = 3960
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
// 실행마다 새로 만든 가짜 키 — 모의 모드라 쓰이지 않고, 브라우저에 가면 안 된다(T-86)
const FAKE_KEY = `sk-ant-e2e-${createHash("sha256").update(`${Math.random()}`).digest("hex")}`
const CAMPAIGN = "G1-01"
const addDays = (/** @type {string} */ d, /** @type {number} */ n) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000)
    .toISOString()
    .slice(0, 10)
const kstToday = () =>
  new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
let g1 = ""
let yesterday = ""
/** @type {Record<string, unknown>[]} */ let saved = []

async function clean() {
  for (const url of [URL_A, URL_B])
    await q(
      url,
      "DELETE FROM agent_run; DELETE FROM mock.budget; DELETE FROM mock.budget_request; DELETE FROM operator_action WHERE kind LIKE 'agent.%'",
    )
}

beforeAll(async () => {
  await clean()
  g1 = await accountId(URL_A, "b1", "ad-g")
  yesterday = addDays(kstToday(), -1)
  saved = await q(
    URL_A,
    `SELECT * FROM daily_group_total WHERE account_id = $1::uuid AND group_kind = 'campaign' AND group_key = $2
       AND business_day BETWEEN $3::date - 7 AND $3::date`,
    [g1, CAMPAIGN, yesterday],
  )
  await q(
    URL_A,
    `DELETE FROM daily_group_total WHERE account_id = $1::uuid AND group_kind = 'campaign' AND group_key = $2
       AND business_day BETWEEN $3::date - 7 AND $3::date`,
    [g1, CAMPAIGN, yesterday],
  )
  for (let i = 7; i >= 0; i--)
    await q(
      URL_A,
      `INSERT INTO daily_group_total (account_id, business_day, group_kind, group_key, group_name, status, amount_won, item_count)
       VALUES ($1::uuid, $2::date, 'campaign', $3, '시험 캠페인', 'normal', $4, 1)`,
      [g1, addDays(yesterday, -i), CAMPAIGN, i === 0 ? 90000 : 30000],
    )
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: {
      MOCK_ADMIN_KEY: ADMIN_KEY,
      MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
      ANTHROPIC_API_KEY: FAKE_KEY,
    },
  })
  browser = await puppeteer.launch({ headless: true })
})

afterAll(async () => {
  await browser?.close()
  await srv?.stop()
  await q(
    URL_A,
    `DELETE FROM daily_group_total WHERE account_id = $1::uuid AND group_kind = 'campaign' AND group_key = $2
       AND business_day BETWEEN $3::date - 7 AND $3::date`,
    [g1, CAMPAIGN, yesterday],
  )
  for (const r of saved)
    await q(
      URL_A,
      `INSERT INTO daily_group_total SELECT * FROM jsonb_populate_record(NULL::daily_group_total, $1::jsonb)`,
      [JSON.stringify(r)],
    )
  await clean()
})

async function loggedIn(/** @type {string} */ account) {
  const page = await openPage(await browser.createBrowserContext())
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0" }),
    page.click(loginButton(account)),
  ])
  return page
}

/** 글이 보일 때까지(고정 시간 기다림 없음) — 못 보면 그때 화면 글을 함께 냄 */
async function waitText(
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string} */ t,
  timeout = 30000,
) {
  try {
    await page.waitForFunction(
      (x) => document.body.innerText.includes(x),
      { timeout },
      t,
    )
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText)
    throw new Error(`「${t}」이 보이지 않음 — 화면: ${body.slice(0, 1500)}`, {
      cause: e,
    })
  }
}

/** 매체 예산(모의 매체가 적어 둔 값 — 앱은 HTTP로만 읽고, 시험만 mock 표를 읽는다) */
async function mediaBudget() {
  const [r] = await q(
    URL_A,
    `SELECT b.amount_won FROM mock.budget b JOIN source_credential c ON c.client_id = b.client_id
     WHERE c.account_id = $1::uuid AND b.campaign_id = $2`,
    [g1, CAMPAIGN],
  )
  return r ? Number(r.amount_won) : null
}

/** 실행 기록을 여는 주소 둘(쿼리 · 쪽) */
const otherRunPaths = (/** @type {string} */ id) => [
  `/agent?run=${id}`,
  `/agent/${id}`,
]

describe("T-86 모의 모드 · 키가 브라우저로 가지 않음", () => {
  it("T-86 모의 띠 · 질문 → 답 · 근거 표 · 응답 어디에도 키 없음 · 실행 줄 mode=mock · 토큰 0", async () => {
    const page = await loggedIn("demo-a")
    /** @type {string[]} */ const leaks = []
    page.on("response", async (res) => {
      try {
        const body = await res.text()
        if (body.includes(FAKE_KEY)) leaks.push(res.url())
      } catch {
        // 본문이 없는 응답(넘김 등)
      }
    })
    await pressAction(page, "질문하기")
    await waitText(page, "모의 응답 — 실제 AI를 부르지 않습니다")
    await press(page, "지난 7일 광고비는?", '[role="dialog"]')
    await waitText(page, "쓴 지표 · 기간 · 조건")
    expect(
      await page.evaluate(() =>
        Boolean(document.querySelector('[aria-label="근거 표"]')),
      ),
    ).toBe(true)
    const html = await page.content()
    expect(html.includes(FAKE_KEY)).toBe(false)
    expect(leaks).toEqual([])
    const runs = await q(
      URL_A,
      "SELECT mode::text AS mode, status::text AS status, input_tokens, output_tokens FROM agent_run",
    )
    expect(runs).toEqual([
      { mode: "mock", status: "done", input_tokens: 0, output_tokens: 0 },
    ])
    await page.browserContext().close()
  })
})

describe("T-81 화면 몫 · T-88 기록", () => {
  /** @type {string} */ let runId = ""

  it("급증을 묻고 → 제안 카드 → 승인 확인 창 → 카드 결과 글 · 매체 예산 = 제안 금액", async () => {
    const page = await loggedIn("demo-a")
    await pressAction(page, "질문하기")
    await press(page, "광고비가 급증한 캠페인이 있습니까?", '[role="dialog"]')
    await waitText(page, "일 예산을")
    const [p] = await q(
      URL_A,
      "SELECT run_id::text AS run_id, current_won, proposed_won FROM agent_proposal WHERE campaign_id = $1 AND status = 'pending'",
      [CAMPAIGN],
    )
    expect(p).toBeTruthy()
    runId = p.run_id
    await press(page, "승인", '[role="dialog"]')
    await waitText(page, "예산을 바꾸시겠습니까?")
    await press(page, "승인하고 실행", '[role="alertdialog"], [role="dialog"]')
    await waitText(page, "승인했습니다. 매체 예산을")
    expect(await mediaBudget()).toBe(Number(p.proposed_won))
    const [after] = await q(
      URL_A,
      "SELECT status::text AS s FROM agent_proposal WHERE run_id = $1::uuid AND campaign_id = $2",
      [runId, CAMPAIGN],
    )
    expect(after.s).toBe("executed")
    await page.browserContext().close()
  })

  it("T-88 목록 → 한 건 서랍: 질문 → 모델 왕복 → 도구 → 답 · 제안 → 결정 → 실행이 시간 순서로", async () => {
    const page = await loggedIn("demo-a")
    await page.goto(`${srv.base}/agent`, { waitUntil: "networkidle0" })
    await waitText(page, "광고비가 급증한 캠페인이 있습니까?")
    await page.goto(`${srv.base}/agent/${runId}`, {
      waitUntil: "networkidle0",
    })
    expect(new URL(page.url()).searchParams.get("run")).toBe(runId)
    await waitText(page, "매체 요청 ID")
    // 시간줄 항목 제목(굵은 글)만 — 서랍 머리의 「실행 ID」 · 상태 「답함」 같은 글에 낱말이 먼저 걸리지 않게
    const order = await page.evaluate(() => {
      const titles = [
        ...(document
          .querySelector('[role="dialog"]')
          ?.querySelectorAll("strong") ?? []),
      ].map((s) => s.textContent?.trim() ?? "")
      return [
        "질문",
        "모델 왕복 1",
        "급증 찾기",
        "답",
        "제안",
        "결정",
        "실행",
      ].map((w) => titles.indexOf(w))
    })
    expect(order.every((i) => i >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    await page.browserContext().close()
  })

  it(
    "T-88 다른 고객사의 실행 주소 → 「기록을 찾을 수 없습니다」(있는지 알리지 않음)",
    caseBudget(otherRunPaths("").length),
    async () => {
      const [b] = await q(
        URL_B,
        `INSERT INTO agent_run (conversation_id, operator_id, mode, question, request_id, started_at, status, finished_at)
       VALUES (gen_random_uuid(), 'demo-b', 'mock', '다른 고객사 질문', 'e2e-b', clock_timestamp(), 'done', clock_timestamp())
       RETURNING id::text AS id`,
      )
      const page = await loggedIn("demo-a")
      for (const path of otherRunPaths(b.id)) {
        await page.goto(`${srv.base}${path}`, { waitUntil: "networkidle0" })
        await waitText(page, "기록을 찾을 수 없습니다")
        expect(
          await page.evaluate(() =>
            document.body.innerText.includes("다른 고객사 질문"),
          ),
        ).toBe(false)
      }
      await page.browserContext().close()
    },
  )

  it("조회자: 기록 · 서랍은 봄 · 대기 제안의 승인 · 거절은 비활성 + 「관리자만 할 수 있습니다」", async () => {
    // 대기 제안 하나(같은 캠페인 실행됨 뒤라 새로 만듦 — 앱 경로 그대로 관리자 화면에서)
    const admin = await loggedIn("demo-a")
    await pressAction(admin, "질문하기")
    await press(admin, "광고비가 급증한 캠페인이 있습니까?", '[role="dialog"]')
    await waitText(admin, "일 예산을")
    const [p] = await q(
      URL_A,
      "SELECT run_id::text AS run_id FROM agent_proposal WHERE campaign_id = $1 AND status = 'pending'",
      [CAMPAIGN],
    )
    await admin.browserContext().close()
    const page = await loggedIn("demo-a-viewer")
    await page.goto(`${srv.base}/agent?run=${p.run_id}`, {
      waitUntil: "networkidle0",
    })
    await waitText(page, "관리자만 할 수 있습니다")
    const disabled = await page.evaluate(() =>
      [...document.querySelectorAll('[role="dialog"] button')]
        .filter((b) => ["승인", "거절"].includes(b.textContent?.trim() ?? ""))
        .map(
          (b) =>
            /** @type {HTMLButtonElement} */ (b).disabled ||
            b.getAttribute("aria-disabled") === "true",
        ),
    )
    expect(disabled).toEqual([true, true])
    await page.browserContext().close()
  })
})
