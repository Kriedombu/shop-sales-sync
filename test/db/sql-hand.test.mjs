// 사람용 SQL 검산(pnpm sql:hand · scripts/sql/hand.mjs)이 화면 읽기와 같은 숫자를 내는지 — 실제 PostgreSQL.
// 검산 SQL은 화면 코드를 부르지 않고 명세 정의를 따로 적은 것이라, 화면 정의나 기본 기간이 바뀌면 이 시험이 빨강이 된다(사람이 견줄 숫자가 어긋나기 전에)
// 견주는 것: 통합 매출 「어제」(lib/sales/read totals · ratio2) · 입금 대조 기본 기간 요약 띠(lib/data/recon listRecon + reconQueryOf 기본값) ·
// 운영 지표 기본 기간(lib/data/metrics readMetrics + metricsRangeOf 기본값) · ① 원본은 있는데 지금 판 없음 · 집계 ≠ 지금 판 합을 잡는지
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { measure } from "../../scripts/sql/hand.mjs"
import { totals } from "../../lib/sales/read"
import { ratio2 } from "../../lib/sales/query"
import { listRecon } from "../../lib/data/recon"
import { reconQueryOf } from "../../lib/data/recon-query"
import { failRate, metricsRangeOf, readMetrics } from "../../lib/data/metrics"
import { accountId, newDb, pgConnect, q, resetQueue } from "../collect-kit.mjs"
import { seedSales } from "../sales-seed.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const db = newDb(URL_A, "sss-sql-hand")
// 씨앗 매출이 2026-11-30 – 12-02라 「어제」가 12-01이 되게
const TODAY = "2026-12-02"
let seq = 0

const kst = (/** @type {string} */ t) =>
  new Date(`${t.replace(" ", "T")}+09:00`)

/** 작업 하나(받은 시각 at · 걸린 초 sec) @param {{ account: string, status: string, at: Date, sec: number, fetched: number }} o */
async function job(o) {
  const [t] = await q(
    URL_A,
    "INSERT INTO trigger_log (request_id, kind, received_at, enqueued) VALUES ($1, 'manual', $2, 1) RETURNING id::text",
    [`sql-hand-${++seq}`, o.at],
  )
  const ended = ["done", "failed_final"].includes(o.status)
  await q(
    URL_A,
    `INSERT INTO collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to, status,
       fetched, created_at, started_at, finished_at)
     VALUES ($1, $2, 'cron', $3, $4, $4, $5::job_status, $6, $4, $4, $7)`,
    [
      o.account,
      t.id,
      `sql-hand-${seq}`,
      o.at,
      o.status,
      o.fetched,
      ended ? new Date(o.at.getTime() + o.sec * 1000) : null,
    ],
  )
}

/** 대조 건 하나 @param {{ status: string, refs?: number, pay?: string | null, recv?: string | null, exp?: number | null, rec?: number | null, diff?: number, resolved?: boolean }} o */
async function reconCase(o) {
  const refs = Array.from({ length: o.refs ?? 1 }, (_, i) => ({
    accountId: "00000000-0000-0000-0000-000000000000",
    settleId: `sql-hand-${seq}-${i}`,
  }))
  await q(
    URL_A,
    `INSERT INTO recon_case (case_key, status, source_code, statement_refs, pay_date, received_on,
       expected_won, received_won, diff_won, resolved_at, resolve_reason)
     VALUES ($1, $2, 'settle-p', $3::jsonb, $4::date, $5::date, $6, $7, $8, $9, $10)`,
    [
      `sql-hand-${++seq}`,
      o.status,
      JSON.stringify(refs),
      o.pay ?? null,
      o.recv ?? null,
      o.exp ?? null,
      o.rec ?? null,
      o.diff ?? 0,
      o.resolved ? new Date() : null,
      o.resolved ? "fee_adjust" : null,
    ],
  )
}

const clearRecon = () =>
  q(
    URL_A,
    "DELETE FROM recon_link; DELETE FROM recon_event; DELETE FROM recon_case",
  )

beforeAll(async () => {
  Object.assign(process.env, env)
  await seedSales(db, URL_A)
  await clearRecon()
  const acc = await accountId(URL_A, "b1", "mall-p")
  for (const o of [
    { status: "done", at: kst("2026-12-01 10:00:00"), sec: 2, fetched: 10 },
    { status: "done", at: kst("2026-12-01 10:05:00"), sec: 4, fetched: 20 },
    { status: "done", at: kst("2026-11-27 09:00:00"), sec: 7, fetched: 5 },
    {
      status: "failed_final",
      at: kst("2026-12-02 06:00:00"),
      sec: 10,
      fetched: 0,
    },
    { status: "running", at: kst("2026-12-02 07:00:00"), sec: 0, fetched: 3 },
    // 기본 7일(11-26 – 12-02) 밖
    { status: "done", at: kst("2026-11-25 23:00:00"), sec: 99, fetched: 99 },
  ])
    await job({ account: acc, ...o })
  for (const o of [
    { status: "matched", pay: "2026-12-01", exp: 10000, rec: 10000 },
    { status: "late", pay: "2026-11-20", exp: 5000, rec: 5000 },
    {
      status: "amount_diff",
      pay: "2026-11-25",
      exp: 8000,
      rec: 7000,
      diff: -1000,
    },
    {
      status: "amount_diff",
      pay: "2026-11-26",
      exp: 3000,
      rec: 3500,
      diff: 500,
      resolved: true,
    },
    {
      status: "no_statement",
      refs: 0,
      recv: "2026-11-28",
      rec: 2000,
      diff: 2000,
    },
    { status: "waiting", pay: "2026-12-02", exp: 4000, diff: -4000 },
    {
      status: "duplicate",
      refs: 2,
      pay: "2026-11-10",
      exp: 6000,
      rec: 12000,
      diff: 6000,
    },
    // 기본 30일(11-03 – 12-02) 밖
    { status: "matched", pay: "2026-10-01", exp: 99999, rec: 99999 },
  ])
    await reconCase(o)
})

