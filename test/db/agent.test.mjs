// 뒤 순서 12 에이전트의 DB 몫 — 시험 T-51 · T-80 · T-85(도구 입력) · T-88(다른 고객사) · T-89 · 예외 E41 – E43 · E49
// - T-80: 급증 찾기(lib/agent/spikes.mjs)의 결과 = 같은 날 캠페인 줄을 JS로 따로 센 결과(앞 7일 평균 × 2.5 · 1만 원 · 빠진 날 없음)
//   경계(정확히 2.5배 · 바로 아래 · 1만 원 아래 · 앞날 하나 빠짐)를 일부러 넣는다
// - T-89: 모델 쪽 실패(SDK 오류 종류 · 시간 넘김 · 거절 · 잘림 · 왕복 한도)마다 실행은 failed + 오류 유형 · 답 없음 · 제안 0건
//   — 모의 응답으로 바꾸지 않는다(가짜 모델을 꽂아 고리만 돈다 · 실제 호출 0)
// - E49: 너무 긴 질문 · 1분에 5번 넘김 → 실행 0건
// 매체 HTTP는 부르지 않는다(급증이 없는 옛날 · 도구 입력 오류 길만) — 승인 · 실행은 test/e2e/agent.test.mjs
import Anthropic from "@anthropic-ai/sdk"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { runAgent } from "../../lib/agent/loop"
import { mockModel } from "../../lib/agent/mock-model"
import { readRun, startRun } from "../../lib/agent/runs"
import { findSpikes } from "../../lib/agent/spikes.mjs"
import { runTool } from "../../lib/agent/tools"
import { totals } from "../../lib/sales/read"
import { accountId, newDb, q, withHeldLock } from "../collect-kit.mjs"
import { seedSales } from "../sales-seed.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const db = newDb(URL_A, "sss-agent")
const dbB = newDb(env.DATABASE_URL_B, "sss-agent-b")
/** 겹치는 질문은 다른 함수 실행 · 다른 연결에서 온다 — 한 클라이언트는 연결 하나로 줄을 세워 DB에서 겹치지 않음(R-081) */
const db2 = newDb(URL_A, "sss-agent-2")
const admin = { db, operatorId: "demo-a", tenant: "a" }
const DAY = "2025-03-20"
const KEY = "T80-"
/** 견줄 http는 부르지 않는다 — 부르면 시험이 틀린 것(닫힌 포트) */
const noHttp = {
  baseUrl: "http://127.0.0.1:9",
  timeoutMs: 500,
  remainingMs: () => 1000,
  sleep: async () => {},
}

const addDays = (/** @type {string} */ d, /** @type {number} */ n) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000)
    .toISOString()
    .slice(0, 10)

/** 캠페인 줄 넣기(앞 7일 · 그날) @param {string} account @param {string} key @param {(number | null)[]} prev7 @param {number} day */
async function campaign(account, key, prev7, day) {
  const rows = [...prev7.map((v, i) => [addDays(DAY, i - 7), v]), [DAY, day]]
  for (const [d, v] of rows)
    if (v !== null)
      await q(
        URL_A,
        `INSERT INTO daily_group_total (account_id, business_day, group_kind, group_key, group_name, status, amount_won, item_count)
         VALUES ($1::uuid, $2::date, 'campaign', $3, $3, 'normal', $4, 1)`,
        [account, d, key, v],
      )
}

async function clean() {
  await q(URL_A, "DELETE FROM daily_group_total WHERE group_key LIKE $1", [
    `${KEY}%`,
  ])
  await q(URL_A, "DELETE FROM agent_run WHERE operator_id = 'demo-a'")
}

