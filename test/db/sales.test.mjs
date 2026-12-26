// 먼저 순서 7 판정 표 S(통합 매출 숫자 — plan a7-plan.md) · T-41 · T-49 · T-50 · T-52 · T-54 · T-57 · T-58 · T-61 · T-62 · T-63 · T-64의 DB 몫
// 실제 쓰기 경로(writePage → 판 규칙 → 7단계 집계)로 원본을 넣고, 읽기 함수(lib/sales/read.ts)의 숫자가
// ① 손으로 셈한 값 ② 지금 판(current_version ⋈ raw_record)에서 다시 센 SQL과 같은지 본다
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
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
import { seedSales } from "../sales-seed.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const db = newDb(URL_A, "sss-sales")
const TODAY = "2026-12-19"
const admin = { db, operatorId: "demo-a", tenant: "a" }

/** @param {Record<string, string>} params */
const query = (params) => {
  const r = parseSalesQuery(params, TODAY)
  if (!r.ok) throw new Error(r.error)
  return r.value
}

beforeAll(async () => {
  Object.assign(process.env, env)
  await seedSales(db, URL_A)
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
    // 상품과 주문 상태를 함께(묶음 집계 길) — A1-01은 정상 1건(6000) · 취소 1건(원래 5000)
    const a101c = await at({ product: "A1-01", status: "cancelled" })
    expect([a101c.sales, a101c.orders, a101c.cancelledOrig]).toEqual([
      0n,
      1n,
      5000n,
    ])
    const a101n = await at({ product: "A1-01", status: "normal" })
    expect([a101n.sales, a101n.orders, a101n.cancelledCount]).toEqual([
      6000n,
      1n,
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

  it("T-57 캠페인 · 상품 · 주문 상태 거르기는 한쪽에만 걸려 섞은 지표(ROAS · 간이 손익 · 순이익)를 내지 않음 · 매체 보고 ROAS는 냄(R-349 · R-364)", async () => {
    const p = { from: "2026-12-01", to: "2026-12-02" }
    const whole = await summary(db, query(p))
    const camp = await summary(db, query({ ...p, campaign: "G1-C1" }))
    const prod = await summary(db, query({ ...p, product: "A1-01" }))
    const canc = await summary(db, query({ ...p, status: "cancelled" }))
    const norm = await summary(db, query({ ...p, status: "normal" }))
    expect([
      whole.oneSided,
      camp.oneSided,
      prod.oneSided,
      canc.oneSided,
      norm.oneSided,
    ]).toEqual([null, "campaign", "product", "status", "status"])
    // 주문 상태는 매출에만 걸림 — 광고비는 전체 그대로(블랙박스 6회차: 취소 주문 매출 0원 − 전체 광고비 = 간이 손익 음수 · ROAS 0.00배)
    for (const s of [canc, norm])
      expect(s.metrics.ad_cost.value).toBe(whole.metrics.ad_cost.value)
    for (const s of [camp, prod, canc, norm])
      for (const k of /** @type {const} */ ([
        "roas",
        "simple_profit",
        "net_profit",
      ]))
        expect(s.metrics[k], k).toEqual({ value: null, change: null })
    // 거른 쪽은 걸리고 다른 쪽은 전체 그대로(그래서 섞지 않음)
    expect(camp.metrics.ad_cost.value).toBe(2000n)
    expect(camp.metrics.sales.value).toBe(whole.metrics.sales.value)
    expect(prod.metrics.sales.value).toBe(6000n)
    expect(prod.metrics.ad_cost.value).toBe(whole.metrics.ad_cost.value)
    // 매체 보고 ROAS는 캠페인의 보고 전환 ÷ 캠페인 광고비라 그대로 냄
    expect(camp.metrics.reported_roas.value).toBe("4.00")
    expect(whole.metrics.roas.value).not.toBeNull()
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

  it("T-62 받은 줄이 없는 곳 · 날은 0원과 가름 — 줄 수 · 묶음의 매출 · 광고 줄 있음(화면 「—」와 까닭 · 파일 빈칸 · R-359)", async () => {
    // 고치기 전: 표는 합만 받아 받은 줄 없는 곳 · 날을 「0원 · 정상」으로 보였다(블랙박스 5회차 — 상품 거르기의 모의몰 L · O · 데이터 없는 기간의 추이 0원)
    const qq = query({ from: "2026-12-01", to: "2026-12-02" })
    expect(
      (await channels(db, qq, TODAY)).map((r) => [r.source, r.rows > 0]),
    ).toEqual([
      ["mall-c", true],
      ["mall-l", false],
      ["mall-o", false],
      ["mall-p", true],
    ])
    expect((await ads(db, qq, TODAY)).map((r) => r.rows > 0)).toEqual([
      true,
      true,
    ])
    // 상품 하나로 거르면 그 상품 줄이 없는 곳은 줄 0(합이 0원이어도 「받은 줄 있음」과 가름)
    const prod = await channels(
      db,
      query({ from: "2026-11-30", to: "2026-12-02", product: "A1-01" }),
      TODAY,
    )
    for (const r of prod) expect(r.rows > 0).toBe(r.orders > 0n)
    expect(prod.some((r) => r.rows === 0)).toBe(true)
    expect(prod.some((r) => r.rows > 0)).toBe(true)
    // 데이터가 없는 기간: 표 줄 모두 0 · 추이 묶음 모두 「받은 줄 없음」 · 비교도 null(0원 아님)
    const old = query({ from: "2026-09-01", to: "2026-09-07" })
    expect((await channels(db, old, TODAY)).every((r) => r.rows === 0)).toBe(
      true,
    )
    expect((await ads(db, old, TODAY)).every((r) => r.rows === 0)).toBe(true)
    const empty = await trend(db, old, TODAY)
    expect(empty).toHaveLength(7)
    for (const r of empty) {
      expect([r.hasSales, r.hasAd, r.compareSales, r.compareAdCost]).toEqual([
        false,
        false,
        null,
        null,
      ])
    }
    // 한 날(12-02)을 고르면 추이는 11-26 – 12-02 — 받은 날(11-30 – 12-02)만 줄 있음 · 앞 7일 비교는 모두 null
    const day = await trend(
      db,
      query({ from: "2026-12-02", to: "2026-12-02" }),
      TODAY,
    )
    expect(day.map((r) => [r.from, r.hasSales, r.hasAd])).toEqual([
      ["2026-11-26", false, false],
      ["2026-11-27", false, false],
      ["2026-11-28", false, false],
      ["2026-11-29", false, false],
      ["2026-11-30", true, true],
      ["2026-12-01", true, true],
      ["2026-12-02", true, true],
    ])
    expect(day.every((r) => r.compareSales === null)).toBe(true)
  })

  it("T-62 매출 줄만 있고 광고 줄은 없는 날 — 광고비 · ROAS · 간이 손익 · 매체 보고 ROAS · 비교 증감 · 목표 진도는 0원으로 셈하지 않고 null(R-366)", async () => {
    // 고치기 전: 지표 칸은 두 쪽 줄 수를 더한 「받은 줄 있음」 하나로만 봐 오늘 하루(매출만 받음)의 광고비가 「0원 ▼100.0%」 · 간이 손익 = 매출이었다(블랙박스 7회차)
    // 브랜드 b2는 씨앗에 12-01 하루만 두 쪽이 있음 — 12-02 · 11-29에 매출 줄만 넣어 「매출만 받은 날」을 만든다
    const acc = await accountId(URL_A, "b2", "mall-p")
    for (const day of ["2026-12-02", "2026-11-29"])
      await q(
        URL_A,
        "INSERT INTO daily_total (account_id, business_day, amount_won, item_count) VALUES ($1::uuid, $2::date, 9000, 1)",
        [acc, day],
      )
    try {
      const s = await summary(
        db,
        query({ from: "2026-12-02", to: "2026-12-02", brand: "b2" }),
      )
      expect(s.has).toEqual({ sales: true, ad: false })
      expect(s.metrics.sales.value).toBe(9000n)
      for (const k of /** @type {const} */ ([
        "ad_cost",
        "roas",
        "simple_profit",
        "reported_roas",
      ]))
        expect([k, s.metrics[k]]).toEqual([k, { value: null, change: null }])
      // 앞 날(12-01)은 두 쪽 다 있음 — 매출 증감은 냄
      expect(s.metrics.sales.change).not.toBeNull()
      // 목표 진도(달 1일부터 기간 끝): 11월의 b2는 매출 줄(11-29)만 — 광고비 실적 · 진도 null(0원 · 0% 아님)
      await setTarget(admin, "seed", {
        brand: "b2",
        month: "2026-11",
        metric: "ad_cost",
        value: 100000,
      })
      await setTarget(admin, "seed", {
        brand: "b2",
        month: "2026-11",
        metric: "sales",
        value: 100000,
      })
      const tg = await targetProgress(
        db,
        query({ from: "2026-11-29", to: "2026-11-29", brand: "b2" }),
      )
      expect(
        tg.map((t) => [t.metric, t.actual === null, t.pct === null]),
      ).toEqual([
        ["sales", false, false],
        ["ad_cost", true, true],
      ])
    } finally {
      await q(
        URL_A,
        "DELETE FROM daily_total WHERE account_id = $1::uuid AND business_day IN (DATE '2026-12-02', DATE '2026-11-29')",
        [acc],
      )
      await resetSettings(URL_A)
    }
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
    // 비교 자리의 날 = 7일 앞의 같은 자리(칸의 비교 「전날」이 아님 — 화면 · 파일이 이 날을 함께 보임 · R-342)
    expect(rows.map((r) => [r.compareFrom, r.compareTo])[6]).toEqual([
      "2026-11-25",
      "2026-11-25",
    ])
    expect(rows[0].compareFrom).toBe("2026-11-19")
    const two = await trend(
      db,
      query({ from: "2026-12-01", to: "2026-12-02" }),
      TODAY,
    )
    expect(
      two.map((r) => [r.bucket, r.sales, r.compareSales, r.compareFrom]),
    ).toEqual([
      // 11-29는 받은 줄이 없어 비교 값은 0원이 아니라 null(R-359)
      ["2026-12-01", 33000n, null, "2026-11-29"],
      ["2026-12-02", 7000n, 8000n, "2026-11-30"],
    ])
  })

  it("T-54 추이 주 · 월 묶음의 비교 칸 = 이번 칸의 같은 자리 · 같은 날 수(R-346 — 순번 짝짓기면 6일 주가 1일과 짝)", async () => {
    const day = 86400000
    const back = (/** @type {string} */ d, /** @type {number} */ n) =>
      new Date(Date.parse(`${d}T00:00:00Z`) - n * day)
        .toISOString()
        .slice(0, 10)
    const len = (/** @type {string} */ a, /** @type {string} */ b) =>
      (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / day + 1
    const yearBack = (/** @type {string} */ d) =>
      `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`
    // 화요일에 시작해 첫 주가 6일 · 비교 기간은 일요일에 시작(공개 화면에서 본 꼴) · 월 묶음 · 지난해
    const periods = [
      { from: "2026-11-24", to: "2026-12-02" },
      { from: "2026-11-29", to: "2026-12-02" },
      { from: "2026-11-03", to: "2026-12-02" },
    ]
    for (const p of periods)
      for (const group of ["week", "month"])
        for (const compare of ["prev", "yoy"]) {
          const rows = await trend(db, query({ ...p, group, compare }), TODAY)
          const n = len(p.from, p.to)
          for (const r of rows) {
            const at = `${JSON.stringify(p)} ${group} ${compare} ${r.bucket}`
            expect(r.compareFrom, at).not.toBeNull()
            const want =
              compare === "prev"
                ? [back(r.from, n), back(r.to, n)]
                : [yearBack(r.from), yearBack(r.to)]
            expect([r.compareFrom, r.compareTo], at).toEqual(want)
            expect(len(r.compareFrom ?? "", r.compareTo ?? ""), at).toBe(
              len(r.from, r.to),
            )
          }
        }
    // 값도 옮긴 자리의 합: 11-29(일) – 12-02 주 묶음 · 바로 앞 4일(11-25 – 11-28)
    const wk = await trend(
      db,
      query({ from: "2026-11-29", to: "2026-12-02", group: "week" }),
      TODAY,
    )
    const daily = await trend(
      db,
      query({ from: "2026-11-25", to: "2026-11-28", compare: "none" }),
      TODAY,
    )
    // 옮긴 자리의 날들에 받은 줄이 하나도 없으면 비교 값은 null(R-359 — 0원과 가름)
    const sumOf = (/** @type {string[]} */ ...ds) => {
      const rs = daily.filter((r) => ds.includes(r.bucket))
      return rs.some((r) => r.hasSales)
        ? rs.reduce((a, r) => a + r.sales, 0n)
        : null
    }
    expect(wk.map((r) => [r.bucket, r.compareSales])).toEqual([
      ["2026-11-23", sumOf("2026-11-25")],
      ["2026-11-30", sumOf("2026-11-26", "2026-11-27", "2026-11-28")],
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
