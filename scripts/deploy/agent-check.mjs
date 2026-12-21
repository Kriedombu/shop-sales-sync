// 배포 뒤 확인의 에이전트 줄(뒤 순서 12-G · 판정 G6 · 계획 「공개 주소가 모의 모드 · 실제 호출 0 · 제안 → 승인 → 실행 → 기록」)
// scripts/deploy/check.mjs가 `after` 끝 · `agent` 꼴에서 부른다. 공개 주소의 실제 화면으로 사람이 하는 차례를 그대로 따라간다:
//   A1 매출 쪽 「질문하기」 → 서랍 모의 띠(「모의 응답 — 실제 AI를 부르지 않습니다」)
//   A2 사고 스위치 「매체 G — F13 광고비 급증」 켬 → 그 연결 하나 「지금 수집」 → 큐가 가라앉음(집계 표를 직접 고치지 않음)
//   A3 급증을 묻고 → 제안 카드 → 「승인」 → 확인 창 「승인하고 실행」 → 카드 결과 글
//   A4 DB: 제안 executed · 매체 예산(모의 매체 표) = 제안 금액 · 이번 실행 모두 mode=mock · 토큰 0 · 응답 어디에도 키 꼴(sk-ant-) 없음
//   A5 기록 한 건 서랍(/agent/<ID> → /agent?run=)에 질문 → 모델 왕복 → 도구 → 답 · 제안 → 결정 → 실행이 시간 순서로
// 남는 것: 이 실행 기록 · 바뀐 모의 예산 · 매체 G 어제 광고비의 급증(F13은 「바뀜으로 남음」 — 데모 자료). 사고 스위치는 한 번 쓰고 꺼진다
import puppeteer from "puppeteer"
import { press, pressAction } from "../../test/e2e/press.mjs"

const ASK = "광고비가 급증한 캠페인이 있나요?"
const FAULT = "매체 G — F13 광고비 급증"
const KEY_SHAPE = /sk-ant-[A-Za-z0-9_-]{8,}/

/**
 * @param {{
 *   base: string,
 *   tenant: import("../../lib/db/tenants.mjs").TenantConfig,
 *   withDb: <T>(url: string, f: (c: import("pg").Client) => Promise<T>) => Promise<T>,
 *   check: (id: string, ok: boolean, detail: string) => void,
 *   say: (s: string) => void,
 * }} o
 */