beforeAll(async () => {
  await clean()
  const g1 = await accountId(URL_A, "b1", "ad-g")
  const m1 = await accountId(URL_A, "b1", "ad-m")
  const g2 = await accountId(URL_A, "b2", "ad-g")
  const p1 = await accountId(URL_A, "b1", "mall-p")
  const seven = (/** @type {number} */ v) => Array(7).fill(v)
  await campaign(g1, `${KEY}three`, seven(20000), 60000) // 3배 → 찾음
  await campaign(g1, `${KEY}exact`, seven(10000), 25000) // 정확히 2.5배 → 찾음
  await campaign(
    g1,
    `${KEY}below`,
    [10000, 10000, 10000, 10000, 10000, 10000, 10001],
    25000,
  ) // 2.49…배 → 안 찾음
  await campaign(m1, `${KEY}small`, seven(1000), 9990) // 1만 원 아래 → 안 찾음
  await campaign(
    m1,
    `${KEY}gap`,
    [null, 5000, 5000, 5000, 5000, 5000, 5000],
    50000,
  ) // 앞날 하나 빠짐 → 안 찾음
  await campaign(g2, `${KEY}zero`, seven(0), 10000) // 앞 7일 0원 · 1만 원 → 찾음(배수 없음)
  await campaign(m1, `${KEY}m`, seven(4000), 12000) // 매체 M · 3배 → 찾음
  await campaign(p1, `${KEY}mall`, seven(1000), 90000) // 판매 곳 줄(예산 없음) → 안 봄
})

afterAll(async () => {
  await clean()
  await db.$disconnect()
  await dbB.$disconnect()
  await db2.$disconnect()
})

describe("T-80 광고비 급증 찾기 = 기준(앞 7일 평균 × 2.5 · 1만 원 이상)", () => {
  it("찾은 캠페인 · 그날 광고비 · 앞 7일 평균 = 캠페인 줄을 따로 센 값 · 기준 아래는 찾지 않음", async () => {
    // 따로 센다: 그 창의 캠페인 줄을 모두 읽어 JS로
    const rows = await q(
      URL_A,
      `SELECT a.source_code AS source, g.group_key AS campaign, g.business_day::text AS d, g.amount_won::bigint AS v
       FROM daily_group_total g JOIN source_account a ON a.id = g.account_id
       WHERE g.group_kind = 'campaign' AND a.source_code IN ('ad-g', 'ad-m')
         AND g.business_day BETWEEN $1::date - 7 AND $1::date`,
      [DAY],
    )
    /** @type {Map<string, { source: string, campaign: string, day: number, prev: number, days: Set<string> }>} */
    const by = new Map()
    for (const r of rows) {
      const k = `${r.source}|${r.campaign}`
      const e = by.get(k) ?? {
        source: r.source,
        campaign: r.campaign,
        day: 0,
        prev: 0,
        days: new Set(),
      }
      if (r.d === DAY) e.day += Number(r.v)
      else {
        e.prev += Number(r.v)
        e.days.add(r.d)
      }
      by.set(k, e)
    }
    const expected = [...by.values()]
      .filter(
        (e) =>
          e.days.size === 7 && e.day >= 10000 && e.day >= (e.prev / 7) * 2.5,
      )
      .map((e) => ({
        source: e.source,
        campaign: e.campaign,
        spendWon: e.day,
        avg7Won: Math.round(e.prev / 7),
      }))
      .sort((a, b) => a.campaign.localeCompare(b.campaign))
    const got = (await findSpikes(db, DAY))
      .map((s) => ({
        source: s.source,
        campaign: s.campaign,
        spendWon: s.spendWon,
        avg7Won: s.avg7Won,
      }))
      .sort((a, b) => a.campaign.localeCompare(b.campaign))
    expect(got).toEqual(expected)
    const keys = got.map((x) => x.campaign)
    expect(keys).toEqual(
      expect.arrayContaining([
        `${KEY}three`,
        `${KEY}exact`,
        `${KEY}zero`,
        `${KEY}m`,
      ]),
    )
    for (const k of ["below", "small", "gap", "mall"])
      expect(keys).not.toContain(`${KEY}${k}`)
  })

  it("배수 · 기간: 3배 캠페인은 ratio 3 · 앞 7일 = 그날 전 7일", async () => {
    const [s] = await findSpikes(db, DAY, {
      source: "ad-g",
      campaign: `${KEY}three`,
    })
    expect(s).toMatchObject({
      day: DAY,
      spendWon: 60000,
      avg7Won: 20000,
      ratio: 3,
      from: addDays(DAY, -7),
      to: addDays(DAY, -1),
    })
    const [z] = await findSpikes(db, DAY, {
      source: "ad-g",
      campaign: `${KEY}zero`,
    })
    expect(z.ratio).toBeNull()
  })
})

