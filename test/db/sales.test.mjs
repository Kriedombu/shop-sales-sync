// 먼저 순서 7 판정 표 S(통합 매출 숫자 — plan a7-plan.md) · T-41 · T-49 · T-50 · T-52 · T-54 · T-57 · T-58 · T-61 · T-62 · T-63 · T-64의 DB 몫
// 실제 쓰기 경로(writePage → 판 규칙 → 7단계 집계)로 원본을 넣고, 읽기 함수(lib/sales/read.ts)의 숫자가
// ① 손으로 셈한 값 ② 지금 판(current_version ⋈ raw_record)에서 다시 센 SQL과 같은지 본다
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { campaignGroup, orderGroups } from "../../lib/collect/sources.mjs"
import { claim, enqueue, finish, writePage } from "../../lib/collect/queue.mjs"
import { totalsDiff } from "../../lib/collect/totals.mjs"
import { parseSalesQuery } from "../../lib/sales/query"
import {
  ads,
  channels,
  products,
  summary,
  targetProgress,
  totals,
  trend,
} from "../../lib/sales/read"
import { setCost, setTarget } from "../../lib/settings/write"
import {
  accountId,
  newDb,
  q,
  resetQueue,
  resetSettings,
} from "../collect-kit.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const db = newDb(URL_A, "sss-sales")
const TODAY = "2026-12-19"
const admin = { db, operatorId: "demo-a", tenant: "a" }
const ctx = { tenant: "a", requestId: "sales-seed", workerId: "w-sales" }

/** @param {Record<string, string>} params */
const query = (params) => {
  const r = parseSalesQuery(params, TODAY)
  if (!r.ok) throw new Error(r.error)
  return r.value
}

/**
 * 원본 한 줄(곳의 판 정보 꼴에 맞춤)
 * @param {string} id
 * @param {string} day
 * @param {number} amount
 * @param {{ cancelled?: boolean, lines?: { key: string, name: string, amount: number, qty: number }[],
 *   ad?: { campaign: string, impressions: number, clicks: number, reported: number }, at?: string }} [o]
 */
function raw(id, day, amount, o = {}) {
  const ad = o.ad
  return {
    external_id: id,
    revision: o.at || ad ? null : 1,
    revised_at: o.at ?? null,
    settled_on: null,
    occurred_at: `${day}T01:00:00.000Z`,
    business_day: day,
    amount_won: o.cancelled ? 0 : amount,
    metrics: ad
      ? { impressions: ad.impressions, clicks: ad.clicks }
      : o.cancelled
        ? { status: "cancelled" }
        : {},
    groups: ad
      ? campaignGroup(ad.campaign, {
          amount_won: amount,
          impressions: ad.impressions,
          clicks: ad.clicks,
          reported_value_won: ad.reported,
        })
      : orderGroups(amount, Boolean(o.cancelled), o.lines ?? []),
    body: { id, day, amount, o },
  }
}

/** 계정 하나에 원본을 쓰고 작업을 끝냄(watermark 함께) */
async function seed(
  /** @type {string} */ brand,
  /** @type {string} */ source,
  /** @type {ReturnType<typeof raw>[]} */ rows,
  /** @type {Record<string, unknown>} */ watermark,
) {
  const acc = await accountId(URL_A, brand, source)
  await enqueue(db, {
    kind: "manual",
    requestId: `seed-${brand}-${source}`,
    accountIds: [acc],
    window: {
      from: new Date("2026-11-20T00:00:00Z"),
      to: new Date("2026-12-03T00:00:00Z"),
    },
  })
  const job = await claim(db, ctx)
  if (!job) throw new Error("작업 없음")
  // M은 판 규칙 1(version)이므로 revision을 씀
  const fixed = rows.map((r) => (source === "ad-m" ? { ...r, revision: 1 } : r))
  await writePage(db, ctx, job, {
    rows: fixed,
    cursorBefore: {},
    cursorAfter: { done: true },
    notes: [],
  })
  await finish(db, ctx, job, watermark)
}

const P = (/** @type {string} */ k) => ({
  key: `A1-0${k}`,
  name: `브랜드 A1 상품 0${k}`,
})

