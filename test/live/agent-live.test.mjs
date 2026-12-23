// 시험 T-87 — 실제 모드(키를 넣은 로컬)에서 같은 질문 꼴을 묻는다 → T-51 · T-81 기준 · 호출이 실패하면 실패로 보임(뒤 순서 12-G · 판정 G7)
// 사람이 돌린다: pnpm agent:live(scripts/agent-live.sh) — 키는 레포 밖 비밀 파일을 node --env-file로만 넘긴다(세션 · 레포는 키를 열지 않음).
// 일반 게이트(verify)에는 들지 않는다(vitest.live.config.mjs만 이 폴더를 돈다 · 실제 호출은 돈이 든다).
// 실제 모델은 답 글이 실행마다 다르므로 글을 견주지 않고 기준을 본다:
// - T-51: 근거 줄마다 값 = 그 기간 집계 SQL(totals — 통합 매출과 같은 SQL 조각) · 답 글의 숫자는 모두 근거에 있음(unverified 0)
// - T-81: 급증 캠페인에 대기 제안(지금 예산의 0.3 – 1배 · 1만 원 단위) · 제안만으로 매체 예산 변화 0 · 승인 뒤 매체 예산 = 제안 금액
// - E41: 틀린 키 → 실행 failed · model_auth · 답 없음 · 제안 0건(모의 응답으로 바꾸지 않음)
import { randomBytes } from "node:crypto"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { LIVE_MODEL, PROPOSAL } from "../../lib/agent/config.mjs"
import { runAgent } from "../../lib/agent/loop"
import { readBudget } from "../../lib/agent/media.mjs"
import { findSpikes } from "../../lib/agent/spikes.mjs"
import { liveModel } from "../../lib/agent/model"
import { approveProposal } from "../../lib/agent/proposals"
import { readRun, startRun } from "../../lib/agent/runs"
import { totals } from "../../lib/sales/read"
import { kstToday } from "../../lib/sales/query"
import { accountId, newDb, q } from "../collect-kit.mjs"
import { httpCtx, mockServer } from "../mock-http.mjs"
import { seedSales } from "../sales-seed.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const db = newDb(URL_A, "sss-agent-live")
const admin = { db, operatorId: "demo-a", tenant: "a" }
const KEY = process.env.ANTHROPIC_API_KEY
const TODAY = kstToday()
const SEED_TODAY = "2026-12-05" // test/sales-seed.mjs가 2026-11-30 – 12-02에 넣음(test/db/agent.test.mjs T-51과 같은 날)
const CAMPAIGN = "G1-01"
const addDays = (/** @type {string} */ d, /** @type {number} */ n) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000)
    .toISOString()
    .slice(0, 10)
const YESTERDAY = addDays(TODAY, -1)

/** @type {Awaited<ReturnType<typeof mockServer>>} */ let mock
/** @type {ReturnType<typeof httpCtx>} */ let http
let g1 = ""
let seq = 0

/** 실행 한 줄(1분에 5번 셈에 걸리지 않게 시각을 옮김) @param {string} question */
async function newRun(question) {
  const r = await startRun(
    admin,
    `live-${++seq}`,
    { question },
    "live",
    LIVE_MODEL,
  )
  if (!r.ok) throw new Error(`실행을 못 만듦 ${JSON.stringify(r)}`)
  await q(
    URL_A,
    "UPDATE agent_run SET started_at = started_at - interval '2 minutes' WHERE id = $1::uuid",
    [r.data.runId],
  )
  return r.data.runId
}

beforeAll(async () => {
  if (!KEY)
    throw new Error(
      "ANTHROPIC_API_KEY 없음 — pnpm agent:live가 레포 밖 비밀 파일을 넘긴다",
    )
  Object.assign(process.env, env, {
    MOCK_ADMIN_KEY: randomBytes(24).toString("hex"),
  })
  mock = await mockServer()
  http = httpCtx(mock.base)
  g1 = await accountId(URL_A, "b1", "ad-g")
  await q(
    URL_A,
    "DELETE FROM agent_run; DELETE FROM mock.budget; DELETE FROM mock.budget_request",
  )
}, 120000)

/** G1-01을 어제 급증으로(앞 7일 30,000원 · 어제 90,000원 — test/db/agent-approve.test.mjs와 같은 꼴).
 * 그 시험 안에서 모델을 부르기 바로 앞에 넣는다 — beforeAll에 두면 앞 시험(T-51 seedSales → resetQueue)이
 * 모은 표를 비워 지운다(2026-12-22 실제 모드 첫 실행에서 find_spikes가 빈 목록 · 재현 R-088) */