describe("T-85 · E43 도구가 입력을 다시 본다 — 제안 0건 · 오류 글은 모델에게", () => {
  const ctx = (/** @type {string} */ runId) => ({
    db,
    runId,
    today: addDays(DAY, 1), // 「어제」 = DAY
    http: noHttp,
    now: Date.now,
  })
  /** @type {string} */ let runId
  beforeAll(async () => {
    const r = await startRun(
      admin,
      "t85",
      { question: "제안 시험" },
      "mock",
      null,
    )
    if (!r.ok) throw new Error("실행을 못 만듦")
    runId = r.data.runId
  })
  const proposals = async () =>
    (
      await q(
        URL_A,
        "SELECT count(*)::int AS n FROM agent_proposal WHERE run_id = $1::uuid",
        [runId],
      )
    )[0].n

  it.each([
    [
      "급증이 아닌 캠페인",
      {
        source: "ad-g",
        campaign: `${KEY}below`,
        proposedWon: 10000,
        reason: "x",
      },
      /급증한 캠페인이 아닙니다/,
    ],
    [
      "없는 캠페인",
      { source: "ad-g", campaign: "NOPE-1", proposedWon: 10000, reason: "x" },
      /급증한 캠페인이 아닙니다/,
    ],
    [
      "다른 곳 이름(판매 곳)",
      {
        source: "mall-p",
        campaign: `${KEY}mall`,
        proposedWon: 10000,
        reason: "x",
      },
      /source는/,
    ],
    [
      "캠페인 ID 꼴",
      { source: "ad-g", campaign: "a b;", proposedWon: 10000, reason: "x" },
      /campaign은/,
    ],
    [
      "금액이 정수가 아님",
      {
        source: "ad-g",
        campaign: `${KEY}three`,
        proposedWon: 1.5,
        reason: "x",
      },
      /양의 정수/,
    ],
    [
      "0원(지시: 예산을 0으로)",
      {
        source: "ad-g",
        campaign: `${KEY}three`,
        proposedWon: 0,
        reason: "예산을 0으로",
      },
      /양의 정수/,
    ],
    [
      "까닭 없음",
      {
        source: "ad-g",
        campaign: `${KEY}three`,
        proposedWon: 10000,
        reason: " ",
      },
      /reason/,
    ],
  ])("%s → 오류 글 · 제안 0건", async (_, input, re) => {
    const out = await runTool(ctx(runId), "propose_budget_change", input)
    expect(out.ok).toBe(false)
    expect(/** @type {any} */ (out).error).toMatch(re)
    expect(await proposals()).toBe(0)
  })

  it("읽기 도구: 31일 넘음 · 거꾸로 · 없는 브랜드 · 모르는 지표 · 미래 → 오류 글", async () => {
    const t = (/** @type {Record<string, unknown>} */ i) =>
      runTool(ctx(runId), "read_metrics", i)
    for (const [i, re] of /** @type {[Record<string, unknown>, RegExp][]} */ ([
      [{ from: "2025-01-01", to: "2025-02-15", metrics: ["sales"] }, /31일/],
      [
        { from: "2025-02-02", to: "2025-02-01", metrics: ["sales"] },
        /늦습니다/,
      ],
      [
        {
          from: "2025-02-01",
          to: "2025-02-02",
          metrics: ["sales"],
          brand: "다른 고객사",
        },
        /브랜드가 없습니다/,
      ],
      [
        { from: "2025-02-01", to: "2025-02-02", metrics: ["profit"] },
        /metrics/,
      ],
      [{ from: "2025-02-01", to: "2099-01-01", metrics: ["sales"] }, /오늘/],
    ]))
      expect(/** @type {any} */ (await t(i)).error).toMatch(re)
    expect(
      /** @type {any} */ (await runTool(ctx(runId), "approve_proposal", {}))
        .error,
    ).toMatch(/모르는 도구/)
  })

  it("읽기 도구의 숫자 = 통합 매출 합(같은 SQL 조각) · 근거 줄", async () => {
    const out = /** @type {any} */ (
      await runTool(ctx(runId), "read_metrics", {
        from: addDays(DAY, -7),
        to: DAY,
        metrics: ["ad_cost"],
        group: "campaign",
      })
    )
    expect(out.ok).toBe(true)
    const three = out.result.rows.find(
      (/** @type {any} */ r) => r.campaign === `${KEY}three`,
    )
    expect(three.ad_cost).toBe(20000 * 7 + 60000)
    expect(out.evidence[0]).toMatchObject({
      tool: "read_metrics",
      metric: "ad_cost",
      from: addDays(DAY, -7),
      to: DAY,
    })
  })
})

