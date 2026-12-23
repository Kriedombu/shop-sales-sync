// 뒤 순서 13-F 입금 대조 · 통장 연결 — 빌드한 앱의 실제 화면(시험 T-96 · T-98 화면 몫 · SC-6.7)
// - 사고 켬(모의은행 K F16 금액 다르게 · F20 표기 바꿈) → 은행 · 정산서 P 수집(작업이 끝날 때 다시 셈) → /recon 「안 맞음」에 그 꼴 →
//   한 건 서랍 → 처리(까닭 · 메모) → 「처리함」 · 사람 행동 기록 → 되돌리기(확인 창) → 다시 「안 맞음」
// - 입금 없음(F20) → 이어 붙이기(첫 후보 = 표기를 바꾼 입금) → 「맞음(사람)」 · 기록 → 떼기 → 다시 입금 없음
// - 조회자: 서랍은 보되 단추 자리에 「관리자만 할 수 있습니다」(주소 &step=resolve로 와도 처리 덩이 없음) · 다른 고객사 세션 → 「찾을 수 없습니다」
// - CSV 줄 = 화면 기간의 건 수(SQL) · 흐름 내내 콘솔 오류 · 페이지 오류 0 · 서랍을 연 화면 axe 0
// - SC-6.7: 은행 고르기 → 빠른조회 로그인(모의 곳이 새 비밀로 채움) → 인증 → 계좌 · 시작일 → 연결 → 연결 목록 · 다시 받는 작업 · 기록
// 수집은 이 시험 프로세스가 큐를 직접 돌린다(test/db/recon.test.mjs와 같은 꼴 · 모의 서버 = 이 앱의 /mock · 수집 화면 몫은 collect 시험)
import { createHash } from "node:crypto"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { enqueue } from "../../lib/collect/queue.mjs"
import { runContext, runTenant } from "../../lib/collect/run.mjs"
import { addDays, kstDay } from "../../lib/collect/time.mjs"
import {
  newDb,
  q,
  resetQueue,
  resetSettings,
  windowAgo,
} from "../collect-kit.mjs"
import { axeCheck } from "./axe.mjs"
import { openPage } from "./open-page.mjs"
import { press } from "./press.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3963
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
const TODAY = kstDay(Date.now())
const PA = (/** @type {number} */ n) =>
  `PA-${TODAY.slice(2).replaceAll("-", "")}-${n}`
const DIALOG = '[role="dialog"]'
const NOTE = "e2e 수수료 조정 확인"
const LONG = { timeout: 300000 }

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
const db = newDb(URL_A, "sss-recon-e2e")
let seq = 0

async function clean() {
  await resetQueue(URL_A)
  await resetSettings(URL_A)
  await q(URL_A, "DELETE FROM notification WHERE kind = 'recon_mismatch'")
}

/** 사고 손잡이(이 앱의 모의 관리 주소) */
async function fault(/** @type {string} */ source, /** @type {string} */ name) {
  const r = await fetch(`${srv.base}/mock/_admin/faults`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ADMIN_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tenant: "a", source, fault: name, on: true }),
  })
  expect(r.status, await r.clone().text()).toBe(200)
}

/** 곳들의 계정을 받는다(작업이 끝날 때마다 다시 셈) — 모두 끝(done) @param {string[]} sources */
async function collect(sources) {
  const ids = (
    await q(
      URL_A,
      "SELECT id::text AS id FROM source_account WHERE source_code = ANY($1::text[]) ORDER BY source_code, brand_id",
      [sources],
    )
  ).map((r) => /** @type {string} */ (r.id))
  const r = await enqueue(db, {
    kind: "manual",
    requestId: `recon-e2e-q-${++seq}`,
    accountIds: ids,
    window: windowAgo(62, -1),
  })
  for (let i = 0; i < 10; i++) {
    const out = await runTenant(
      runContext(db, "a", `recon-e2e-run-${++seq}`, {
        baseUrl: srv.base,
        sleep: async () => {},
        afterRun: false,
      }),
    )
    if (out.waiting === 0) break
  }
  const left = await q(
    URL_A,
    "SELECT count(*)::int AS n FROM collect_job WHERE id = ANY($1::uuid[]) AND status <> 'done'",
    [r.jobIds],
  )
  expect(left[0].n).toBe(0)
}

