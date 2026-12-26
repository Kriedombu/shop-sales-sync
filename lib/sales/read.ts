// SC-2 통합 매출 · 내보내기의 숫자(docs/spec/data-model.md 「통합 매출의 숫자」). 모두 집계 표에서 직접 쓴 SQL로 읽는다
// - 거르기 없음: daily_total · 상품 거르기: daily_group_total(상품 · 상품 정보 없음 줄) · 캠페인 거르기: daily_group_total(캠페인 줄)
// - 주문 상태만 거르면 daily_total로 충분하다(취소 주문은 0원 · 취소 주문 수는 cancelled_count)
// - 비용은 그날 적용되는 줄(effective_from ≤ 그날 가운데 가장 늦은 줄)을 붙여 날 · 브랜드 · 곳마다 곱한 뒤 기간 합을 반올림
// - 세션의 DB만 읽는다(고객사 인자 없음)
// 금액은 BigInt(원). 부가세 제외 · 비율 · 증감은 lib/sales/query.ts의 정수 도우미로 만든다
import { Prisma, type PrismaClient } from "@prisma/client"
import { capByFetch } from "../collect/time.mjs"
import {
  addDays,
  changePct,
  comparePeriod,
  daysBetween,
  missingSideOf,
  MIXED_METRICS,
  oneSidedOf,
  ratio2,
  trendPeriod,
  vatExcl,
  type FilterKey,
  type MetricKey,
  type SalesQuery,
  type SourceStatusKey,
} from "./query"

type Q = Pick<SalesQuery, "brand" | "campaign" | "product" | "status">
type Period = { from: string; to: string }

const brandIs = (q: Q) =>
  q.brand === "all" ? Prisma.sql`TRUE` : Prisma.sql`a.brand_id = ${q.brand}`

/** 표에 줄을 둘 곳: API 곳은 늘 · 파일로 넣는 곳은 그 범위 브랜드에 계정이 있을 때만(결정 8-6 ①) */
const shown = (q: Q) =>
  Prisma.sql`(s.transport = 'api' OR EXISTS (SELECT 1 FROM source_account a WHERE a.source_code = s.code AND ${brandIs(q)}))`

/** 매출 줄(날 · 브랜드 · 곳): amt · orders · cancelled(취소 주문 수) · cancelled_orig(취소 전 금액) */
export function salesRows(q: Q, p: Period): Prisma.Sql {
  if (q.product) {
    const kind = q.product === "none" ? "none" : "product"
    const key = q.product === "none" ? "" : q.product
    const st = q.status
      ? Prisma.sql`AND g.status = ${q.status}::order_status`
      : Prisma.empty
    return Prisma.sql`
      SELECT g.business_day AS d, a.brand_id, a.source_code,
        sum(g.amount_won)::bigint AS amt, sum(g.item_count)::bigint AS orders,
        coalesce(sum(g.item_count) FILTER (WHERE g.status = 'cancelled'), 0)::bigint AS cancelled,
        coalesce(sum(g.orig_amount_won) FILTER (WHERE g.status = 'cancelled'), 0)::bigint AS cancelled_orig
      FROM daily_group_total g JOIN source_account a ON a.id = g.account_id
      WHERE g.group_kind = ${kind}::group_kind AND g.group_key = ${key}
        AND g.business_day BETWEEN ${p.from}::date AND ${p.to}::date AND ${brandIs(q)} ${st}
      GROUP BY 1, 2, 3`
  }
  const normal = q.status === "normal"
  const cancelledOnly = q.status === "cancelled"
  return Prisma.sql`
    SELECT t.business_day AS d, a.brand_id, a.source_code,
      ${cancelledOnly ? Prisma.sql`0::bigint` : Prisma.sql`t.amount_won`} AS amt,
      ${
        normal
          ? Prisma.sql`(t.item_count - t.cancelled_count)::bigint`
          : cancelledOnly
            ? Prisma.sql`t.cancelled_count::bigint`
            : Prisma.sql`t.item_count::bigint`
      } AS orders,
      ${normal ? Prisma.sql`0::bigint` : Prisma.sql`t.cancelled_count::bigint`} AS cancelled,
      ${
        normal
          ? Prisma.sql`0::bigint`
          : Prisma.sql`coalesce((SELECT sum(g.orig_amount_won) FROM daily_group_total g
              WHERE g.account_id = t.account_id AND g.business_day = t.business_day AND g.status = 'cancelled'), 0)::bigint`
      } AS cancelled_orig
    FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
    WHERE s.kind = 'sales' AND t.business_day BETWEEN ${p.from}::date AND ${p.to}::date AND ${brandIs(q)}`
}