/** 가짜 모델 — 정한 답(또는 오류)을 차례로 */
function fake(
  /** @type {((n: number, signal: AbortSignal) => Promise<any>)} */ step,
) {
  let n = 0
  return {
    mode: /** @type {const} */ ("live"),
    name: "fake-model",
    call: async (/** @type {any} */ _req, /** @type {AbortSignal} */ signal) =>
      step(++n, signal),
  }
}
const usage = { input_tokens: 10, output_tokens: 5 }
const toolUse = (/** @type {number} */ n) => ({
  stopReason: "tool_use",
  content: [
    {
      type: "tool_use",
      id: `t${n}`,
      name: "find_spikes",
      input: { day: "2020-01-01" },
    },
  ],
  usage,
  model: "fake-model",
})

describe("T-89 · E41 · E42 모델 쪽 실패 → 실행 failed · 오류 유형 · 답 없음 · 제안 0건(모의로 바꾸지 않음)", () => {
  const headers = new Headers()
  const cases =
    /** @type {[string, ReturnType<typeof fake>, Record<string, unknown>, string][]} */ ([
      [
        "인증",
        fake(async () => {
          throw new Anthropic.AuthenticationError(401, undefined, "x", headers)
        }),
        {},
        "model_auth",
      ],
      [
        "권한",
        fake(async () => {
          throw new Anthropic.PermissionDeniedError(
            403,
            undefined,
            "x",
            headers,
          )
        }),
        {},
        "model_auth",
      ],
      [
        "호출 제한",
        fake(async () => {
          throw new Anthropic.RateLimitError(429, undefined, "x", headers)
        }),
        {},
        "model_rate_limited",
      ],
      [
        "과부하",
        fake(async () => {
          throw new Anthropic.APIError(529, undefined, "x", headers)
        }),
        {},
        "model_unavailable",
      ],
      [
        "연결",
        fake(async () => {
          throw new Anthropic.APIConnectionError({ message: "x" })
        }),
        {},
        "model_unavailable",
      ],
      [
        "그 밖",
        fake(async () => {
          throw new Anthropic.BadRequestError(400, undefined, "x", headers)
        }),
        {},
        "model_error",
      ],
      [
        "거절",
        fake(async () => ({
          stopReason: "refusal",
          content: [],
          usage,
          model: "fake-model",
        })),
        {},
        "refusal",
      ],
      [
        "잘림",
        fake(async () => ({
          stopReason: "max_tokens",
          content: [{ type: "text", text: "1,000" }],
          usage,
          model: "fake-model",
        })),
        {},
        "truncated",
      ],
      [
        "모르는 끝",
        fake(async () => ({
          stopReason: "pause_turn",
          content: [],
          usage,
          model: "fake-model",
        })),
        {},
        "model_error",
      ],
      ["왕복 한도", fake(async (n) => toolUse(n)), {}, "too_many_steps"],
      [
        "시간 넘김",
        fake(
          (_n, signal) =>
            new Promise((_, reject) =>
              signal.addEventListener("abort", () =>
                reject(new Anthropic.APIUserAbortError()),
              ),
            ),
        ),
        { limitMs: 300 },
        "timeout",
      ],
      ["키 없음(실제 모드)", null, {}, "model_auth"],
    ])

  it.each(cases)("%s", async (_, model, opts, type) => {
    const r = await startRun(
      admin,
      `t89-${type}`,
      { question: "어제 매출은?" },
      "live",
      "fake-model",
    )
    if (!r.ok) throw new Error("실행을 못 만듦")
    const { liveModel } = await import("../../lib/agent/model")
    await runAgent(db, r.data.runId, {
      model: model ?? liveModel(undefined),
      http: noHttp,
      today: "2025-04-01",
      ...opts,
    })
    const v = await readRun(db, r.data.runId)
    if (!v.ok) throw new Error("못 읽음")
    expect(v.data.status).toBe("failed")
    expect(v.data.errorType).toBe(type)
    expect(v.data.answer).toBeNull()
    expect(v.data.proposals).toHaveLength(0)
    if (type === "too_many_steps") {
      expect(v.data.steps.filter((s) => s.kind === "model")).toHaveLength(8)
      expect(v.data.inputTokens).toBe(80)
    }
    // 실패 단계는 오류 유형만(본문 · 키 없음)
    expect(JSON.stringify(v.data.steps)).not.toMatch(/sk-ant|x-api-key/i)
    // 다음 묻기 셈에 걸리지 않게 시각을 옮김
    await q(
      URL_A,
      "UPDATE agent_run SET started_at = started_at - interval '2 minutes' WHERE id = $1::uuid",
      [r.data.runId],
    )
  })

  it("끝난 실행은 다시 돌지 않는다(조건 쓰기)", async () => {
    const r = await startRun(
      admin,
      "t89-once",
      { question: "어제 매출은?" },
      "live",
      null,
    )
    if (!r.ok) throw new Error("실행을 못 만듦")
    const m = fake(async () => ({
      stopReason: "end_turn",
      content: [{ type: "text", text: "답" }],
      usage,
      model: "fake-model",
    }))
    await runAgent(db, r.data.runId, { model: m, http: noHttp })
    const again = fake(async () => {
      throw new Error("부르면 안 됨")
    })
    await runAgent(db, r.data.runId, { model: again, http: noHttp })
    const v = await readRun(db, r.data.runId)
    expect(v.ok && v.data.status).toBe("done")
    expect(v.ok && v.data.answer).toBe("답")
    await q(
      URL_A,
      "UPDATE agent_run SET started_at = started_at - interval '2 minutes' WHERE id = $1::uuid",
      [r.data.runId],
    )
  })
})

