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

/** 확인 출력의 「이번 실행 제안 N건 … — 캠페인 금액 · …」 한 줄(없으면 빈 글 — 단언이 빨강) @param {string} out */
function proposalLine(out) {
  return out.split("\n").find((l) => /이번 실행 제안 \d+건/.test(l)) ?? ""
}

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
  await srv?.stop()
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
    // 운영 재현(2026-12-22 R-205): 앞 확인의 F13(계정마다 급증 · 바뀜으로 남음)을 다음 예약이 다른 브랜드 계정에서 받아 둔 상태 —
    // 브랜드 2 매체 G를 급증째 받아 두면 확인의 한 실행이 제안 둘을 낸다. 옛 확인은 「그 계정의 가장 최근 대기 제안」을 골라
    // 화면이 승인한 카드와 다른 제안을 봤다(A4 빨강)
    const off = await fetch(`${srv.base}/mock/_admin/faults`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ADMIN_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        tenant: "a",
        source: "ad-g",
        fault: "ad_spike",
        on: true,
      }),
    })
    expect(off.status, await off.clone().text()).toBe(200)
    const [b2] = await q(
      URL_A,
      "SELECT id::text FROM source_account WHERE source_code = 'ad-g' ORDER BY brand_id DESC LIMIT 1",
    )
    const [{ n: jobsBefore }] = await q(
      URL_A,
      "SELECT count(*)::int AS n FROM collect_job WHERE account_id = $1::uuid",
      [b2.id],
    )
    await page.goto(`${srv.base}/connections/${b2.id}`, {
      waitUntil: "networkidle0",
    })
    await press(page, "지금 수집", "main")
    await until(
      async () => {
        const [r] = await q(
          URL_A,
          `SELECT count(*)::int AS n, count(*) FILTER (WHERE status <> 'done')::int AS open
             FROM collect_job WHERE account_id = $1::uuid`,
          [b2.id],
        )
        return r.n > jobsBefore && r.open === 0 ? true : null
      },
      { timeoutMs: 120000, what: "브랜드 2 매체 G 급증째 받기 끝" },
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
    // 주입이 걸렸는가 — 이번 실행이 브랜드 1 · 2의 주입한 급증(계정마다 ID 순 첫 캠페인 G1-01 · G2-01)마다 제안.
    // 건수를 정확히 단언하지 않는다(재현 R-310): 모의 매체 G는 날마다 캠페인 수가 달라 앞 7일 평균이 낮은 캠페인이
    // 저절로 급증이 되고, 한국 00 – 09시에는 「어제」(G는 UTC 날짜)가 지금 시각 비율로 차올라 같은 코드가 시각에 따라 2건 · 3건이 된다
    expect(proposalLine(r.stdout)).toMatch(/G1-01 \d+원/)
    expect(proposalLine(r.stdout)).toMatch(/G2-01 \d+원/)
    expect(r.stdout).toMatch(/승인한 카드 \S+ · 상태 executed/)
    for (const id of [
      "A1 서랍 모의 띠",
      "A2 사고 스위치 F13 켬",
      "A2 매체 G 연결 지금 수집",
      "A3 급증 → 제안 카드",
      "A3 이번 실행이 만든 제안의 카드",
      "A3 승인하고 실행 → 결과 글",
      "A4 제안 실행됨 · 매체 예산 = 제안 금액",
      "A4 실제 호출 0",
      "A4 모의 예산 처음 값으로 되돌림 · 제안 결과에 남김",
      "A5 기록 서랍 시간 순서",
      "A5 기록 서랍에 처음 값으로 되돌림이 보임",
      "A4 응답에 키 꼴 없음",
    ])
      expect(r.stdout).toContain(`✓ ${id}`)
  }, 600000)

  it("R-360 다음 확인은 이번 실행이 만든 제안을 승인 — 앞 확인이 남긴 대기 제안(다시 보여 첫 카드)은 누르지 않음", async () => {
    // 운영 재현(블랙박스 5회차): 확인마다 서랍의 첫 「승인」을 눌러, 다시 보인 앞 확인의 제안을 승인하고 제 제안을 대기로 남겼다
    // (13:47 G1-01 → 22:43이 승인 · 22:43 G2-01 → 10:12가 승인). 위 시험의 확인이 제안 둘 가운데 하나를 대기로 남긴 상태에서 다시 돈다
    const [{ t: start }] = await q(URL_A, "SELECT clock_timestamp() AS t")
    const [left] = await q(
      URL_A,
      "SELECT id::text, campaign_id FROM agent_proposal WHERE status = 'pending' ORDER BY created_at LIMIT 1",
    )
    expect(left, "앞 확인이 남긴 대기 제안").toBeTruthy()
    const r = spawnSync("node", ["scripts/deploy/check.mjs", "agent"], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 400000,
      env: { ...process.env, ...env, DEPLOY_URL: srv.base },
    })
    expect(r.stdout, r.stderr).toMatch(/판정: 통과 — \d+개 모두/)
    expect(r.stdout).toContain("✓ A3 이번 실행이 만든 제안의 카드")
    const [run] = await q(
      URL_A,
      "SELECT id::text FROM agent_run WHERE started_at >= $1 ORDER BY started_at DESC LIMIT 1",
      [start],
    )
    const decided = await q(
      URL_A,
      "SELECT run_id::text AS run, status::text AS status FROM agent_proposal WHERE decided_at >= $1",
      [start],
    )
    expect(decided).toEqual([{ run: run.id, status: "executed" }])
    const [still] = await q(
      URL_A,
      "SELECT status::text AS status FROM agent_proposal WHERE id = $1::uuid",
      [left.id],
    )
    expect(still.status, `${left.campaign_id} 앞 확인의 제안`).toBe("pending")
  }, 600000)
})