/** 광고 줄(날 · 브랜드 · 곳): amt(광고비 · 부가세 포함) · impressions · clicks · reported(매체 보고 전환 매출) · provisional */
export function adRows(q: Q, p: Period): Prisma.Sql {
  if (q.campaign)
    return Prisma.sql`
      SELECT g.business_day AS d, a.brand_id, a.source_code, sum(g.amount_won)::bigint AS amt,
        sum(g.impressions)::bigint AS impressions, sum(g.clicks)::bigint AS clicks,
        sum(g.reported_value_won)::bigint AS reported, bool_or(t.provisional) AS provisional
      FROM daily_group_total g JOIN source_account a ON a.id = g.account_id
        JOIN daily_total t ON t.account_id = g.account_id AND t.business_day = g.business_day
      WHERE g.group_kind = 'campaign' AND g.group_key = ${q.campaign}
        AND g.business_day BETWEEN ${p.from}::date AND ${p.to}::date AND ${brandIs(q)}
      GROUP BY 1, 2, 3`
  return Prisma.sql`
    SELECT t.business_day AS d, a.brand_id, a.source_code, t.amount_won AS amt,
      t.impressions, t.clicks,
      coalesce((SELECT sum(g.reported_value_won) FROM daily_group_total g
        WHERE g.account_id = t.account_id AND g.business_day = t.business_day), 0)::bigint AS reported,
      t.provisional
    FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
    WHERE s.kind = 'ad' AND t.business_day BETWEEN ${p.from}::date AND ${p.to}::date AND ${brandIs(q)}`
}

/** 그날 적용되는 비용 값(없으면 null) */
const costAt = (kind: string, target: Prisma.Sql) => Prisma.sql`
  (SELECT c.value FROM cost_rate c WHERE c.kind = ${kind}::cost_kind AND c.target = ${target}
     AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1)`

export type Totals = {
  /** 그 기간에 집계 줄이 있는지(비교 기간 「—」 판정) */
  rows: number
  /** 쪽마다 받은 줄 수 — 없는 쪽의 지표는 0원이 아니라 「—」(METRIC_SIDES · R-366) */
  salesRows: number
  adRows: number
  sales: bigint
  orders: bigint
  cancelledCount: bigint
  cancelledOrig: bigint
  adCost: bigint
  impressions: bigint
  clicks: bigint
  reported: bigint
  cogs: bigint
  fee: bigint
  shipping: bigint
  /** 매출 줄 가운데 그 비용을 넣지 않은 날이 있음 */
  missing: { cogs: boolean; fee: boolean; shipping: boolean }
}

type RawTotals = {
  sales_rows: number
  ad_rows: number
  sales: bigint | null
  orders: bigint | null
  cancelled: bigint | null
  cancelled_orig: bigint | null
  cogs: bigint | null
  fee: bigint | null
  shipping: bigint | null
  cogs_missing: boolean | null
  fee_missing: boolean | null
  ship_missing: boolean | null
  ad: bigint | null
  impressions: bigint | null
  clicks: bigint | null
  reported: bigint | null
}

/** 기간 합(지표 칸 · 비교 기간) */
export async function totals(
  db: PrismaClient,
  q: Q,
  p: Period,
): Promise<Totals> {
  const rows: RawTotals[] = await db.$queryRaw`
    WITH s AS (${salesRows(q, p)}), a AS (${adRows(q, p)}),
    sc AS (
      SELECT x.*, ${costAt("cogs_rate", Prisma.sql`x.brand_id`)} AS cogs_rate,
        ${costAt("fee_rate", Prisma.sql`x.source_code`)} AS fee_rate,
        ${costAt("shipping_won", Prisma.sql`x.brand_id`)} AS ship_won
      FROM s x
    ),
    st AS (
      SELECT count(*)::int AS sales_rows, sum(amt)::bigint AS sales, sum(orders)::bigint AS orders,
        sum(cancelled)::bigint AS cancelled, sum(cancelled_orig)::bigint AS cancelled_orig,
        round(sum(amt * coalesce(cogs_rate, 0) / 100))::bigint AS cogs,
        round(sum(amt * coalesce(fee_rate, 0) / 100))::bigint AS fee,
        round(sum((orders - cancelled) * coalesce(ship_won, 0)))::bigint AS shipping,
        bool_or(cogs_rate IS NULL) AS cogs_missing, bool_or(fee_rate IS NULL) AS fee_missing,
        bool_or(ship_won IS NULL) AS ship_missing
      FROM sc
    ),
    at AS (
      SELECT count(*)::int AS ad_rows, sum(amt)::bigint AS ad, sum(impressions)::bigint AS impressions,
        sum(clicks)::bigint AS clicks, sum(reported)::bigint AS reported
      FROM a
    )
    SELECT * FROM st CROSS JOIN at`
  const r = rows[0]
  const z = (v: bigint | null) => v ?? 0n
  return {
    rows: r.sales_rows + r.ad_rows,
    salesRows: r.sales_rows,
    adRows: r.ad_rows,
    sales: z(r.sales),
    orders: z(r.orders),
    cancelledCount: z(r.cancelled),
    cancelledOrig: z(r.cancelled_orig),
    adCost: z(r.ad),
    impressions: z(r.impressions),
    clicks: z(r.clicks),
    reported: z(r.reported),
    cogs: z(r.cogs),
    fee: z(r.fee),
    shipping: z(r.shipping),
    missing: {
      cogs: r.cogs_missing ?? false,
      fee: r.fee_missing ?? false,
      shipping: r.ship_missing ?? false,
    },
  }
}