/** 정산 번호로 건 @param {string} settleId */
async function caseOf(settleId) {
  const [c] = await q(
    URL_A,
    `SELECT id::text AS id, case_key, status, match_kind, resolved_at::text AS resolved_at, txn_ids
     FROM recon_case WHERE statement_refs @> $1::jsonb`,
    [JSON.stringify([{ settleId }])],
  )
  if (!c) throw new Error(`건 없음 ${settleId}`)
  return c
}

/** 표기를 바꾼 입금(F20) */
async function relabeledTxn() {
  const [r] = await q(
    URL_A,
    `SELECT cv.external_id AS id FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
     JOIN source_account a ON a.id = cv.account_id
     WHERE a.source_code = 'bank-k' AND r.metrics->>'counterparty' = '주식회사 정산대행'`,
  )
  return /** @type {string} */ (r.id)
}

beforeAll(async () => {
  await clean()
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: {
      MOCK_ADMIN_KEY: ADMIN_KEY,
      MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
    },
  })
  browser = await puppeteer.launch({ headless: true })
  // 켠 차례대로 조정 정산서 PA-…-1(금액 다르게) · PA-…-2(표기 바꿈 → 입금 없음)
  await fault("bank-k", "deposit_short")
  await fault("bank-k", "deposit_relabel")
  await collect(["bank-k"])
  await collect(["settle-p"])
}, 300000)

afterAll(async () => {
  await browser?.close()
  await srv?.stop()
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함(파일 순서는 vitest가 정함)
  await clean()
  await db.$disconnect()
})

/** 로그인한 새 창 — 콘솔 오류 · 페이지 오류를 모음 @param {string} account */
async function loggedIn(account) {
  const page = await openPage(await browser.createBrowserContext())
  /** @type {string[]} */ const problems = []
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`콘솔: ${m.text()}`)
  })
  page.on("pageerror", (e) => problems.push(`페이지 오류: ${String(e)}`))
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0" }),
    page.click(loginButton(account)),
  ])
  return { page, problems }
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
    // 창 · 서랍 글을 먼저(목록 글이 길어 잘리면 창이 보이지 않음)
    const seen = await page.evaluate(() => ({
      url: location.pathname + location.search,
      dialogs: [
        ...document.querySelectorAll('[role="dialog"], [role="alertdialog"]'),
      ].map((d) => d.textContent?.slice(0, 1200)),
      body: document.body.innerText.slice(0, 600),
    }))
    throw new Error(
      `「${t}」이 보이지 않음 — ${JSON.stringify(seen, null, 1)}`,
      { cause: e },
    )
  }
}

const hasText = (
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string} */ t,
) => page.evaluate((x) => document.body.innerText.includes(x), t)

/** 서랍 안 단추 글 */
const drawerButtons = (/** @type {import("puppeteer").Page} */ page) =>
  page.evaluate(() =>
    [
      ...(document
        .querySelector('[role="dialog"]')
        ?.querySelectorAll("button") ?? []),
    ]
      .filter((b) => b.getClientRects().length > 0)
      .map((b) => b.textContent?.trim() ?? ""),
  )

