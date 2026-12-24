// 배포 뒤 확인(D2 · D4 · D6)을 로컬 빌드에서 먼저 — 재현 기록 R-073
// 2026-12-21 첫 배포 확인에서 로컬 시험이 보지 않던 것 둘이 운영에서 나왔다:
// - 첫 화면 콘솔 오류 「Failed to load resource: 404」 — 앱 아이콘이 없어 브라우저가 /favicon.ico를 찾다 404(app/icon.svg로 고침)
// - 작업 상세의 다른 고객사 판정 — 주소의 ID가 페이지 데이터에 그대로 실려 「ID가 보이나」로는 가를 수 없다(judge.mjs jobPage)
// 그래서 배포 뒤 확인과 같은 화면 목록(mainPages)을 실제 Chrome으로 열어 콘솔 오류 · 페이지 오류 · 400 이상 응답이 0인지 보고,
// 작업 상세는 같은 판정 함수로 자기 고객사 「보임」 · 다른 고객사 「찾을 수 없음」을 실제 HTML에서 확인한다
import { caseBudget } from "./budget.mjs"
import { randomBytes } from "node:crypto"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { jobPage, mainPages } from "../../scripts/deploy/judge.mjs"
import { accountId, q } from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { login, loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3959
const TAG = `console-clean-${process.pid}`

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
/** @type {Record<string, string>} */ const cookie = {}
let JOB = ""

beforeAll(async () => {
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    // 운영과 같은 환경 변수 꼴 — 사고 스위치 화면은 모의 관리 주소를 MOCK_ADMIN_KEY로 부른다(없으면 「불러오지 못했습니다」)
    extraEnv: {
      MOCK_ADMIN_KEY: randomBytes(24).toString("hex"),
      MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
    },
  })
  for (const a of ["demo-a", "demo-b"]) {
    const r = await login(srv.base, a)
    if (!r.cookie) throw new Error(`${a} 로그인 실패`)
    cookie[a] = r.cookie.value
  }
  const acc = await accountId(URL_A, "b1", "mall-p")
  JOB = (
    await q(
      URL_A,
      `INSERT INTO collect_job (account_id, kind, dedupe_key, window_from, window_to, status)
       VALUES ($1::uuid, 'manual', $2, now() - interval '2 days', now() - interval '1 day', 'done') RETURNING id::text`,
      [acc, TAG],
    )
  )[0].id
  browser = await puppeteer.launch({ headless: true })
})
afterAll(async () => {
  await browser?.close()
  await srv?.stop()
  await q(URL_A, "DELETE FROM collect_job WHERE dedupe_key = $1", [TAG])
})

/** @param {string} path @param {string} account */
const html = async (path, account) => {
  const r = await fetch(`${srv.base}${path}`, {
    redirect: "manual",
    headers: { Cookie: `__Host-sid=${cookie[account]}` },
  })
  return { status: r.status, text: await r.text() }
}

describe("작업 상세 — 자기 고객사는 보임 · 다른 고객사는 찾을 수 없음(D1 · D6 판정)", () => {
  it("A 세션 → A 작업 보임 · B 세션 → A 작업 찾을 수 없음(ID는 페이지 데이터에 실려도)", async () => {
    const own = await html(`/collect/jobs/${JOB}`, "demo-a")
    expect([own.status, jobPage(own.text)]).toEqual([200, "shown"])
    const other = await html(`/collect/jobs/${JOB}`, "demo-b")
    expect([other.status, jobPage(other.text)]).toEqual([200, "notFound"])
    // 옛 판정(「ID 글자가 있나」)이 틀린 까닭 — 찾을 수 없음 화면에도 주소의 ID가 있다
    expect(other.text.includes(JOB)).toBe(true)
  })
})

describe("주요 화면 — 콘솔 오류 · 페이지 오류 · 400 이상 응답 0(D2 · D4 브라우저 몫)", () => {
  it(
    "배포 뒤 확인과 같은 화면 목록",
    caseBudget(mainPages("").length),
    async () => {
      const page = await openPage(browser)
      /** @type {string[]} */
      let problems = []
      page.on("console", (m) => {
        if (m.type() === "error") problems.push(`콘솔: ${m.text()}`)
      })
      page.on("pageerror", (e) => problems.push(`페이지 오류: ${String(e)}`))
      page.on("response", (r) => {
        if (r.status() >= 400) problems.push(`응답 ${r.status()} ${r.url()}`)
      })
      // 로그인 화면부터(로그인 화면도 콘솔 오류 0이어야 함) → 데모 계정 단추
      await page.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
      await Promise.all([
        page.waitForNavigation({ waitUntil: "networkidle0" }),
        page.click(loginButton("demo-a")),
      ])
      expect(problems).toEqual([])
      /** @type {Record<string, string[]>} */
      const seen = {}
      for (const p of mainPages(JOB)) {
        problems = []
        const r = await page.goto(`${srv.base}${p}`, {
          waitUntil: "networkidle0",
        })
        const text = await page.evaluate(() => document.body.innerText)
        if (/불러오지 못했습니다/.test(text))
          problems.push("「불러오지 못했습니다」")
        if (r?.status() !== 200) problems.push(`상태 ${r?.status()}`)
        if (new URL(page.url()).pathname === "/login")
          problems.push("로그인으로 감")
        seen[p] = problems
      }
      expect(seen).toEqual(
        Object.fromEntries(mainPages(JOB).map((p) => [p, []])),
      )
    },
  )
})