export type Metric = {
  /** 부가세 · 비율을 반영한 화면 값(금액은 원 BigInt · 비율은 「3.25」) — 없으면 null(「—」) */
  value: bigint | string | null
  /** 비교 기간 증감 %(「12.5」) — 비교 없음 · 비교 기간 줄 없음 · 비교 값 0이면 null */
  change: string | null
}

export type Summary = {
  period: Period
  compare: Period | null
  hasData: boolean
  /** 비용을 하나도 넣지 않음(공헌이익 · 순이익 · 손익분기 칸 대신 SC-7 링크) */
  noCosts: boolean
  /** 쪽마다 받은 줄이 있는지 — 없는 쪽을 쓰는 지표 칸은 「—」와 그 쪽 까닭(R-366) */
  has: Record<"sales" | "ad", boolean>
  /** 한쪽에만 걸리는 거르기(캠페인 · 상품 · 주문 상태 — FILTER_SIDE) — 섞은 지표는 null(R-349 · R-364) */
  oneSided: FilterKey | null
  metrics: Record<MetricKey, Metric>
  costs: {
    cogs: bigint
    fee: bigint
    shipping: bigint
    missing: Totals["missing"]
  }
  cancelled: { count: bigint; orig: bigint }
  orders: bigint
}

/** 지표 칸 값(부가세 · 비율 정의 — data-model.md 표) · 받은 줄이 없는 쪽을 쓰는 지표는 null(METRIC_SIDES · R-366) */
function metricValues(
  t: Totals,
  vat: SalesQuery["vat"],
  noCosts: boolean,
): Record<MetricKey, bigint | string | null> {
  const has = { sales: t.salesRows > 0, ad: t.adRows > 0 }
  const v = rawMetricValues(t, vat, noCosts)
  return Object.fromEntries(
    (Object.keys(v) as MetricKey[]).map((k) => [
      k,
      missingSideOf(k, has) ? null : v[k],
    ]),
  ) as Record<MetricKey, bigint | string | null>
}

function rawMetricValues(
  t: Totals,
  vat: SalesQuery["vat"],
  noCosts: boolean,
): Record<MetricKey, bigint | string | null> {
  const won = (v: bigint) => (vat === "excl" ? vatExcl(v) : v)
  const contribution = t.sales - t.cogs - t.fee - t.shipping
  return {
    sales: won(t.sales),
    ad_cost: won(t.adCost),
    roas: ratio2(t.sales, t.adCost),
    simple_profit: won(t.sales - t.adCost),
    contribution: noCosts ? null : won(contribution),
    net_profit: noCosts ? null : won(contribution - t.adCost),
    breakeven_roas: noCosts ? null : ratio2(t.sales, contribution),
    reported_roas: ratio2(t.reported, t.adCost),
  }
}

const diff = (cur: bigint | string | null, prev: bigint | string | null) => {
  if (cur === null || prev === null) return null
  // 비율은 소수 둘째 자리 문자열 → 100배 정수로 견줌
  const n = (v: bigint | string) =>
    typeof v === "bigint"
      ? v
      : BigInt(v.replace(".", "").replace(/^(-?)0+(?=\d)/, "$1"))
  return changePct(n(cur), n(prev))
}