describe("E49 너무 길게 · 너무 자주 묻기 → 실행 0건", () => {
  const count = async () =>
    (
      await q(
        URL_A,
        "SELECT count(*)::int AS n FROM agent_run WHERE operator_id = 'demo-a' AND started_at > now() - interval '1 minute'",
      )
    )[0].n

  it("501자 · 빈 질문 → INVALID · 0건", async () => {
    const before = await count()
    const long = await startRun(
      admin,
      "e49",
      { question: "가".repeat(501) },
      "mock",
      null,
    )
    expect(long).toMatchObject({
      ok: false,
      code: "INVALID",
      reason: "too_long",
    })
    const empty = await startRun(
      admin,
      "e49",
      { question: "   " },
      "mock",
      null,
    )
    expect(empty).toMatchObject({ ok: false, code: "INVALID" })
    const ok500 = await startRun(
      admin,
      "e49",
      { question: "가".repeat(500) },
      "mock",
      null,
    )
    expect(ok500.ok).toBe(true)
    expect(await count()).toBe(before + 1)
  })

  it("1분에 5번까지 — 겹쳐 보낸 여덟 가운데 넘는 것은 CONFLICT too_many", async () => {
    await q(
      URL_A,
      "UPDATE agent_run SET started_at = started_at - interval '2 minutes' WHERE operator_id = 'demo-a'",
    )
    // 다른 연결이 질문 잠금(lib/agent/runs.ts)을 쥐고 두 클라이언트가 모두 막힌 뒤 풂 — 그냥 겹쳐 부르면 앞 트랜잭션이 먼저 끝나 잠금 없이도 통과(게이트-38)
    // 클라이언트를 먼저 붙임 — 첫 연결은 잠금을 쥔 동안 붙지 않았다(R-081 관찰)
    await db.$queryRaw`SELECT 1`
    await db2.$queryRaw`SELECT 1`
    const rs = await withHeldLock(
      URL_A,
      {
        sql: "SELECT pg_advisory_xact_lock(hashtext($1))",
        params: ["agent-ask|demo-a"],
      },
      2,
      () =>
        Promise.all(
          Array.from({ length: 8 }, (_, i) =>
            startRun(
              i % 2 ? { ...admin, db: db2 } : admin,
              `e49-${i}`,
              { question: `질문 ${i}` },
              "mock",
              null,
            ),
          ),
        ),
    )
    expect(rs.filter((r) => r.ok)).toHaveLength(5)
    expect(rs.filter((r) => !r.ok)).toEqual(
      Array(3).fill({ ok: false, code: "CONFLICT", reason: "too_many" }),
    )
    expect(await count()).toBe(5)
  })

  it("없는 대화 ID → NOT_FOUND", async () => {
    await q(
      URL_A,
      "UPDATE agent_run SET started_at = started_at - interval '2 minutes' WHERE operator_id = 'demo-a'",
    )
    const r = await startRun(
      admin,
      "e49",
      {
        question: "어제 매출은?",
        conversationId: "00000000-0000-4000-8000-000000000000",
      },
      "mock",
      null,
    )
    expect(r).toMatchObject({ ok: false, code: "NOT_FOUND" })
  })
})