export async function agentChecks({ base, tenant, withDb, check, say }) {
  say("\nA 에이전트(모의 모드)")
  const db = (/** @type {string} */ sql, /** @type {unknown[]} */ args = []) =>
    withDb(tenant.databaseUrl, async (c) => (await c.query(sql, args)).rows)
  const startedAt = (await db("SELECT clock_timestamp() AS t"))[0].t
  const [acc] = await db(
    "SELECT id::text FROM source_account WHERE source_code = 'ad-g' ORDER BY brand_id LIMIT 1",
  )
  if (!acc) {
    check("A 매체 G 연결", false, "없음")
    return
  }

  const browser = await puppeteer.launch({ headless: true })
  /** @type {string[]} */
  const leaks = []
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    page.on("response", async (r) => {
      try {
        if (KEY_SHAPE.test(await r.text())) leaks.push(r.url())
      } catch {
        // 본문 없는 응답(넘김 등)
      }
    })
    // 화면의 체험 단추와 같은 요청(check.mjs login과 같은 꼴)으로 관리자 세션
    const r = await fetch(`${base}/api/session`, {
      method: "POST",
      redirect: "manual",
      headers: {
        Origin: base,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ account: `demo-${tenant.id}` }),
    })
    const sid =
      r.headers
        .getSetCookie()
        .find((c) => c.startsWith("__Host-sid="))
        ?.split(";")[0]
        .slice("__Host-sid=".length) ?? ""
    await page.setCookie({
      name: "__Host-sid",
      value: sid,
      url: base,
      // __Host- 이름은 Secure가 필수 — Chrome은 127.0.0.1(로컬 미리 돌림)도 안전한 곳으로 쳐서 받는다
      secure: true,
      httpOnly: true,
      sameSite: "Lax",
    })
    const go = (/** @type {string} */ p) =>
      page.goto(`${base}${p}`, { waitUntil: "networkidle2", timeout: 60000 })
    const seen = async (/** @type {string} */ t, timeout = 60000) => {
      try {
        await page.waitForFunction(
          (x) => document.body.innerText.includes(x),
          { timeout, polling: 200 },
          t,
        )
        return true
      } catch {
        return false
      }
    }

    // A1 모의 띠
    await go("/")
    await pressAction(page, "질문하기")
    check(
      "A1 서랍 모의 띠",
      await seen("모의 응답 — 실제 AI를 부르지 않습니다", 20000),
      "「모의 응답 — 실제 AI를 부르지 않습니다」",
    )

    // A2 급증 만들기: 사고 스위치 → 그 연결 하나 지금 수집 → 큐가 가라앉음
    await go("/collect/faults")
    const flipped = await page.evaluate((label) => {
      const s = /** @type {HTMLInputElement | null} */ (
        document.querySelector(`[aria-label="${label}"]`)
      )
      if (!s) return "없음"
      if (s.checked) return "이미 켜짐"
      s.click()
      return "켬"
    }, FAULT)
    const on =
      flipped === "이미 켜짐" ||
      (flipped === "켬" && (await seen("켰습니다. 30분 뒤 저절로 꺼집니다.")))
    check("A2 사고 스위치 F13 켬", on, flipped)
    const [{ n: before }] = await db(
      "SELECT count(*)::int AS n FROM trigger_log",
    )
    await go(`/connections/${acc.id}`)
    await press(page, "지금 수집", "main")
    let quiet = false
    for (let i = 0; i < 90 && !quiet; i++) {
      const [s] = await db(
        `SELECT (SELECT count(*)::int FROM trigger_log) AS t,
           (SELECT count(*)::int FROM collect_job WHERE status IN ('queued', 'running')
              OR (status = 'retry_wait' AND next_run_at <= clock_timestamp())) AS open`,
      )
      quiet = s.t > before && s.open === 0
      if (!quiet) await new Promise((res) => setTimeout(res, 2000))
    }
    check(
      "A2 매체 G 연결 지금 수집",
      quiet,
      quiet ? "큐가 가라앉음" : "3분 안에 가라앉지 않음",
    )

    // A3 묻고 → 제안 → 승인 → 실행
    await go("/")
    await pressAction(page, "질문하기")
    await press(page, ASK, '[role="dialog"]')
    const proposed = await seen("일 예산을", 90000)
    const [p] = await db(
      `SELECT id::text, run_id::text, campaign_id, proposed_won::text AS won FROM agent_proposal
        WHERE account_id = $1::uuid AND status = 'pending' ORDER BY created_at DESC LIMIT 1`,
      [acc.id],
    )
    check(
      "A3 급증 → 제안 카드",
      proposed && Boolean(p),
      p ? `캠페인 ${p.campaign_id} · 제안 ${p.won}원` : "대기 제안 없음",
    )
    if (!p) return
    await press(page, "승인", '[role="dialog"]')
    await seen("예산을 바꿀까요?", 20000)
    await press(page, "승인하고 실행", '[role="alertdialog"]')
    check(
      "A3 승인하고 실행 → 결과 글",
      await seen("승인했습니다. 매체 예산을", 60000),
      "「승인했습니다. 매체 예산을 …」",
    )

    // A4 DB 판정
    const [after] = await db(
      `SELECT p.status::text AS s, b.amount_won::text AS budget
         FROM agent_proposal p
         LEFT JOIN source_credential c ON c.account_id = p.account_id
         LEFT JOIN mock.budget b ON b.client_id = c.client_id AND b.campaign_id = p.campaign_id
        WHERE p.id = $1::uuid`,
      [p.id],
    )
    check(
      "A4 제안 실행됨 · 매체 예산 = 제안 금액",
      after?.s === "executed" && after?.budget === p.won,
      `상태 ${after?.s} · 매체 예산 ${after?.budget} · 제안 ${p.won}`,
    )
    const runs = await db(
      `SELECT mode::text, input_tokens, output_tokens FROM agent_run WHERE started_at >= $1`,
      [startedAt],
    )
    const real = runs.filter(
      (x) => x.mode !== "mock" || x.input_tokens > 0 || x.output_tokens > 0,
    )
    check(
      "A4 실제 호출 0",
      runs.length > 0 && real.length === 0,
      `이번 실행 ${runs.length}건 · 실제 모드 또는 토큰 있음 ${real.length}건`,
    )

    // A5 기록 한 건 서랍 — 시간줄 제목(굵은 글) 순서
    await go(`/agent/${p.run_id}`)
    const moved = new URL(page.url()).searchParams.get("run") === p.run_id
    const shown = await seen("매체 요청 ID", 30000)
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
    const inOrder =
      order.every((i) => i >= 0) &&
      order.every((v, i) => i === 0 || order[i - 1] < v)
    check(
      "A5 기록 서랍 시간 순서",
      moved && shown && inOrder,
      `주소 ${moved ? "/agent?run=" : "넘김 없음"} · 매체 요청 ID ${shown ? "보임" : "없음"} · 차례 ${order.join(" ")}`,
    )
  } finally {
    await browser.close()
    check(
      "A4 응답에 키 꼴 없음",
      leaks.length === 0,
      leaks.length === 0
        ? "0건"
        : `${leaks.length}건 — ${leaks.slice(0, 2).join(" · ")}`,
    )
  }
}