/** 지표 칸 넷 + 순이익 · 공헌이익 · 손익분기 · 매체 보고 · 비교 증감 · 비용 · 취소 반영 */
export async function summary(
  db: PrismaClient,
  q: SalesQuery,
): Promise<Summary> {
  const period = { from: q.from, to: q.to }
  const cmp = comparePeriod(q)
  const [t, c, anyCost] = await Promise.all([
    totals(db, q, period),
    cmp ? totals(db, q, cmp) : Promise.resolve(null),
    db.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM cost_rate`,
  ])
  const noCosts = anyCost[0].n === 0
  const cur = metricValues(t, q.vat, noCosts)
  const prev = c && c.rows > 0 ? metricValues(c, q.vat, noCosts) : null
  const keys = Object.keys(cur) as MetricKey[]
  const oneSided = oneSidedOf(q)
  const mixed = (k: string) =>
    oneSided !== null && (MIXED_METRICS as readonly string[]).includes(k)
  const metrics = Object.fromEntries(
    keys.map((k) => [
      k,
      mixed(k)
        ? { value: null, change: null }
        : { value: cur[k], change: prev ? diff(cur[k], prev[k]) : null },
    ]),
  ) as Summary["metrics"]
  const won = (v: bigint) => (q.vat === "excl" ? vatExcl(v) : v)
  return {
    period,
    compare: cmp,
    hasData: t.rows > 0,
    has: { sales: t.salesRows > 0, ad: t.adRows > 0 },
    noCosts,
    oneSided,
    metrics,
    costs: {
      cogs: won(t.cogs),
      fee: won(t.fee),
      shipping: won(t.shipping),
      missing: t.missing,
    },
    cancelled: { count: t.cancelledCount, orig: won(t.cancelledOrig) },
    orders: t.orders,
  }
}

export type TrendRow = {
  bucket: string
  from: string
  to: string
  sales: bigint
  adCost: bigint
  /** 그 묶음에 받은 매출 · 광고 줄이 있는가 — 없으면 화면 「—」와 까닭 · 파일 빈칸(R-359 — 0원과 가름) */
  hasSales: boolean
  hasAd: boolean
  provisional: boolean
  /** 비교 기간의 같은 자리(없거나 받은 줄이 없으면 null) */
  compareSales: bigint | null
  compareAdCost: bigint | null
  /** 그 비교 자리의 날짜 범위 — 하루를 골라도 추이는 7일이라 비교는 앞 7일의 같은 자리(R-342 — 칸의 비교 「전날」과 다름) */
  compareFrom: string | null
  compareTo: string | null
}

/** 묶음 열쇠 — `day`는 묶을 날(비교 기간이면 이번 기간으로 옮긴 날 · R-346) */
const bucketOf = (group: SalesQuery["group"], day: Prisma.Sql) =>
  group === "week"
    ? Prisma.sql`date_trunc('week', ${day})::date`
    : group === "month"
      ? Prisma.sql`date_trunc('month', ${day})::date`
      : Prisma.sql`(${day})::date`

/**
 * 비교 기간의 날을 이번 기간의 같은 자리 날로 옮김 — 바로 앞 같은 길이는 n일 뒤 · 지난해 같은 날짜는 1년 뒤.
 * 옮긴 날로 묶어야 주 · 월 칸 경계가 이번 기간과 같아 같은 길이끼리 짝지어진다(R-346 — 비교 기간을
 * 따로 달력 주로 묶어 순번으로 짝지으면 6일 주가 1일 칸과 짝지어짐).
 */
const shiftedDay = (q: SalesQuery, p: Period, cmp: Period | null) =>
  !cmp
    ? Prisma.sql`d`
    : q.compare === "yoy"
      ? Prisma.sql`(d + interval '1 year')::date`
      : Prisma.sql`(d + ${daysBetween(cmp.from, p.from) - 1}::int)`

async function trendRaw(
  db: PrismaClient,
  q: SalesQuery,
  p: Period,
  today: string,
  day: Prisma.Sql = Prisma.sql`d`,
) {
  const rows: {
    bucket: string
    from: string
    to: string
    sales: bigint
    ad: bigint
    provisional: boolean
    /** 묶음 안에서 받은 줄이 있는 날 수(매출 · 광고비 — 0이면 그 칸은 「—」와 까닭 · R-359) */
    sales_days: number
    ad_days: number
  }[] = await db.$queryRaw`
      WITH days AS (SELECT generate_series(${p.from}::date, ${p.to}::date, interval '1 day')::date AS d),
      s AS (SELECT d, sum(amt)::bigint AS sales FROM (${salesRows(q, p)}) x GROUP BY d),
      a AS (SELECT d, sum(amt)::bigint AS ad, bool_or(provisional) AS provisional
            FROM (${adRows(q, p)}) y GROUP BY d)
      SELECT ${bucketOf(q.group, day)}::text AS bucket, min(d)::text AS "from", max(d)::text AS "to",
        coalesce(sum(s.sales), 0)::bigint AS sales, coalesce(sum(a.ad), 0)::bigint AS ad,
        count(s.sales)::int AS sales_days, count(a.ad)::int AS ad_days,
        coalesce(bool_or(a.provisional), false) OR max(d) >= ${today}::date AS provisional
      FROM days LEFT JOIN s USING (d) LEFT JOIN a USING (d)
      GROUP BY 1 ORDER BY 1`
  return rows
}

const pairOf = (
  c:
    | {
        from: string
        to: string
        sales: bigint
        ad: bigint
        sales_days: number
        ad_days: number
      }
    | undefined,
  won: (v: bigint) => bigint,
) => ({
  // 비교 자리에 받은 줄이 없으면 0원이 아니라 null(「—」 · R-359)
  compareSales: c && c.sales_days > 0 ? won(c.sales) : null,
  compareAdCost: c && c.ad_days > 0 ? won(c.ad) : null,
  compareFrom: c?.from ?? null,
  compareTo: c?.to ?? null,
})

/** 일 · 주(월요일 시작) · 월 추이 — 기간 밖의 날은 넣지 않음 · 비교 기간을 같은 자리로 겹침 */
export async function trend(
  db: PrismaClient,
  q: SalesQuery,
  today: string,
): Promise<TrendRow[]> {
  const p = trendPeriod(q)
  const cmp = comparePeriod({ ...q, ...p })
  const [cur, prev] = await Promise.all([
    trendRaw(db, q, p, today),
    cmp
      ? trendRaw(db, q, cmp, today, shiftedDay(q, p, cmp))
      : Promise.resolve(null),
  ])
  const won = (v: bigint) => (q.vat === "excl" ? vatExcl(v) : v)
  // 순번이 아니라 묶음 열쇠로 짝지음(R-346)
  const byBucket = new Map((prev ?? []).map((r) => [r.bucket, r]))
  return cur.map((r) => ({
    bucket: r.bucket,
    from: r.from,
    to: r.to,
    sales: won(r.sales),
    adCost: won(r.ad),
    hasSales: r.sales_days > 0,
    hasAd: r.ad_days > 0,
    provisional: r.provisional,
    ...pairOf(byBucket.get(r.bucket), won),
  }))
}

/** 곳 작업 상태 — 표 상태 칸 판정(rowStateOf)과 같은 꼴 */
export type SourceStatus = SourceStatusKey

type AccountState = {
  source_code: string
  watermark: Record<string, unknown>
  running: number
  retry: number
  failed: number
}

/**
 * 계정마다 지금 상태 = **가장 최근 작업**의 상태(만든 시각이 늦은 것). 지난 작업을 모두 세면 한 번 끝내 실패한 곳이
 * 뒤에 성공해도 「끝내 실패」로 남는다(2026-12-19 고침 · test/db/sales.test.mjs가 봄)
 */
const latestJob = Prisma.sql`LEFT JOIN LATERAL (
      SELECT status FROM collect_job WHERE account_id = a.id ORDER BY created_at DESC, id DESC LIMIT 1
    ) j ON TRUE`

async function accountStates(db: PrismaClient, q: Q): Promise<AccountState[]> {
  return db.$queryRaw`
    SELECT a.source_code, a.watermark,
      (j.status IN ('queued', 'running'))::int AS running,
      (j.status = 'retry_wait')::int AS retry,
      (j.status = 'failed_final')::int AS failed
    FROM source_account a ${latestJob}
    WHERE ${brandIs(q)}`
}

export type CollectState = {
  /** 모든 계정 가운데 가장 늦은 마지막 성공(ISO) — 받은 적 없으면 null */
  lastSuccessAt: string | null
  /** 가장 최근 작업이 그 상태인 계정 수 */
  running: number
  retry: number
  failed: number
}

/** 수집 상태 요약(SC-2) — 곳 표의 상태와 같은 기준(계정마다 가장 최근 작업) · 브랜드와 상관없이 고객사 전체 */
export async function collectState(db: PrismaClient): Promise<CollectState> {
  const [r] = await db.$queryRaw<
    { last: string | null; running: number; retry: number; failed: number }[]
  >`
    SELECT max(a.watermark->>'last_success_at') AS last,
      count(*) FILTER (WHERE j.status IN ('queued', 'running'))::int AS running,
      count(*) FILTER (WHERE j.status = 'retry_wait')::int AS retry,
      count(*) FILTER (WHERE j.status = 'failed_final')::int AS failed
    FROM source_account a ${latestJob}`
  return {
    lastSuccessAt: r?.last ?? null,
    running: r?.running ?? 0,
    retry: r?.retry ?? 0,
    failed: r?.failed ?? 0,
  }
}

/** 받은 데이터가 하나라도 있는지(빈 상태) */
export async function hasAnyData(db: PrismaClient): Promise<boolean> {
  const [r] = await db.$queryRaw<{ any: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM daily_total) AS any`
  return r?.any ?? false
}

/** 브랜드 고르기 칸 */
export async function brands(
  db: PrismaClient,
): Promise<{ id: string; name: string }[]> {
  return db.$queryRaw`SELECT id, name FROM brand ORDER BY id`
}

/**
 * 「○○까지 반영됨」(REQ-30 · data-model.md): 계정 watermark의 마지막으로 다 받은 기간 끝(한국 날짜).
 * 곳 이름이 아니라 watermark의 꼴로 읽는다(곳 이름 목록이면 새 곳이 빠짐 — 정산서 L이 「아직 받지 않음」으로 보인 R-324):
 * - 날짜 `last_window_to`(끝 포함 — P · O · G · M · 정산서 P · O · 은행 K)
 * - 시각 `last_window_to`([since, until) 끝 뺌 — C · 정산서 C) → 그 시각 바로 앞의 한국 날짜
 * - 기간 끝 없이 수정 시각으로 받는 곳(L · 정산서 L의 옛 기록)은 마지막 성공 시각의 한국 날짜 앞날까지(그날은 받는 중 — R-353)
 * - 모두 마지막 성공 시각에 진행 중이던 날 앞까지로 누름(lib/collect/time.mjs capByFetch — R-353)
 * 그날이 오늘 이후(아직 진행 중)면 어제. 받은 적 없으면 null. 모든 어댑터의 watermark가 날짜를 내는지 test/unit/sales-query.test.mjs가 본다
 */
export function reflectedThrough(
  watermark: Record<string, unknown>,
  today: string,
): string | null {
  const w = watermark ?? {}
  // 마지막 성공 때 진행 중이던 날 앞까지만(R-353 — 규칙 앞에 적힌 값 · 옛 L 기록의 「받은 날」도 여기서 전날로)
  const end = capByFetch(w.last_window_to, w.last_success_at)
  const kst = (t: number) =>
    new Date(t + 9 * 3600_000).toISOString().slice(0, 10)
  let day: string | null = null
  if (typeof end === "string" && /^\d{4}-\d{2}-\d{2}$/.test(end)) day = end
  else if (typeof end === "string") {
    const t = Date.parse(end)
    if (!Number.isNaN(t)) day = kst(t - 1)
  } else if (end == null && typeof w.last_success_at === "string") {
    const t = Date.parse(w.last_success_at)
    if (!Number.isNaN(t)) day = addDays(kst(t), -1)
  }
  if (!day) return null
  const yesterday = addDays(today, -1)
  return day >= today ? yesterday : day
}

const statusOf = (r: {
  running: number
  retry: number
  failed: number
}): SourceStatus =>
  r.failed > 0
    ? "failed"
    : r.retry > 0
      ? "retry"
      : r.running > 0
        ? "running"
        : "ok"

/** 곳마다 상태 · 마지막 수집 · 반영 날짜(브랜드 계정 가운데 가장 이른 반영 날짜 · 가장 늦은 성공 시각) */
function bySource(states: AccountState[], today: string) {
  const out = new Map<
    string,
    {
      status: SourceStatus
      lastSuccessAt: string | null
      reflectedThrough: string | null
    }
  >()
  const codes = [...new Set(states.map((s) => s.source_code))]
  for (const code of codes) {
    const mine = states.filter((s) => s.source_code === code)
    const sum = mine.reduce(
      (a, s) => ({
        running: a.running + s.running,
        retry: a.retry + s.retry,
        failed: a.failed + s.failed,
      }),
      { running: 0, retry: 0, failed: 0 },
    )
    const last = mine
      .map((s) =>
        typeof s.watermark?.last_success_at === "string"
          ? s.watermark.last_success_at
          : null,
      )
      .filter((x): x is string => x !== null)
      .sort()
      .at(-1)
    const reflected = mine.map((s) => reflectedThrough(s.watermark, today))
    out.set(code, {
      status: statusOf(sum),
      lastSuccessAt: last ?? null,
      reflectedThrough: reflected.some((r) => r === null)
        ? null
        : ((reflected as string[]).sort()[0] ?? null),
    })
  }
  return out
}

export type ChannelRow = {
  source: string
  name: string
  sales: bigint
  orders: bigint
  cancelledCount: bigint
  /** 이 기간 · 거르기에 받은 줄 수 — 0이면 화면 「—」와 까닭(R-359) */
  rows: number
  status: SourceStatus
  lastSuccessAt: string | null
  reflectedThrough: string | null
}

/** 채널별 표(API 판매 곳 넷은 데이터가 없어도 줄 · 파일 곳은 계정이 있을 때) */
export async function channels(
  db: PrismaClient,
  q: SalesQuery,
  today: string,
): Promise<ChannelRow[]> {
  const p = { from: q.from, to: q.to }
  const [rows, states] = await Promise.all([
    db.$queryRaw<
      {
        source: string
        name: string
        sales: bigint
        orders: bigint
        cancelled: bigint
        rows: number
      }[]
    >`
      SELECT s.code AS source, s.display_name AS name, coalesce(sum(x.amt), 0)::bigint AS sales,
        coalesce(sum(x.orders), 0)::bigint AS orders, coalesce(sum(x.cancelled), 0)::bigint AS cancelled,
        count(x.source_code)::int AS rows
      FROM source s LEFT JOIN (${salesRows(q, p)}) x ON x.source_code = s.code
      WHERE s.kind = 'sales' AND ${shown(q)} GROUP BY s.code, s.display_name ORDER BY s.code`,
    accountStates(db, q),
  ])
  const st = bySource(states, today)
  const won = (v: bigint) => (q.vat === "excl" ? vatExcl(v) : v)
  return rows.map((r) => ({
    source: r.source,
    name: r.name,
    sales: won(r.sales),
    orders: r.orders,
    cancelledCount: r.cancelled,
    rows: r.rows,
    status: st.get(r.source)?.status ?? "ok",
    lastSuccessAt: st.get(r.source)?.lastSuccessAt ?? null,
    reflectedThrough: st.get(r.source)?.reflectedThrough ?? null,
  }))
}

export type AdRow = {
  source: string
  name: string
  adCost: bigint
  impressions: bigint
  clicks: bigint
  reported: bigint
  /** 이 기간 · 거르기에 받은 줄 수 — 0이면 화면 「—」와 까닭(R-359) */
  rows: number
  /** 매체 보고 광고 대비 매출(매체 보고 전환 매출 ÷ 우리 광고비) */
  reportedRoas: string | null
  provisional: boolean
  status: SourceStatus
  lastSuccessAt: string | null
  reflectedThrough: string | null
}

/** 매체별 표(API 매체 둘 · 파일 곳은 계정이 있을 때) */
export async function ads(
  db: PrismaClient,
  q: SalesQuery,
  today: string,
): Promise<AdRow[]> {
  const p = { from: q.from, to: q.to }
  const [rows, states] = await Promise.all([
    db.$queryRaw<
      {
        source: string
        name: string
        ad: bigint
        impressions: bigint
        clicks: bigint
        reported: bigint
        provisional: boolean
        rows: number
      }[]
    >`
      SELECT s.code AS source, s.display_name AS name, coalesce(sum(x.amt), 0)::bigint AS ad,
        coalesce(sum(x.impressions), 0)::bigint AS impressions, coalesce(sum(x.clicks), 0)::bigint AS clicks,
        coalesce(sum(x.reported), 0)::bigint AS reported, count(x.source_code)::int AS rows,
        coalesce(bool_or(x.provisional), false) OR ${q.to}::date >= ${today}::date AS provisional
      FROM source s LEFT JOIN (${adRows(q, p)}) x ON x.source_code = s.code
      WHERE s.kind = 'ad' AND ${shown(q)} GROUP BY s.code, s.display_name ORDER BY s.code`,
    accountStates(db, q),
  ])
  const st = bySource(states, today)
  const won = (v: bigint) => (q.vat === "excl" ? vatExcl(v) : v)
  return rows.map((r) => ({
    source: r.source,
    name: r.name,
    adCost: won(r.ad),
    impressions: r.impressions,
    clicks: r.clicks,
    reported: won(r.reported),
    rows: r.rows,
    reportedRoas: ratio2(r.reported, r.ad),
    provisional: r.provisional,
    status: st.get(r.source)?.status ?? "ok",
    lastSuccessAt: st.get(r.source)?.lastSuccessAt ?? null,
    reflectedThrough: st.get(r.source)?.reflectedThrough ?? null,
  }))
}

export type ProductRow = {
  /** 상품 코드 · 「상품 정보 없음」은 none */
  key: string
  name: string
  sales: bigint
  orders: bigint
  quantity: bigint
  cancelledCount: bigint
}

/** 상품별 표(REQ-20): 매출 큰 것부터 · 상품 칸을 주지 않는 곳은 「상품 정보 없음」 한 줄(맨 끝) */
export async function products(
  db: PrismaClient,
  q: SalesQuery,
): Promise<ProductRow[]> {
  const st = q.status
    ? Prisma.sql`AND g.status = ${q.status}::order_status`
    : Prisma.empty
  const pr = q.product
    ? q.product === "none"
      ? Prisma.sql`AND g.group_kind = 'none'`
      : Prisma.sql`AND g.group_kind = 'product' AND g.group_key = ${q.product}`
    : Prisma.empty
  const rows: {
    kind: string
    key: string
    name: string
    sales: bigint
    orders: bigint
    qty: bigint
    cancelled: bigint
  }[] = await db.$queryRaw`
      SELECT g.group_kind::text AS kind, g.group_key AS key, max(g.group_name) AS name,
        sum(g.amount_won)::bigint AS sales, sum(g.item_count)::bigint AS orders, sum(g.quantity)::bigint AS qty,
        coalesce(sum(g.item_count) FILTER (WHERE g.status = 'cancelled'), 0)::bigint AS cancelled
      FROM daily_group_total g JOIN source_account a ON a.id = g.account_id
      WHERE g.group_kind IN ('product', 'none')
        AND g.business_day BETWEEN ${q.from}::date AND ${q.to}::date AND ${brandIs(q)} ${st} ${pr}
      GROUP BY g.group_kind, g.group_key
      ORDER BY (g.group_kind = 'none'), sum(g.amount_won) DESC, g.group_key`
  const won = (v: bigint) => (q.vat === "excl" ? vatExcl(v) : v)
  return rows.map((r) => ({
    key: r.kind === "none" ? "none" : r.key,
    name: r.kind === "none" ? "" : r.name,
    sales: won(r.sales),
    orders: r.orders,
    quantity: r.qty,
    cancelledCount: r.cancelled,
  }))
}

/** 거르기 칸의 고를 것(그 기간 · 브랜드에 있는 상품 · 캠페인) */
export async function filterOptions(db: PrismaClient, q: SalesQuery) {
  const rows: { kind: string; key: string; name: string }[] =
    await db.$queryRaw`
    SELECT g.group_kind::text AS kind, g.group_key AS key, max(g.group_name) AS name
    FROM daily_group_total g JOIN source_account a ON a.id = g.account_id
    WHERE g.group_kind IN ('product', 'campaign')
      AND g.business_day BETWEEN ${q.from}::date AND ${q.to}::date AND ${brandIs(q)}
    GROUP BY 1, 2 ORDER BY 1, 2`
  return {
    products: rows
      .filter((r) => r.kind === "product")
      .map(({ key, name }) => ({ key, name })),
    campaigns: rows
      .filter((r) => r.kind === "campaign")
      .map(({ key, name }) => ({ key, name })),
  }
}

export type TargetProgress = {
  metric: "sales" | "ad_cost" | "roas"
  month: string
  /** 달 1일부터 기간 끝까지 */
  actual: bigint | string | null
  target: string
  /** 진도 %(소수 첫째 자리) */
  pct: string | null
}

/**
 * 목표 진도(REQ-31): 기간 끝이 든 달의 1일부터 기간 끝까지 실적 ÷ 그 달 목표 × 100. 거르기는 넣지 않는다(목표는 브랜드 × 달).
 * 「전체」는 두 브랜드 목표가 모두 있을 때 매출 · 광고비만 합해 봄. 목표가 없으면 그 지표는 빠짐
 */
export async function targetProgress(
  db: PrismaClient,
  q: SalesQuery,
): Promise<TargetProgress[]> {
  const month = `${q.to.slice(0, 7)}-01`
  const brands: { id: string }[] =
    await db.$queryRaw`SELECT id FROM brand ORDER BY id`
  const ids = q.brand === "all" ? brands.map((b) => b.id) : [q.brand]
  const targets: {
    brand: string
    metric: "sales" | "ad_cost" | "roas"
    value: string
  }[] = await db.$queryRaw`
      SELECT brand_id AS brand, metric::text AS metric, value::text AS value
      FROM sales_target WHERE month = ${month}::date AND brand_id = ANY(${ids})`
  if (targets.length === 0) return []
  const t = await totals(
    db,
    { brand: q.brand, campaign: null, product: null, status: null },
    { from: month, to: q.to },
  )
  const won = (v: bigint) => (q.vat === "excl" ? vatExcl(v) : v)
  const out: TargetProgress[] = []
  for (const metric of ["sales", "ad_cost", "roas"] as const) {
    const mine = targets.filter((x) => x.metric === metric)
    if (mine.length !== ids.length) continue // 전체는 두 브랜드 목표가 모두 있어야
    if (metric === "roas") {
      if (ids.length !== 1) continue // 비율은 합하지 않음
      // 받은 줄이 없는 쪽이 있으면 진도를 내지 않음(0으로 셈하지 않음 · R-366)
      const actual =
        t.salesRows > 0 && t.adRows > 0 ? ratio2(t.sales, t.adCost) : null
      const target100 = BigInt(Math.round(Number(mine[0].value) * 100))
      out.push({
        metric,
        month: month.slice(0, 7),
        actual,
        target: mine[0].value,
        // 비율은 100배 정수로 견줌(「3.25」 → 325)
        pct:
          actual === null
            ? null
            : progress(BigInt(actual.replace(".", "")), target100),
      })
      continue
    }
    // 금액 목표는 원 정수(소수 둘째 자리 .00) — 부가세 포함 기준으로 넣음
    const target = mine.reduce((a, x) => a + BigInt(x.value.split(".")[0]), 0n)
    const actual = metric === "sales" ? t.sales : t.adCost
    const got = (metric === "sales" ? t.salesRows : t.adRows) > 0
    out.push({
      metric,
      month: month.slice(0, 7),
      actual: got ? won(actual) : null,
      target: String(won(target)),
      pct: got ? progress(actual, target) : null,
    })
  }
  return out
}

/** 진도 %(소수 첫째 자리) */
function progress(actual: bigint, target: bigint): string | null {
  if (target <= 0n) return null
  const x = (actual * 1000n * 2n + target) / (target * 2n)
  return `${x / 10n}.${x % 10n}`
}

/** 기간 길이(화면 문구용) */
export const periodDays = (p: Period) => daysBetween(p.from, p.to)