afterAll(async () => {
  await clearRecon()
  await resetQueue(URL_A)
  await db.$disconnect()
})

describe("사람용 SQL 검산 = 화면 읽기(pnpm sql:hand)", () => {
  /** @type {import("../../scripts/sql/hand.mjs").Hand} */
  let h
  beforeAll(async () => {
    const c = await pgConnect(URL_A, "sss-sql-hand-pg")
    try {
      await c.query("BEGIN READ ONLY")
      h = await measure(c, TODAY)
      await c.query("ROLLBACK")
    } finally {
      await c.end()
    }
  })

  it("T-41 통합 매출 「어제」 = 화면 totals · ROAS · 간이 손익", async () => {
    const t = await totals(
      db,
      { brand: "all", campaign: null, product: null, status: null },
      { from: h.day, to: h.day },
    )
    expect(h.day).toBe("2026-12-01")
    expect(t.sales).toBeGreaterThan(0n)
    expect(t.adCost).toBeGreaterThan(0n)
    expect(h.sales).toBe(Number(t.sales))
    expect(h.ad).toBe(Number(t.adCost))
    expect(h.roas).toBe(ratio2(t.sales, t.adCost))
    expect(h.profit).toBe(Number(t.sales - t.adCost))
  })

  it("T-98 입금 대조 기본 기간 = 화면 요약 띠 · 기간 밖 · 처리한 건은 뺌", async () => {
    const qy = reconQueryOf({}, TODAY)
    const page = await listRecon({ db }, qy)
    expect({ from: h.recon.from, to: h.recon.to }).toEqual({
      from: qy.from,
      to: qy.to,
    })
    const { expected, expectedCount, matched, matchedCount, open, waiting } =
      h.recon
    const { kinds, diff } = h.recon
    const sum = {
      expected,
      expectedCount,
      matched,
      matchedCount,
      open,
      waiting,
      diff,
    }
    expect(sum).toEqual(page.summary)
    // 기대값을 따로도 셈 — 같은 틀림이 양쪽에 있어 서로 맞는 일을 막음
    expect(sum).toEqual({
      expected: 10000 + 5000 + 8000 + 3000 + 4000 + 6000,
      expectedCount: 6,
      matched: 10000 + 5000,
      matchedCount: 2,
      open: 3, // amount_diff 1 · no_statement · duplicate(처리한 amount_diff 뺌)
      waiting: 1,
      diff: -1000 + 500 + 6000,
    })
    expect(kinds).toEqual([
      { s: "amount_diff", n: 2 },
      { s: "duplicate", n: 1 },
      { s: "late", n: 1 },
      { s: "matched", n: 1 },
      { s: "no_statement", n: 1 },
      { s: "waiting", n: 1 },
    ])
  })

  it("T-100 운영 지표 기본 기간 = 화면 칸(실패율 · 처리 건수 · 중앙값 · p95)", async () => {
    const range = metricsRangeOf({}, TODAY)
    const m = await readMetrics({ db }, range)
    expect({ from: h.metrics.from, to: h.metrics.to }).toEqual({
      from: range.from,
      to: range.to,
    })
    expect({
      jobs: h.metrics.jobs,
      failed: h.metrics.failed,
      fetched: h.metrics.fetched,
      p50: h.metrics.p50,
      p95: h.metrics.p95,
    }).toEqual({
      jobs: m.total.jobs,
      failed: m.total.failed,
      fetched: m.total.fetched,
      p50: m.total.p50,
      p95: m.total.p95,
    })
    expect(h.metrics.rate).toBe(failRate(m.total))
    // 끝난 작업 넷(2 · 4 · 7 · 10초) · 도는 중 하나와 기간 밖은 뺌
    expect(h.metrics).toMatchObject({
      jobs: 4,
      failed: 1,
      fetched: 35,
      p50: 5.5,
      p95: 9.6,
      rate: 25,
    })
  })

  it("T-07 ① 씨앗은 0 · 원본만 있는 건과 집계가 어긋난 날을 잡음", async () => {
    expect({ dup: h.dup, miss: h.miss, agg: h.agg }).toEqual({
      dup: 0,
      miss: 0,
      agg: 0,
    })
    const c = await pgConnect(URL_A, "sss-sql-hand-inject")
    try {
      await c.query("BEGIN")
      const acc = await accountId(URL_A, "b1", "mall-p")
      await c.query(
        `INSERT INTO raw_record (account_id, external_id, business_day, amount_won, content_hash, body)
         VALUES ($1::uuid, 'sql-hand-orphan', '2026-12-01', 1, '\\x00'::bytea, '{}'::jsonb)`,
        [acc],
      )
      await c.query(
        "UPDATE daily_total SET amount_won = amount_won + 1 WHERE account_id = $1::uuid AND business_day = '2026-12-01'",
        [acc],
      )
      const bad = await measure(c, TODAY)
      expect({ miss: bad.miss, agg: bad.agg }).toEqual({ miss: 1, agg: 1 })
    } finally {
      await c.query("ROLLBACK")
      await c.end()
    }
  })
})