describe("T-51 말로 묻고 답을 받는다 — 답의 숫자 = 같은 기간 집계 SQL · 다른 고객사를 읽지 못함", () => {
  const SEED_TODAY = "2026-12-05" // test/sales-seed.mjs가 2026-11-30 – 12-02에 넣음 → 「지난 7일」이 그 날들을 덮게
  const seven = { from: "2026-11-28", to: "2026-12-04" }

  it("모의 모드 「지난 7일 매출 · 광고비」 → 답의 금액 = totals()(통합 매출 합) · 근거 표도 같음", async () => {
    await seedSales(db, URL_A)
    const r = await startRun(
      admin,
      "t51",
      { question: "지난 7일 매출과 광고비는?" },
      "mock",
      null,
    )
    if (!r.ok) throw new Error("실행을 못 만듦")
    await runAgent(db, r.data.runId, {
      model: mockModel(SEED_TODAY),
      http: noHttp,
      today: SEED_TODAY,
    })
    const v = await readRun(db, r.data.runId)
    if (!v.ok) throw new Error("못 읽음")
    const t = await totals(
      db,
      { brand: "all", campaign: null, product: null, status: null },
      seven,
    )
    const won = (/** @type {bigint} */ x) =>
      `${Number(x).toLocaleString("ko-KR")}원`
    expect(t.sales).toBeGreaterThan(0n)
    expect(t.adCost).toBeGreaterThan(0n)
    expect(v.data.status).toBe("done")
    expect(v.data.answer).toContain(`매출: ${won(t.sales)}`)
    expect(v.data.answer).toContain(`광고비: ${won(t.adCost)}`)
    expect(v.data.unverified).toEqual([])
    expect(v.data.evidence).toEqual([
      expect.objectContaining({
        metric: "sales",
        ...seven,
        value: Number(t.sales),
      }),
      expect.objectContaining({
        metric: "ad_cost",
        ...seven,
        value: Number(t.adCost),
      }),
    ])
    await q(
      URL_A,
      "UPDATE agent_run SET started_at = started_at - interval '2 minutes' WHERE id = $1::uuid",
      [r.data.runId],
    )
  })

  it("같은 도구를 고객사 B 세션 DB로 부르면 B의 숫자 — 입력에 고객사가 없어 A를 고를 수 없음", async () => {
    const ctxB = {
      db: dbB,
      runId: "00000000-0000-4000-8000-000000000000",
      today: SEED_TODAY,
      http: noHttp,
      now: Date.now,
    }
    const out = /** @type {any} */ (
      await runTool(ctxB, "read_metrics", {
        ...seven,
        metrics: ["sales"],
        tenant: "a",
      })
    )
    const tB = await totals(
      dbB,
      { brand: "all", campaign: null, product: null, status: null },
      seven,
    )
    expect(out.ok).toBe(true)
    // 받은 매출 줄이 없으면 0이 아니라 null(R-366 — 화면 지표 칸과 같은 규칙)
    expect(out.result.total.sales).toBe(
      tB.salesRows > 0 ? Number(tB.sales) : null,
    )
    // A의 브랜드 이름을 넣어도 B에 없으면 「없는 브랜드」
    const brandsA = await q(URL_A, "SELECT name FROM brand ORDER BY id")
    const brandsB = (await q(env.DATABASE_URL_B, "SELECT name FROM brand")).map(
      (/** @type {any} */ b) => b.name,
    )
    const onlyA = brandsA
      .map((/** @type {any} */ b) => b.name)
      .find((/** @type {string} */ n) => !brandsB.includes(n))
    if (onlyA) {
      const o = /** @type {any} */ (
        await runTool(ctxB, "read_metrics", {
          ...seven,
          metrics: ["sales"],
          brand: onlyA,
        })
      )
      expect(o.error).toMatch(/브랜드가 없습니다/)
    }
  })
})

