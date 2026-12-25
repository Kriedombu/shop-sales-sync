// 배포 뒤 확인의 에이전트 줄(뒤 순서 12-G · 판정 G6 · 계획 「공개 주소가 모의 모드 · 실제 호출 0 · 제안 → 승인 → 실행 → 기록」)
// scripts/deploy/check.mjs가 `after` 끝 · `agent` 꼴에서 부른다. 공개 주소의 실제 화면으로 사람이 하는 차례를 그대로 따라간다:
//   A1 매출 쪽 「질문하기」 → 서랍 모의 띠(「모의 응답 — 실제 AI를 부르지 않습니다」)
//   A2 사고 스위치 「매체 G — F13 광고비 급증」 켬 → 그 연결 하나 「지금 수집」 → 큐가 가라앉음(집계 표를 직접 고치지 않음)
//   A3 급증을 묻고 → 제안 카드 → 「승인」 → 확인 창 「승인하고 실행」 → 카드 결과 글
//   A4 DB: 승인한 카드의 제안(이번 실행의 제안 가운데 누른 단추가 든 카드) executed · 매체 예산(모의 매체 표) = 제안 금액 · 이번 실행 모두 mode=mock · 토큰 0 · 응답 어디에도 키 꼴(sk-ant-) 없음
//   A5 기록 한 건 서랍(/agent/<ID> → /agent?run=)에 질문 → 모델 왕복 → 도구 → 답 · 제안 → 결정 → 실행이 시간 순서로
// 남는 것: 이 실행 기록 · 매체 G 어제 광고비의 급증(F13은 「바뀜으로 남음」 — 데모 자료). 승인으로 바뀐 모의 예산은 판정 뒤 처음 값으로 되돌리고(D-058) 그 일을 제안 결과에 남긴다(R-348). 사고 스위치는 한 번 쓰고 꺼진다
import puppeteer from "puppeteer"
import { press, pressAction } from "../../test/e2e/press.mjs"

const ASK = "광고비가 급증한 캠페인이 있습니까?"
const FAULT = "매체 G — F13 광고비 급증"
const KEY_SHAPE = /sk-ant-[A-Za-z0-9_-]{8,}/
/** 사고 스위치를 켠 뒤 화면 글(app/copy.ts COPY.screens.faults.setOn — 단위 시험이 같은지 확인 · 재현 R-365) */
export const FAULT_ON =
  "켰습니다. 사고를 정한 횟수만큼 내면 꺼지고, 내지 못해도 30분 뒤 자동으로 꺼집니다."

/**
 * 한 실행의 제안 — 그 실행이 만든 것 + 같은 캠페인에 대기 중이라 다시 보인 것(lib/agent/runs.ts 기록 서랍과 같은 규칙)
 * @param {(sql: string, args?: unknown[]) => Promise<any[]>} db
 * @param {string} runId
 * @returns {Promise<{ id: string, run_id: string, campaign_id: string, campaign_name: string | null, won: string, status: string }[]>}
 */
