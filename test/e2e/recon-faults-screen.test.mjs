// 대조 사고 F15 · F17 · F18 · F19 · F21 — 빌드한 앱의 실제 화면(시험 T-91 · T-94 화면 몫 · 명세 exceptions 사고 표 · 협업 G-2)
// F16 · F20은 recon-screen 시험이 처리 · 이어 붙이기 흐름까지 본다. 여기서는 사고마다 그 꼴이 화면(목록 · 한 건 서랍)에 보이는지:
// - F15 입금 빠뜨림 → 「입금 없음」 · F17 묶어서 → 「맞음(묶음)」 · 정산서 둘 · F18 늦게 → 「맞음 · 늦음」
// - F19 두 번 → 정산서 건 「맞음」 · 입금 건 하나 「중복 입금」 · F21 정산서 정정 → 「금액 다름」 · 처리한 뒤 또 정정 → 기록 「처리 뒤 바뀜」
// DB 쪽 금액 · 짝 단언은 test/db/recon.test.mjs T-91 · T-94 — 여기서는 화면이 그 건을 같은 꼴로 보여 주는지만 더한다.
// 서랍은 정산 번호를 보이지 않는다(명세 screens SC-11.1 — 곳 · 브랜드 · 정산 기간 · 금액 · 예정일 · 판) — 그 건인지는 지급액 · 받은 금액으로 본다(R-326)
// 같은 검증 실행의 다른 e2e 파일(recon-screen)도 오늘 조정 정산서를 만든다 — 번호(PA-…-n)를 박지 않고 켜기 전 마지막 번호 다음부터 센다
import { createHash } from "node:crypto"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { enqueue } from "../../lib/collect/queue.mjs"
import { runContext, runTenant } from "../../lib/collect/run.mjs"
import { kstDay } from "../../lib/collect/time.mjs"
import { resolveRecon } from "../../lib/recon/actions"
import {
  newDb,
  q,
  resetQueue,
  resetSettings,
  windowAgo,
} from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3966
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
const TODAY = kstDay(Date.now())
const PA_HEAD = `PA-${TODAY.slice(2).replaceAll("-", "")}-`
const DIALOG = '[role="dialog"]'
const LONG = { timeout: 300000 }

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
const db = newDb(URL_A, "sss-recon-faults-e2e")
const who = { db, operatorId: "demo-a", tenant: "a" }
let seq = 0
/** 이 파일이 켠 사고의 조정 정산서 번호(켠 차례) */
let base = 0
const PA = (/** @type {number} */ n) => `${PA_HEAD}${base + n}`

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
    requestId: `recon-faults-q-${++seq}`,
    accountIds: ids,
    window: windowAgo(62, -1),
  })
  for (let i = 0; i < 10; i++) {
    const out = await runTenant(
      runContext(db, "a", `recon-faults-run-${++seq}`, {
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

/** 대조 건 */
const cases = async () =>
  /** @type {{ id: string, case_key: string, status: string, match_kind: string | null, source_code: string,
   *   statement_refs: { settleId: string }[], txn_ids: string[], resolved_at: string | null,
   *   expected_won: string | null, received_won: string | null, received_on: string | null }[]} */ (
    await q(
      URL_A,
      `SELECT id::text AS id, case_key, status, match_kind, source_code, statement_refs, txn_ids,
        resolved_at::text AS resolved_at, expected_won::text AS expected_won, received_won::text AS received_won,
        received_on::text AS received_on FROM recon_case ORDER BY case_key`,
    )
  )

/** 화면의 원 금액 꼴(944,527원) @param {string | null} won */
const wonText = (won) => `${Number(won).toLocaleString("ko-KR")}원`

/** 정산 번호로 건 @param {string} settleId */
async function caseOf(settleId) {
  const c = (await cases()).find((x) =>
    x.statement_refs.some((r) => r.settleId === settleId),
  )
  if (!c) throw new Error(`건 없음 ${settleId}`)
  return c
}

/** 오늘 조정 정산서 번호 가운데 가장 큰 것(없으면 0) */
async function lastPa() {
  const rows = await q(
    URL_A,
    `SELECT cv.external_id AS id FROM current_version cv JOIN source_account a ON a.id = cv.account_id
     WHERE a.source_code = 'settle-p' AND cv.external_id LIKE $1`,
    [`${PA_HEAD}%`],
  )
  return Math.max(
    0,
    ...rows.map((r) => Number(String(r.id).slice(PA_HEAD.length))),
  )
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
  base = await lastPa()
  // 켠 차례대로 조정 정산서: +1 입금 빠뜨림 · +2 · +3 묶음 · +4 늦게 · +5 두 번
  for (const f of [
    "deposit_drop",
    "deposit_batch",
    "deposit_late",
    "deposit_double",
  ])
    await fault("bank-k", f)
  // 은행을 먼저 받아야(사고가 조정 정산서를 만듦) 정산서 P가 그것을 받는다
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

/** 로그인한 새 창 — 콘솔 오류 · 페이지 오류를 모음 */
async function loggedIn() {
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
    page.click(loginButton("demo-a")),
  ])
  return { page, problems }
}

/** 한 건 서랍을 주소로 열어 그 글들이 서랍 안에 보일 때까지 — 못 보면 서랍 글을 함께 냄
 * @param {import("puppeteer").Page} page @param {string} id @param {string[]} texts */
async function drawerShows(page, id, texts) {
  await page.goto(`${srv.base}/recon?tab=all&period=d90&case=${id}`, {
    waitUntil: "networkidle0",
  })
  try {
    await page.waitForFunction(
      (sel, xs) => {
        const d = document.querySelector(sel)
        const t = d instanceof HTMLElement ? d.innerText : ""
        return xs.every((x) => t.includes(x))
      },
      { timeout: 30000 },
      DIALOG,
      texts,
    )
  } catch (e) {
    const seen = await page.evaluate(
      (sel) =>
        document.querySelector(sel)?.textContent?.slice(0, 1500) ??
        "(서랍 없음)",
      DIALOG,
    )
    throw new Error(`서랍에 ${JSON.stringify(texts)}이 보이지 않음 — ${seen}`, {
      cause: e,
    })
  }
}

/** 「안 맞음」 탭 목록에 그 건 링크가 보이나 @param {import("puppeteer").Page} page @param {string} id */
async function listed(page, id) {
  await page.goto(`${srv.base}/recon?period=d90`, { waitUntil: "networkidle0" })
  return page
    .waitForSelector(`main a[href*="case=${id}"]`, {
      visible: true,
      timeout: 15000,
    })
    .then(
      () => true,
      () => false,
    )
}

describe("T-91 화면: 은행 사고 F15 · F17 · F18 · F19 → 목록 · 한 건 서랍에 그 꼴", () => {
  it(
    "F15 입금 빠뜨림 → 「입금 없음」 · 안 맞음 목록에 있음",
    LONG,
    async () => {
      const drop = await caseOf(PA(1))
      expect(drop.status).toBe("missing")
      const { page, problems } = await loggedIn()
      expect(await listed(page, drop.id)).toBe(true)
      await drawerShows(page, drop.id, [
        "입금 없음",
        wonText(drop.expected_won),
      ])
      expect(problems).toEqual([])
      await page.browserContext().close()
    },
  )

  it(
    "F17 묶어서 → 「맞음(묶음)」 · 서랍에 정산서 둘 · 안 맞음 목록에 없음",
    LONG,
    async () => {
      const batch = await caseOf(PA(2))
      expect([batch.status, batch.match_kind]).toEqual(["matched", "batch"])
      expect(batch.statement_refs.map((r) => r.settleId).sort()).toEqual(
        [PA(2), PA(3)].sort(),
      )
      const { page, problems } = await loggedIn()
      expect(await listed(page, batch.id)).toBe(false)
      await drawerShows(page, batch.id, [
        "맞음(묶음)",
        "정산서 2건",
        wonText(batch.expected_won),
      ])
      expect(problems).toEqual([])
      await page.browserContext().close()
    },
  )

  it(
    "F18 늦게 → 「맞음 · 늦음」 · 처리할 것 아님(안 맞음 목록에 없음)",
    LONG,
    async () => {
      const late = await caseOf(PA(4))
      expect(late.status).toBe("late")
      const { page, problems } = await loggedIn()
      expect(await listed(page, late.id)).toBe(false)
      await drawerShows(page, late.id, [
        "맞음 · 늦음",
        wonText(late.expected_won),
      ])
      expect(problems).toEqual([])
      await page.browserContext().close()
    },
  )

  it(
    "F19 두 번 → 정산서 건 「맞음」 · 남은 입금 하나는 「중복 입금」 건(안 맞음 목록에 있음)",
    LONG,
    async () => {
      const dbl = await caseOf(PA(5))
      expect([dbl.status, dbl.match_kind]).toEqual(["matched", "exact"])
      // 정산서 없는 입금 건은 곳이 비어 있다(source_code는 정산서의 곳 — lib/recon/rules.mjs) → 같은 금액 · 같은 날 입금으로 찾음
      const dup = (await cases()).filter(
        (c) =>
          c.status === "duplicate" &&
          c.received_won === dbl.received_won &&
          c.received_on === dbl.received_on,
      )
      expect(dup).toHaveLength(1)
      expect(dup[0].case_key).toMatch(/^T:/)
      const { page, problems } = await loggedIn()
      await drawerShows(page, dbl.id, ["맞음", wonText(dbl.expected_won)])
      expect(await listed(page, dup[0].id)).toBe(true)
      await drawerShows(page, dup[0].id, [
        "중복 입금",
        wonText(dup[0].received_won),
      ])
      expect(problems).toEqual([])
      await page.browserContext().close()
    },
  )
})

describe("T-94 화면: 정산서 정정 F21 → 금액 다름 · 처리한 뒤 또 정정되면 다시 열림 · 기록", () => {
  it(
    "정정 → 「금액 다름」 · 처리 → 또 정정 → 서랍 상태 「금액 다름」 · 기록 「처리 뒤 바뀜 — 다시 안 맞음」",
    LONG,
    async () => {
      const before = new Set(
        (await cases())
          .filter((c) => c.status === "amount_diff")
          .map((c) => c.case_key),
      )
      await fault("settle-p", "statement_revise")
      await collect(["settle-p"])
      const diff = (await cases()).filter(
        (c) =>
          c.status === "amount_diff" &&
          c.source_code === "settle-p" &&
          !before.has(c.case_key),
      )
      expect(diff.length).toBeGreaterThan(0)
      const target = diff[0]
      const { page, problems } = await loggedIn()
      expect(await listed(page, target.id)).toBe(true)
      await drawerShows(page, target.id, ["금액 다름"])
      expect(
        await resolveRecon(who, `recon-faults-f21-${Date.now()}`, {
          caseId: target.id,
          reason: "refund_deduct",
          note: "e2e 정정 확인",
        }),
      ).toMatchObject({ ok: true })
      await fault("settle-p", "statement_revise")
      await collect(["settle-p"])
      const now = (await cases()).find((c) => c.case_key === target.case_key)
      expect([now?.status, now?.resolved_at]).toEqual(["amount_diff", null])
      await drawerShows(page, /** @type {string} */ (now?.id), [
        "금액 다름",
        "처리 뒤 바뀜 — 다시 안 맞음",
      ])
      expect(problems).toEqual([])
      await page.browserContext().close()
    },
  )
})