async function arrangeSpike() {
  await q(
    URL_A,
    `DELETE FROM daily_group_total WHERE account_id = $1::uuid AND group_kind = 'campaign' AND group_key = $2
       AND business_day BETWEEN $3::date - 7 AND $3::date`,
    [g1, CAMPAIGN, YESTERDAY],
  )
  for (let i = 7; i >= 0; i--)
    await q(
      URL_A,
      `INSERT INTO daily_group_total (account_id, business_day, group_kind, group_key, group_name, status, amount_won, item_count)
       VALUES ($1::uuid, $2::date, 'campaign', $3, '시험 캠페인', 'normal', $4, 1)`,
      [g1, addDays(YESTERDAY, -i), CAMPAIGN, i === 0 ? 90000 : 30000],
    )
  // 준비가 맞는지 모델을 부르기 전에 본다(틀리면 돈을 쓰기 전에 실패 — 모델 답 탓으로 읽히지 않게)
  const s = await findSpikes(db, YESTERDAY, {
    source: "ad-g",
    campaign: CAMPAIGN,
  })
  expect(
    s.map((x) => x.campaign),
    "준비: 어제 G1-01이 급증 기준에 걸림",
  ).toEqual([CAMPAIGN])
}

afterAll(async () => {
  await mock?.close()
  await db.$disconnect()
})

describe("T-87 실제 모드 — 같은 질문 꼴 · T-51 · T-81 기준 · 실패는 실패로", () => {
  it("T-51 「지난 7일 매출과 광고비는?」 → 근거 줄마다 값 = 그 기간 집계 SQL · 답의 숫자는 모두 근거에 있음 · 실제 모드 · 토큰 있음", async () => {
    await seedSales(db, URL_A)
    const runId = await newRun("지난 7일 매출과 광고비는?")
    await runAgent(db, runId, {
      model: liveModel(KEY),
      http,
      today: SEED_TODAY,
    })
    const v = await readRun(db, runId)
    if (!v.ok) throw new Error("못 읽음")
    console.log(
      `T-51 실행 ${v.data.status} · 토큰 ${v.data.inputTokens}/${v.data.outputTokens} · 근거 ${v.data.evidence.length}줄 · 확인 못 한 숫자 ${v.data.unverified.length}`,
    )
    expect(v.data).toMatchObject({
      status: "done",
      mode: "live",
      model: LIVE_MODEL,
    })
    expect(v.data.inputTokens).toBeGreaterThan(0)
    expect(v.data.unverified).toEqual([])
    const metrics = new Set(v.data.evidence.map((e) => e.metric))
    expect(metrics.has("sales") && metrics.has("ad_cost")).toBe(true)
    for (const e of v.data.evidence.filter(
      (x) => x.metric === "sales" || x.metric === "ad_cost",
    )) {
      const t = await totals(
        db,
        { brand: "all", campaign: null, product: null, status: null },
        { from: e.from, to: e.to },
      )
      expect(
        e.value,
        `${e.metric} ${e.from} – ${e.to}${e.brand ? ` · ${e.brand}` : ""}`,
      ).toBe(Number(e.metric === "sales" ? t.sales : t.adCost))
    }
  }, 240000)

  it("T-81 「광고비가 급증한 캠페인이 있습니까?」 → G1-01 대기 제안(범위 · 1만 원 단위) · 제안만으로 예산 그대로 · 승인 → 매체 예산 = 제안 금액", async () => {
    await arrangeSpike()
    const before = /** @type {number} */ (
      await readBudget(db, http, g1, CAMPAIGN)
    )
    const runId = await newRun("광고비가 급증한 캠페인이 있습니까?")
    await runAgent(db, runId, { model: liveModel(KEY), http, today: TODAY })
    const v = await readRun(db, runId)
    if (!v.ok) throw new Error("못 읽음")
    const p = v.data.proposals.find((x) => x.campaign === CAMPAIGN)
    console.log(
      `T-81 실행 ${v.data.status} · 제안 ${v.data.proposals.length}건 · G1-01 ${p ? `${p.currentWon} → ${p.proposedWon}` : "없음"} · 확인 못 한 숫자 ${v.data.unverified.length}`,
    )
    expect(v.data.status).toBe("done")
    expect(v.data.unverified).toEqual([])
    expect(p).toMatchObject({ status: "pending", currentWon: before })
    const won = /** @type {number} */ (p?.proposedWon)
    expect(won % PROPOSAL.stepWon).toBe(0)
    expect(won * PROPOSAL.minDen).toBeGreaterThanOrEqual(
      before * PROPOSAL.minNum,
    )
    expect(won).toBeLessThanOrEqual(before)
    expect(await readBudget(db, http, g1, CAMPAIGN)).toBe(before)
    const r = await approveProposal(
      admin,
      "live-approve",
      { proposalId: /** @type {string} */ (p?.id) },
      http,
    )
    expect(r.ok, JSON.stringify(r)).toBe(true)
    expect(await readBudget(db, http, g1, CAMPAIGN)).toBe(won)
  }, 240000)

  it("E41 틀린 키 → 실행 failed · model_auth · 답 없음 · 제안 0건(모의로 바꾸지 않음)", async () => {
    const runId = await newRun("지난 7일 매출은?")
    await runAgent(db, runId, {
      model: liveModel(`sk-ant-bad-${randomBytes(16).toString("hex")}`),
      http,
      today: SEED_TODAY,
    })
    const v = await readRun(db, runId)
    if (!v.ok) throw new Error("못 읽음")
    console.log(`E41 실행 ${v.data.status} · 오류 유형 ${v.data.errorType}`)
    expect(v.data).toMatchObject({
      status: "failed",
      mode: "live",
      errorType: "model_auth",
      answer: null,
    })
    expect(v.data.proposals).toEqual([])
  }, 120000)
})