describe("T-96 · T-98 화면: 사고 → 그 꼴 → 처리 · 되돌리기 · 이어 붙이기 · 떼기", () => {
  it(
    "금액 다름 → 서랍 → 처리 → 처리함 · 기록 → 되돌리기 → 다시 안 맞음 · 콘솔 0 · axe 0",
    LONG,
    async () => {
      const short = await caseOf(PA(1))
      expect([short.status, short.resolved_at]).toEqual(["amount_diff", null])
      const { page, problems } = await loggedIn("demo-a")
      await page.goto(`${srv.base}/recon`, { waitUntil: "networkidle0" })
      await waitText(page, "금액 다름")
      // 줄의 건 링크를 눌러 서랍(주소 ?case=)
      await page.click(`main a[href*="case=${short.id}"]`)
      await page.waitForFunction(
        (id) => new URL(location.href).searchParams.get("case") === id,
        {},
        short.id,
      )
      await waitText(page, "정산서 줄 비교")
      expect((await axeCheck(page)).left).toEqual([])
      await press(page, "처리", DIALOG)
      await waitText(page, "불일치 건 처리")
      expect(new URL(page.url()).searchParams.get("step")).toBe("resolve")
      // 빈 칸으로 누르면 두 칸 오류 · 변화 0
      await press(page, "처리함", DIALOG)
      await waitText(page, "까닭을 고르십시오")
      await waitText(page, "메모를 1 – 200자로 적으십시오")
      expect((await caseOf(PA(1))).resolved_at).toBeNull()
      await page.click(`${DIALOG} button[aria-haspopup="listbox"]`)
      await page
        .locator('::-p-aria([name="수수료 조정"][role="option"])')
        .click()
      await page.type(`${DIALOG} :is(input[type="text"], textarea)`, NOTE)
      await press(page, "처리함", DIALOG)
      await waitText(page, "처리했습니다")
      await waitText(page, `처리함 — 수수료 조정 · 「${NOTE}」`)
      const done = await caseOf(PA(1))
      expect(done.resolved_at).not.toBeNull()
      const [act] = await q(
        URL_A,
        "SELECT detail FROM operator_action WHERE kind = 'recon.resolve' ORDER BY occurred_at DESC LIMIT 1",
      )
      expect(act.detail).toMatchObject({
        caseKey: short.case_key,
        reason: "fee_adjust",
        note: NOTE,
      })
      // 되돌리기(가운데 확인 창)
      await press(page, "되돌리기", DIALOG)
      await waitText(page, "처리를 되돌리시겠습니까?")
      await press(page, "되돌리기", '[role="alertdialog"]')
      await waitText(page, "되돌렸습니다 — 다시 「불일치」에 있습니다")
      expect((await caseOf(PA(1))).resolved_at).toBeNull()
      // 알림 글은 바로 · 새로 읽은 건(단추 「처리」)은 서버 응답 뒤
      await page.waitForFunction(
        () =>
          [
            ...(document
              .querySelector('[role="dialog"]')
              ?.querySelectorAll("button") ?? []),
          ].some((b) => b.textContent?.trim() === "처리"),
        { timeout: 30000 },
      )
      expect(problems).toEqual([])
      await page.browserContext().close()
    },
  )

  it(
    "T-96 이어 붙이기 창의 「← 한 건으로 돌아가기」 → 서랍은 열린 채 그 건으로(서랍 안 링크가 서랍째 닫지 않음 — R-328)",
    LONG,
    async () => {
      const miss = await caseOf(PA(2))
      const { page } = await loggedIn("demo-a")
      await page.goto(`${srv.base}/recon?case=${miss.id}&step=link`, {
        waitUntil: "networkidle0",
      })
      await page
        .locator('::-p-aria([name="← 한 건으로 돌아가기"][role="link"])')
        .click()
      await page.waitForFunction(
        () => !new URL(location.href).searchParams.has("step"),
        { timeout: 15000 },
      )
      await new Promise((r) => setTimeout(r, 1500))
      const u = new URL(page.url())
      expect([u.pathname, u.searchParams.get("case")]).toEqual([
        "/recon",
        miss.id,
      ])
      await waitText(page, "이어진 입금이 없습니다")
      expect(await page.$('[role="dialog"]')).not.toBeNull()
      await page.browserContext().close()
    },
  )

  it(
    "입금 없음 → 이어 붙이기(첫 후보 = 표기를 바꾼 입금) → 맞음(사람) · 기록 → 떼기 → 다시 입금 없음",
    LONG,
    async () => {
      const miss = await caseOf(PA(2))
      expect(miss.status).toBe("missing")
      const txn = await relabeledTxn()
      const { page, problems } = await loggedIn("demo-a")
      await page.goto(`${srv.base}/recon?case=${miss.id}`, {
        waitUntil: "networkidle0",
      })
      await waitText(page, "이어진 입금이 없습니다")
      await press(page, "이어 붙이기", DIALOG)
      await waitText(page, "후보를 고르십시오")
      expect(new URL(page.url()).searchParams.get("step")).toBe("link")
      // 표기를 바꾼 입금 줄의 고르기 칸 — 서랍 폭에서는 목록 꼴(숨은 표의 칸 · 「전체 선택」은 건너뜀) · 진짜 마우스로 누름
      const box = await page.waitForFunction(
        () =>
          [
            ...document.querySelectorAll(
              '[role="dialog"] input[type="checkbox"]',
            ),
          ]
            .map((x) => /** @type {HTMLElement} */ (x.closest("label") ?? x))
            .find(
              (l) =>
                l.getClientRects().length > 0 &&
                (
                  l.querySelector("input")?.getAttribute("aria-label") ?? ""
                ).includes("주식회사 정산대행"),
            ),
        { timeout: 15000 },
      )
      await /** @type {import("puppeteer").ElementHandle<Element>} */ (
        box
      ).click()
      await waitText(page, "금액이 맞습니다")
      await press(
        page,
        "이어 붙이기",
        '[role="dialog"] footer, [role="dialog"]',
      )
      await waitText(page, "이어 붙였습니다 — 다시 셈했습니다")
      const linked = await caseOf(PA(2))
      expect([linked.status, linked.match_kind]).toEqual(["matched", "manual"])
      expect(linked.txn_ids).toContain(txn)
      const [act] = await q(
        URL_A,
        "SELECT count(*)::int AS n FROM operator_action WHERE kind = 'recon.link'",
      )
      expect(act.n).toBeGreaterThan(0)
      // 서랍은 합쳐진 건 — 사람 짝 줄 끝 「떼기」
      await waitText(page, "맞음(사람)")
      await press(page, "떼기", DIALOG)
      await waitText(page, "뗐습니다 — 다시 셈했습니다")
      const back = await caseOf(PA(2))
      expect(back.status).toBe("missing")
      expect(back.txn_ids).not.toContain(txn)
      expect(problems).toEqual([])
      await page.browserContext().close()
    },
  )

  it("조회자: 서랍은 봄 · 단추 자리 「관리자만 할 수 있습니다」 · &step=resolve로 와도 처리 덩이 없음", async () => {
    const short = await caseOf(PA(1))
    const { page, problems } = await loggedIn("demo-a-viewer")
    await page.goto(`${srv.base}/recon?case=${short.id}&step=resolve`, {
      waitUntil: "networkidle0",
    })
    await waitText(page, "정산서 줄 비교")
    await waitText(page, "관리자만 할 수 있습니다")
    expect(await hasText(page, "불일치 건 처리")).toBe(false)
    expect(
      (await drawerButtons(page)).filter((b) =>
        ["처리", "이어 붙이기", "되돌리기", "떼기"].includes(b),
      ),
    ).toEqual([])
    expect(problems).toEqual([])
    await page.browserContext().close()
  })

  it("다른 고객사 세션 → 「찾을 수 없습니다」(있는지 알리지 않음)", async () => {
    const short = await caseOf(PA(1))
    const { page } = await loggedIn("demo-b")
    await page.goto(`${srv.base}/recon?case=${short.id}`, {
      waitUntil: "networkidle0",
    })
    await waitText(page, "찾을 수 없습니다")
    expect(await hasText(page, PA(1))).toBe(false)
    await page.browserContext().close()
  })

  it("CSV 줄 = 그 기간 · 탭 「전체」의 건 수(SQL)", async () => {
    const { page } = await loggedIn("demo-a")
    await page.goto(`${srv.base}/recon`, { waitUntil: "networkidle0" })
    const from = addDays(TODAY, -89)
    const csv = await page.evaluate(
      async (f, t) =>
        (
          await fetch(
            `/api/export/recon?format=csv&from=${f}&to=${t}&status=all`,
          )
        ).text(),
      from,
      TODAY,
    )
    const rows = csv.replace(/^﻿/, "").trim().split(/\r?\n/)
    expect(rows[0]).toContain("건 ID")
    const [n] = await q(
      URL_A,
      "SELECT count(*)::int AS n FROM recon_case WHERE coalesce(pay_date, received_on) BETWEEN $1::date AND $2::date",
      [from, TODAY],
    )
    expect(rows.length - 1).toBe(n.n)
    await page.browserContext().close()
  })
})