beforeAll(async () => {
  Object.assign(process.env, env)
  await resetQueue(URL_A)
  await resetSettings(URL_A)
  const done = (/** @type {string} */ to) => ({
    last_success_at: "2026-12-03T00:00:00.000Z",
    last_window_to: to,
  })
  await seed(
    "b1",
    "mall-p",
    [
      raw("P0", "2026-11-30", 8000),
      raw("P1", "2026-12-01", 10000, {
        lines: [
          { ...P("1"), amount: 6000, qty: 2 },
          { ...P("2"), amount: 4000, qty: 1 },
        ],
      }),
      raw("P2", "2026-12-01", 5000, {
        cancelled: true,
        lines: [{ ...P("1"), amount: 5000, qty: 1 }],
      }),
      raw("P3", "2026-12-02", 7000, {
        lines: [{ ...P("2"), amount: 3000, qty: 1 }],
      }),
    ],
    done("2026-12-02"),
  )
  await seed(
    "b1",
    "mall-c",
    [
      raw("1", "2026-12-01", 3000, {
        at: "2026-12-01T02:00:00.000Z",
        lines: [{ ...P("3"), amount: 3000, qty: 1 }],
      }),
    ],
    {
      last_success_at: "2026-12-03T00:00:00.000Z",
      last_window_to: "2026-12-02T15:00:00Z",
    },
  )
  await seed(
    "b2",
    "mall-p",
    [raw("Q1", "2026-12-01", 20000)],
    done("2026-12-01"),
  )
  await seed(
    "b1",
    "ad-g",
    [
      raw("G0|2026-11-30", "2026-11-30", 1000, {
        ad: { campaign: "G1-C1", impressions: 10, clicks: 1, reported: 500 },
      }),
      raw("G1|2026-12-01", "2026-12-01", 2000, {
        ad: { campaign: "G1-C1", impressions: 100, clicks: 10, reported: 8000 },
      }),
      raw("G2|2026-12-02", "2026-12-02", 1000, {
        ad: { campaign: "G1-C2", impressions: 50, clicks: 5, reported: 2000 },
      }),
    ],
    done("2026-12-02"),
  )
  await seed(
    "b2",
    "ad-m",
    [
      raw("M1|2026-12-01", "2026-12-01", 4000, {
        ad: {
          campaign: "M2-C1",
          impressions: 200,
          clicks: 20,
          reported: 10000,
        },
      }),
    ],
    done("2026-12-02"),
  )
  expect(await totalsDiff(db)).toEqual([])
})

afterAll(async () => {
  await resetQueue(URL_A)
  await resetSettings(URL_A)
  await db.$disconnect()
})