export function runProposals(db, runId) {
  return db(
    `SELECT p.id::text, p.run_id::text AS run_id, p.campaign_id, p.proposed_won::text AS won, p.status::text AS status,
       (SELECT g.group_name FROM daily_group_total g
         WHERE g.account_id = p.account_id AND g.group_kind = 'campaign' AND g.group_key = p.campaign_id
         ORDER BY g.business_day DESC LIMIT 1) AS campaign_name
       FROM agent_proposal p
      WHERE p.run_id = $1::uuid OR p.id IN (
        SELECT (st.output->>'proposalId')::uuid FROM agent_step st
         WHERE st.run_id = $1::uuid AND st.tool = 'propose_budget_change' AND NOT st.is_error
           AND st.output ? 'proposalId')
      ORDER BY p.created_at, p.id`,
    [runId],
  )
}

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
      flipped === "이미 켜짐" || (flipped === "켬" && (await seen(FAULT_ON)))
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
    // 제안은 「이번 실행」의 것으로 고른다 — 한 실행이 급증 캠페인마다 제안을 내고(F13은 계정마다 급증 · 바뀜으로 남음),
    // 같은 캠페인에 대기 제안이 있으면 새로 만들지 않고 그것을 다시 보인다(SC-2.4). 「그 계정의 가장 최근 대기 제안」으로 고르면
    // 화면이 승인한 카드와 다른 제안을 보게 된다(2026-12-22 운영 — 제안 둘 중 G2-01을 승인했는데 G1-01을 봄 · R-205)
    await go("/")
    await pressAction(page, "질문하기")
    await press(page, ASK, '[role="dialog"]')
    const proposed = await seen("일 예산을", 90000)
    const [run] = await db(
      `SELECT id::text FROM agent_run WHERE started_at >= $1 AND question = $2
        ORDER BY started_at DESC LIMIT 1`,
      [startedAt, ASK],
    )
    const props = run ? await runProposals(db, run.id) : []
    // 이번 실행이 만든 대기 제안만 — 다시 보인 앞 확인의 제안(만든 시각 순이라 첫 카드)을 승인하면 제 제안이 대기로 남아
    // 다음 확인이 그것을 승인하는 연쇄가 생겼다(블랙박스 5회차 · R-360)
    const waiting = props.filter(
      (x) => x.status === "pending" && x.run_id === run?.id,
    )
    check(
      "A3 급증 → 제안 카드",
      proposed && waiting.length > 0,
      run
        ? `이번 실행 제안 ${props.length}건(대기 ${waiting.length}) — ${props.map((x) => `${x.campaign_id} ${x.won}원`).join(" · ")}`
        : "이번 실행 없음",
    )
    if (!run || waiting.length === 0) return
    const target = waiting[0]
    // 그 제안이 든 카드에 표지 → 그 카드 안의 「승인」(서랍의 첫 「승인」은 다시 보인 제안일 수 있음)
    const marked = await page.evaluate(
      (
        /** @type {{ id: string, keys: string[] }[]} */ list,
        /** @type {string} */ id,
      ) => {
        document
          .querySelectorAll("[data-e2e-card]")
          .forEach((e) => e.removeAttribute("data-e2e-card"))
        const buttons = [
          ...document.querySelectorAll('[role="dialog"] button'),
        ].filter((b) => b.textContent?.trim().startsWith("승인"))
        for (const b of buttons) {
          for (let el = b.parentElement; el; el = el.parentElement) {
            const text = /** @type {HTMLElement} */ (el).innerText ?? ""
            const hit = list.filter((x) => x.keys.some((k) => text.includes(k)))
            if (hit.length === 0) continue
            if (hit.length === 1 && hit[0].id === id) {
              el.setAttribute("data-e2e-card", "1")
              return true
            }
            break
          }
        }
        return false
      },
      props.map((x) => ({
        id: x.id,
        keys: [x.campaign_id, x.campaign_name ?? ""].filter((k) => k !== ""),
      })),
      target.id,
    )
    check(
      "A3 이번 실행이 만든 제안의 카드",
      marked,
      `${target.campaign_id} ${target.won}원 — 다시 보인 제안 ${props.filter((x) => x.run_id !== run.id).length}건은 누르지 않음`,
    )
    if (!marked) return
    await press(page, "승인", "[data-e2e-card]")
    // 누른 단추(press가 남긴 표지)가 든 카드 → 그 카드의 캠페인 = 승인한 제안
    const clicked = await page.evaluate(
      (/** @type {{ id: string, keys: string[] }[]} */ list) => {
        let el = document.querySelector("[data-e2e-press]")
        for (; el; el = el.parentElement) {
          const text = /** @type {HTMLElement} */ (el).innerText ?? ""
          const hit = list.filter((x) => x.keys.some((k) => text.includes(k)))
          if (hit.length === 1) return hit[0].id
          if (hit.length > 1) return null
        }
        return null
      },
      waiting.map((x) => ({
        id: x.id,
        keys: [x.campaign_id, x.campaign_name ?? ""].filter((k) => k !== ""),
      })),
    )
    const p = waiting.find((x) => x.id === clicked)
    await seen("예산을 바꾸시겠습니까?", 20000)
    await press(page, "승인하고 실행", '[role="alertdialog"]')
    check(
      "A3 승인하고 실행 → 결과 글",
      await seen("승인했습니다. 매체 예산을", 60000),
      "「승인했습니다. 매체 예산을 …」",
    )

    // A4 DB 판정 — 승인한 카드의 제안
    const [after] = p
      ? await db(
          `SELECT p.status::text AS s, b.amount_won::text AS budget
             FROM agent_proposal p
             LEFT JOIN source_credential c ON c.account_id = p.account_id
             LEFT JOIN mock.budget b ON b.client_id = c.client_id AND b.campaign_id = p.campaign_id
            WHERE p.id = $1::uuid`,
          [p.id],
        )
      : []
    check(
      "A4 제안 실행됨 · 매체 예산 = 제안 금액",
      Boolean(p) && after?.s === "executed" && after?.budget === p?.won,
      p
        ? `승인한 카드 ${p.campaign_id} · 상태 ${after?.s} · 매체 예산 ${after?.budget} · 제안 ${p.won}`
        : "누른 카드의 제안을 찾지 못함",
    )
    // 판정 뒤 그 캠페인의 모의 예산을 데모 처음 값(시드)으로 되돌린다 — 줄을 지우면 모의 매체가 시드 값을 낸다(lib/mock/handlers.mjs budgetNow).
    // 되돌리지 않으면 배포 확인마다 예산이 제안 비율만큼 줄어 쌓인다(블랙박스 1회차 — 광고비 150만 원대에 예산 15만 원대 · D-058)
    if (p) {
      const reset = await db(
        `DELETE FROM mock.budget b USING agent_proposal p, source_credential c
          WHERE p.id = $1::uuid AND c.account_id = p.account_id
            AND b.client_id = c.client_id AND b.campaign_id = p.campaign_id
          RETURNING b.campaign_id`,
        [p.id],
      )
      // 되돌린 일을 그 제안의 결과에 남긴다 — 기록 화면이 「되돌렸습니다」를 보임(R-348 — 남기지 않으면 기록은 바꾼 값 · 다음 제안의 「지금 예산」은 처음 값으로 어긋나 보임)
      const marked = await db(
        `UPDATE agent_proposal
            SET result = coalesce(result, '{}'::jsonb)
              || jsonb_build_object('restored', jsonb_build_object('at', clock_timestamp(), 'by', 'deploy-check'))
          WHERE id = $1::uuid AND status = 'executed' RETURNING id`,
        [p.id],
      )
      check(
        "A4 모의 예산 처음 값으로 되돌림 · 제안 결과에 남김",
        reset.length === 1 && marked.length === 1,
        `지운 줄 ${reset.length} · 남긴 제안 ${marked.length}`,
      )
    }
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
    await go(`/agent/${run.id}`)
    const moved = new URL(page.url()).searchParams.get("run") === run.id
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
    // 되돌린 일이 기록 서랍에 보임(R-348)
    check(
      "A5 기록 서랍에 처음 값으로 되돌림이 보임",
      await seen("데모 처음 값으로 되돌렸습니다", 15000),
      "「배포 뒤 확인이 시험으로 실행한 제안입니다 — … 데모 처음 값으로 되돌렸습니다」",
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