describe("SC-6.7 통장 연결(실제 화면)", () => {
  it(
    "은행 고르기 → 로그인(새 비밀로 채움) → 인증 → 계좌 · 시작일 → 연결 → 연결 목록 · 다시 받는 작업 · 기록",
    LONG,
    async () => {
      const [bank] = await q(
        URL_A,
        "SELECT id::text AS id FROM source_account WHERE source_code = 'bank-k'",
      )
      await resetQueue(URL_A)
      const { page, problems } = await loggedIn("demo-a")
      await page.goto(`${srv.base}/connections/new/bank`, {
        waitUntil: "networkidle0",
      })
      await waitText(page, "모의 계정 · 시드 값으로 채움")
      await page.click('main a[href$="?step=auth"]')
      await waitText(page, "모의은행 K 빠른조회 로그인")
      // 열면 모의 곳이 새 비밀을 줌 — 「시드 값을 받는 중」이 사라지고 칸이 참
      await page.waitForFunction(
        () =>
          !document.body.innerText.includes("시드 값을 받는 중") &&
          [...document.querySelectorAll('[role="dialog"] input')].every(
            (x) => /** @type {HTMLInputElement} */ (x).value !== "",
          ),
        { timeout: 30000 },
      )
      await press(page, "인증", DIALOG)
      await waitText(page, "모의은행 K — 계좌 고르기")
      await waitText(page, "정산 받는 통장")
      await press(page, "연결", "main form")
      // 새 통장 줄이 맨 위에 보이게 종류 「은행 통장」으로 거른 목록(시안 W13 통장 줄)
      await page.waitForFunction(() => location.pathname === "/connections", {
        timeout: 30000,
      })
      expect(new URL(page.url()).searchParams.get("kind")).toBe("bank")
      await waitText(page, "모의은행 K · 고객사 전체")
      const jobs = await q(
        URL_A,
        "SELECT kind::text AS kind, status::text AS status FROM collect_job WHERE account_id = $1::uuid",
        [bank.id],
      )
      // 연결은 다시 받는 작업을 넣고 바로 돌린다(runAfter) — 기다림 · 받는 중 · 끝 어느 것이든 작업은 하나
      expect(jobs).toHaveLength(1)
      expect(jobs[0].kind).toBe("recollect")
      expect(["queued", "running", "done"]).toContain(jobs[0].status)
      const [act] = await q(
        URL_A,
        "SELECT detail FROM operator_action WHERE kind = 'source.connect' ORDER BY occurred_at DESC LIMIT 1",
      )
      expect(act.detail).toMatchObject({ accountId: bank.id })
      expect(JSON.stringify(act.detail)).not.toMatch(/secret/i)
      expect(problems).toEqual([])
      await page.browserContext().close()
    },
  )
})