describe("통합 매출 숫자 — 비용 없음", () => {
  it("지표 넷 · 매체 보고 · 비교 증감(바로 앞 같은 길이) · 취소 반영 (T-41 · T-49 · T-58 · T-61)", async () => {
    const s = await summary(db, query({ from: "2026-12-01", to: "2026-12-02" }))
    expect(s.compare).toEqual({ from: "2026-11-29", to: "2026-11-30" })
    expect(s.hasData).toBe(true)
    expect(s.noCosts).toBe(true)
    expect(s.metrics.sales).toEqual({ value: 40000n, change: "400.0" })
    expect(s.metrics.ad_cost).toEqual({ value: 7000n, change: "600.0" })
    expect(s.metrics.roas).toEqual({ value: "5.71", change: "-28.6" })
    expect(s.metrics.simple_profit).toEqual({ value: 33000n, change: "371.4" })
    expect(s.metrics.reported_roas).toEqual({ value: "2.86", change: "472.0" }) // 0.50 → 2.86
    expect(s.metrics.net_profit.value).toBeNull()
    expect(s.metrics.contribution.value).toBeNull()
    expect(s.metrics.breakeven_roas.value).toBeNull()
    expect(s.orders).toBe(5n)
    expect(s.cancelled).toEqual({ count: 1n, orig: 5000n })
  })

  it("화면 숫자 = 지금 판에서 다시 센 SQL (T-41)", async () => {
    const t = await totals(
      db,
      { brand: "all", campaign: null, product: null, status: null },
      { from: "2026-12-01", to: "2026-12-02" },
    )
    const [re] = await q(
      URL_A,
      `SELECT sum(cv.amount_won) FILTER (WHERE s.kind = 'sales')::text AS sales,
         sum(cv.amount_won) FILTER (WHERE s.kind = 'ad')::text AS ad,
         count(*) FILTER (WHERE s.kind = 'sales')::int AS orders,
         count(*) FILTER (WHERE r.groups->0->>'status' = 'cancelled')::int AS cancelled
       FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
         JOIN source_account a ON a.id = cv.account_id JOIN source s ON s.code = a.source_code
       WHERE cv.business_day BETWEEN '2026-12-01' AND '2026-12-02'`,
    )
    expect({
      sales: String(t.sales),
      ad: String(t.adCost),
      orders: Number(t.orders),
      cancelled: Number(t.cancelledCount),
    }).toEqual(re)
  })

  it("비교 기간에 줄이 없으면 증감 「—」 · 비교 없음 (T-49)", async () => {
    const s = await summary(
      db,
      query({ from: "2026-12-01", to: "2026-12-02", compare: "yoy" }),
    )
    expect(s.compare).toEqual({ from: "2025-12-01", to: "2025-12-02" })
    expect(s.metrics.sales.change).toBeNull()
    const none = await summary(
      db,
      query({ from: "2026-12-01", to: "2026-12-02", compare: "none" }),
    )
    expect(none.compare).toBeNull()
    expect(none.metrics.sales).toEqual({ value: 40000n, change: null })
  })

  it("부가세 제외는 금액마다 round(÷ 1.1) · 비율은 그대로 (T-64)", async () => {
    const s = await summary(
      db,
      query({ from: "2026-12-01", to: "2026-12-02", vat: "excl" }),
    )
    expect(s.metrics.sales.value).toBe(36364n) // 40000 ÷ 1.1 = 36363.6
    expect(s.metrics.ad_cost.value).toBe(6364n) // 6363.6
    expect(s.metrics.simple_profit.value).toBe(30000n)
    expect(s.metrics.roas.value).toBe("5.71")
  })

  it("거르기: 브랜드 · 상품 · 상품 정보 없음 · 주문 상태 · 캠페인 = 같은 조건 SQL (T-57)", async () => {
    const at = (/** @type {Record<string, string>} */ p) =>
      totals(db, query({ from: "2026-12-01", to: "2026-12-02", ...p }), {
        from: "2026-12-01",
        to: "2026-12-02",
      })
    const b2 = await at({ brand: "b2" })
    expect([b2.sales, b2.adCost]).toEqual([20000n, 4000n])
    const a101 = await at({ product: "A1-01" })
    expect([
      a101.sales,
      a101.orders,
      a101.cancelledCount,
      a101.cancelledOrig,
    ]).toEqual([6000n, 2n, 1n, 5000n])
    const none = await at({ product: "none" })
    expect([none.sales, none.orders]).toEqual([24000n, 2n])
    const cancelled = await at({ status: "cancelled" })
    expect([
      cancelled.sales,
      cancelled.orders,
      cancelled.cancelledOrig,
    ]).toEqual([0n, 1n, 5000n])
    const normal = await at({ status: "normal" })
    expect([normal.sales, normal.orders, normal.cancelledCount]).toEqual([
      40000n,
      4n,
      0n,
    ])
    const c1 = await at({ campaign: "G1-C1" })
    expect([c1.adCost, c1.reported, c1.impressions]).toEqual([
      2000n,
      8000n,
      100n,
    ])
    // 같은 조건을 원본 묶음 줄에서 다시 셈
    const [re] = await q(
      URL_A,
      `SELECT sum((g->>'amount_won')::bigint)::text AS amt, count(*)::int AS n
       FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id, jsonb_array_elements(r.groups) g
       WHERE cv.business_day BETWEEN '2026-12-01' AND '2026-12-02' AND g->>'key' = 'A1-01'`,
    )
    expect({ amt: String(a101.sales), n: Number(a101.orders) }).toEqual(re)
  })

  it("상품별 표: 매출 큰 것부터 · 상품 정보 없음은 맨 끝 · 상품별 합 = 채널 합 (T-52)", async () => {
    const qq = query({ from: "2026-12-01", to: "2026-12-02" })
    const rows = await products(db, qq)
    expect(
      rows.map((r) => [r.key, r.sales, r.orders, r.quantity, r.cancelledCount]),
    ).toEqual([
      ["A1-02", 7000n, 2n, 2n, 0n],
      ["A1-01", 6000n, 2n, 3n, 1n],
      ["A1-03", 3000n, 1n, 1n, 0n],
      ["none", 24000n, 2n, 0n, 0n],
    ])
    const ch = await channels(db, qq, TODAY)
    const sum = (/** @type {{ sales: bigint }[]} */ xs) =>
      xs.reduce((a, x) => a + x.sales, 0n)
    expect(sum(rows)).toBe(sum(ch))
  })

  it("채널별 · 매체별 표: 곳마다 · 데이터 없는 곳도 줄 · 상태 · 「○○까지 반영됨」 (T-62)", async () => {
    const qq = query({ from: "2026-12-01", to: "2026-12-02" })
    const ch = await channels(db, qq, TODAY)
    expect(
      ch.map((r) => [r.source, r.sales, r.orders, r.cancelledCount, r.status]),
    ).toEqual([
      ["mall-c", 3000n, 1n, 0n, "ok"],
      ["mall-l", 0n, 0n, 0n, "ok"],
      ["mall-o", 0n, 0n, 0n, "ok"],
      ["mall-p", 37000n, 4n, 1n, "ok"],
    ])
    // mall-p: b1은 12-02 · b2는 12-01까지 → 가장 이른 날 · 받은 적 없는 곳(mall-l)은 없음
    expect(ch.find((r) => r.source === "mall-p")?.reflectedThrough).toBe(
      "2026-12-01",
    )
    expect(ch.find((r) => r.source === "mall-l")?.reflectedThrough).toBeNull()
    const b1 = await channels(
      db,
      query({ from: "2026-12-01", to: "2026-12-02", brand: "b1" }),
      TODAY,
    )
    expect(b1.find((r) => r.source === "mall-c")?.reflectedThrough).toBe(
      "2026-12-02",
    )
    expect(b1.find((r) => r.source === "mall-p")?.reflectedThrough).toBe(
      "2026-12-02",
    )
    const ad = await ads(db, qq, TODAY)
    expect(
      ad.map((r) => [
        r.source,
        r.adCost,
        r.impressions,
        r.clicks,
        r.reported,
        r.reportedRoas,
      ]),
    ).toEqual([
      ["ad-g", 3000n, 150n, 15n, 10000n, "3.33"],
      ["ad-m", 4000n, 200n, 20n, 10000n, "2.50"],
    ])
  })

  it("곳의 상태는 계정마다 가장 최근 작업 — 앞서 끝내 실패했어도 뒤에 끝나면 정상 (T-62)", async () => {
    const acc = await accountId(URL_A, "b1", "mall-l")
    const qq = query({ from: "2026-12-01", to: "2026-12-02", brand: "b1" })
    const job = (/** @type {string} */ status, /** @type {number} */ ago) =>
      q(
        URL_A,
        `INSERT INTO collect_job (account_id, kind, dedupe_key, window_from, window_to, status, created_at)
         VALUES ($1, 'manual', $2, now() - interval '1 day', now(), $3::job_status, now() - $4 * interval '1 minute')`,
        [acc, `state-${status}-${ago}`, status, ago],
      )
    const mallL = async () =>
      (await channels(db, qq, TODAY)).find((r) => r.source === "mall-l")?.status
    try {
      await job("failed_final", 30)
      expect(await mallL()).toBe("failed")
      await job("done", 20)
      expect(await mallL()).toBe("ok")
      await job("retry_wait", 10)
      expect(await mallL()).toBe("retry")
    } finally {
      await q(URL_A, "DELETE FROM collect_job WHERE dedupe_key LIKE 'state-%'")
    }
  })

  it("일 · 주(월요일 시작) · 월 묶음: 기간 밖의 날은 넣지 않음 · 묶음 합 = 일별 합 (T-54)", async () => {
    const base = { from: "2026-11-29", to: "2026-12-02", compare: "none" }
    const day = await trend(db, query(base), TODAY)
    expect(day.map((r) => [r.bucket, r.sales, r.adCost])).toEqual([
      ["2026-11-29", 0n, 0n],
      ["2026-11-30", 8000n, 1000n],
      ["2026-12-01", 33000n, 6000n],
      ["2026-12-02", 7000n, 1000n],
    ])
    const week = await trend(db, query({ ...base, group: "week" }), TODAY)
    expect(
      week.map((r) => [r.bucket, r.from, r.to, r.sales, r.adCost]),
    ).toEqual([
      ["2026-11-23", "2026-11-29", "2026-11-29", 0n, 0n],
      ["2026-11-30", "2026-11-30", "2026-12-02", 48000n, 8000n],
    ])
    const month = await trend(db, query({ ...base, group: "month" }), TODAY)
    expect(month.map((r) => [r.bucket, r.from, r.to, r.sales])).toEqual([
      ["2026-11-01", "2026-11-29", "2026-11-30", 8000n],
      ["2026-12-01", "2026-12-01", "2026-12-02", 40000n],
    ])
    const sum = (/** @type {{ sales: bigint }[]} */ xs) =>
      xs.reduce((a, x) => a + x.sales, 0n)
    expect(sum(week)).toBe(sum(day))
    expect(sum(month)).toBe(sum(day))
  })

  it("추이: 한 날을 고르면 그날까지 7일 · 비교 기간을 같은 자리로 겹침", async () => {
    const rows = await trend(
      db,
      query({ from: "2026-12-02", to: "2026-12-02" }),
      TODAY,
    )
    expect(rows.map((r) => r.bucket)).toEqual([
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ])
    const two = await trend(
      db,
      query({ from: "2026-12-01", to: "2026-12-02" }),
      TODAY,
    )
    expect(two.map((r) => [r.bucket, r.sales, r.compareSales])).toEqual([
      ["2026-12-01", 33000n, 0n],
      ["2026-12-02", 7000n, 8000n],
    ])
  })
})