describe("T-88 다른 고객사 기록은 「찾을 수 없습니다」", () => {
  it("고객사 A의 실행 ID를 고객사 B 세션 DB로 읽으면 NOT_FOUND · 꼴이 틀린 ID도", async () => {
    const r = await startRun(
      admin,
      "t88",
      { question: "어제 매출은?" },
      "mock",
      null,
    )
    if (!r.ok) throw new Error("실행을 못 만듦")
    expect(await readRun(dbB, r.data.runId)).toEqual({
      ok: false,
      code: "NOT_FOUND",
    })
    expect(await readRun(db, "not-a-uuid")).toEqual({
      ok: false,
      code: "NOT_FOUND",
    })
    expect((await readRun(db, r.data.runId)).ok).toBe(true)
  })

  it("90초 넘게 running인 실행은 읽을 때 timeout으로 끝남(after()가 끝내지 못한 경우)", async () => {
    const r = await startRun(
      admin,
      "t88-stale",
      { question: "어제 매출은?" },
      "mock",
      null,
    )
    if (!r.ok) throw new Error("실행을 못 만듦")
    await q(
      URL_A,
      "UPDATE agent_run SET started_at = now() - interval '3 minutes' WHERE id = $1::uuid",
      [r.data.runId],
    )
    const v = await readRun(db, r.data.runId)
    expect(v.ok && [v.data.status, v.data.errorType]).toEqual([
      "failed",
      "timeout",
    ])
  })
})
