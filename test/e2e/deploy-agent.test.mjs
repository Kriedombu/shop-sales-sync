// 뒤 순서 12-G 배포 뒤 확인의 에이전트 줄(scripts/deploy/agent-check.mjs · pnpm check:deploy agent)을 로컬 빌드에 그대로 돌린다 —
// 운영에서 처음 도는 확인이 거기서 처음 틀리지 않게(DEPLOY_URL = 이 서버 · 고객사 연결 = 시험 DB).
// 운영에는 처음 채우기(약 60일)가 있어 급증 판정의 앞 7일이 있다 → 시험도 먼저 매체 G를 「처음부터 다시 받기」로 채운다
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { join } from "node:path"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { q, resetQueue, resetSettings, until } from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { press, pressAction } from "./press.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const URL_B = env.DATABASE_URL_B
const PORT = 3961
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
const ROOT = join(import.meta.dirname, "../..")

/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser

async function clean() {
  for (const url of [URL_A, URL_B]) {
    await resetQueue(url) // 다음 파일이 빈 큐 · 꺼진 사고 · 시드 예산을 전제로 함
    await resetSettings(url)
    await q(
      url,
      "DELETE FROM agent_run; DELETE FROM operator_action WHERE kind LIKE 'agent.%'",
    )
  }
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
})

afterAll(async () => {
  await browser?.close()
  srv?.stop()
  for (const url of [URL_A, URL_B]) {
    await resetQueue(url) // 다음 파일이 빈 큐 · 꺼진 사고 · 시드 예산을 전제로 함
    await resetSettings(url)
    await q(
      url,
      "DELETE FROM agent_run; DELETE FROM operator_action WHERE kind LIKE 'agent.%'",
    )
  }
})

describe("배포 뒤 확인 — 에이전트 줄 A1 – A5 (12-G · 판정 G6)", () => {
  it("매체 G 처음 채우기 → pnpm check:deploy agent가 이 서버에서 통과(모의 띠 · F13 → 지금 수집 → 제안 → 승인 → 실행 · 실제 호출 0 · 기록 순서)", async () => {
    const page = await openPage(await browser.createBrowserContext())
    await page.setViewport({ width: 1280, height: 900 })
    await page.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle0" }),
      page.click(loginButton("demo-a")),
    ])
    await page.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
    await pressAction(page, "처음부터 다시 받기")
    const dialog = '[role="alertdialog"], [role="dialog"]'
    await page.waitForSelector(dialog)
    await page.click(`:is(${dialog}) button[aria-haspopup="listbox"]`)
    await page.locator('::-p-aria([name="매체 G"][role="option"])').click()
    await press(page, "다시 받기", dialog)
    await until(
      async () => {
        const [r] = await q(
          URL_A,
          `SELECT count(*)::int AS n, count(*) FILTER (WHERE j.status <> 'done')::int AS open
             FROM collect_job j JOIN trigger_log t ON t.id = j.trigger_id WHERE t.kind = 'resync'`,
        )
        return r.n > 0 && r.open === 0 ? true : null
      },
      { timeoutMs: 170000, what: "매체 G 처음부터 다시 받기 끝" },
    )
    await page.browserContext().close()

    const r = spawnSync("node", ["scripts/deploy/check.mjs", "agent"], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 400000,
      env: { ...process.env, ...env, DEPLOY_URL: srv.base },
    })
    expect(r.stdout, r.stderr).toMatch(/판정: 통과 — \d+개 모두/)
    expect(r.status).toBe(0)
    for (const id of [
      "A1 서랍 모의 띠",
      "A2 사고 스위치 F13 켬",
      "A2 매체 G 연결 지금 수집",
      "A3 급증 → 제안 카드",
      "A3 승인하고 실행 → 결과 글",
      "A4 제안 실행됨 · 매체 예산 = 제안 금액",
      "A4 실제 호출 0",
      "A5 기록 서랍 시간 순서",
      "A4 응답에 키 꼴 없음",
    ])
      expect(r.stdout).toContain(`✓ ${id}`)
  }, 600000)
})