describe("통합 매출 숫자 — 비용 · 목표를 넣은 뒤", () => {
  beforeAll(async () => {
    const cost = (/** @type {Record<string, unknown>} */ c) =>
      setCost(admin, "seed", c)
    // 수수료: mall-p는 12-02부터(12-01은 넣지 않음) · mall-c 5% · 원가율: b1 40%(b2 없음) · 배송비: b1 3,000원(12-01부터)
    await cost({
      kind: "fee_rate",
      target: "mall-p",
      value: 10,
      effectiveFrom: "2026-12-02",
    })
    await cost({
      kind: "fee_rate",
      target: "mall-c",
      value: 5,
      effectiveFrom: "2026-11-01",
    })
    await cost({
      kind: "cogs_rate",
      target: "b1",
      value: 40,
      effectiveFrom: "2026-11-01",
    })
    await cost({
      kind: "shipping_won",
      target: "b1",
      value: 3000,
      effectiveFrom: "2026-12-01",
    })
    // 적용 시작일 뒤의 값은 지난날에 번지지 않음
    await cost({
      kind: "cogs_rate",
      target: "b1",
      value: 90,
      effectiveFrom: "2026-12-03",
    })
    const target = (/** @type {Record<string, unknown>} */ t) =>
      setTarget(admin, "seed", t)
    await target({
      brand: "b1",
      month: "2026-12",
      metric: "sales",
      value: 100000,
    })
    await target({
      brand: "b1",
      month: "2026-12",
      metric: "ad_cost",
      value: 10000,
    })
    await target({ brand: "b1", month: "2026-12", metric: "roas", value: 2 })
    await target({
      brand: "b2",
      month: "2026-12",
      metric: "sales",
      value: 50000,
    })
  })

  it("원가 · 수수료 · 배송비는 그날 적용 값으로 · 공헌이익 · 순이익 · 손익분기 · 넣지 않은 항목 (T-50 · T-64)", async () => {
    const s = await summary(db, query({ from: "2026-12-01", to: "2026-12-02" }))
    expect(s.noCosts).toBe(false)
    // 원가 (10000 + 7000 + 3000) × 40% = 8000 · 수수료 7000 × 10% + 3000 × 5% = 850 · 배송비 (1 + 1 + 1) × 3000
    expect(s.costs).toEqual({
      cogs: 8000n,
      fee: 850n,
      shipping: 9000n,
      missing: { cogs: true, fee: true, shipping: true },
    })
    expect(s.metrics.contribution.value).toBe(22150n)
    expect(s.metrics.net_profit.value).toBe(15150n)
    expect(s.metrics.breakeven_roas.value).toBe("1.81")
    const b1 = await summary(
      db,
      query({ from: "2026-12-02", to: "2026-12-02", brand: "b1" }),
    )
    expect(b1.costs).toEqual({
      cogs: 2800n,
      fee: 700n,
      shipping: 3000n,
      missing: { cogs: false, fee: false, shipping: false },
    })
  })

  it("목표 진도: 달 1일부터 기간 끝까지 · 전체는 두 브랜드 목표가 모두 있는 금액만 · 비율은 한 브랜드만 (T-63)", async () => {
    const all = await targetProgress(
      db,
      query({ from: "2026-12-01", to: "2026-12-02" }),
    )
    expect(all).toEqual([
      {
        metric: "sales",
        month: "2026-12",
        actual: 40000n,
        target: "150000",
        pct: "26.7",
      },
    ])
    const b1 = await targetProgress(
      db,
      query({ from: "2026-12-02", to: "2026-12-02", brand: "b1" }),
    )
    expect(b1).toEqual([
      {
        metric: "sales",
        month: "2026-12",
        actual: 20000n,
        target: "100000",
        pct: "20.0",
      },
      {
        metric: "ad_cost",
        month: "2026-12",
        actual: 3000n,
        target: "10000",
        pct: "30.0",
      },
      {
        metric: "roas",
        month: "2026-12",
        actual: "6.67",
        target: "2.00",
        pct: "333.5",
      },
    ])
    const none = await targetProgress(
      db,
      query({ from: "2026-11-30", to: "2026-11-30" }),
    )
    expect(none).toEqual([])
  })
})
