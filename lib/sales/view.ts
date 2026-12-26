// SC-2 통합 매출 화면의 값(docs/spec/screens.md SC-2) — 읽기 함수(read.ts)의 BigInt(원)를 화면 값(수 · 글)으로 바꾸고
// 칸마다 오류를 따로 담는다(명세 오류 상태: 「데이터를 불러오지 못했습니다」 + 다시 시도 · 다른 칸은 그대로).
// 서버에서만 부른다(세션의 DB). 화면 부품(app/(app)/sales-view.tsx)과 상태 견본(app/layout-preview/sales)은 이 꼴만 받는다
import { dateRangeText, dateText, dateTimeText } from "kriedombu-ui"
import type { Session } from "../auth/session-core"
import { listChecks } from "../data/checks"
import { DEFAULT_TILES, type Tile, type TileId } from "../settings/rules"
import { readTiles } from "../settings/write"
import {
  byLargest,
  daysBetween,
  kstToday,
  parseSalesQuery,
  reflectedOfSources,
  type FilterKey,
  type ParseError,
  type Params,
  type SalesQuery,
} from "./query"
import * as R from "./read"

/** 칸 하나의 값 — 읽지 못하면 { error: true }(그 칸만 다시 시도) */
export type Part<T> = { ok: true; data: T } | { ok: false }

const part = async <T>(what: string, p: Promise<T>): Promise<Part<T>> => {
  try {
    return { ok: true, data: await p }
  } catch (e) {
    console.error(`통합 매출 ${what} 읽기 실패`, e)
    return { ok: false }
  }
}

export type SourceState = R.SourceStatus

/** 값이 있는 지표(「목표 대비」 칸은 targets에서 그린다) */
export type MetricId = Exclude<TileId, "target">

export type MetricView = {
  /** 금액은 원(수) · 비율은 「3.25」 · 없으면 null(「—」) */
  value: number | string | null
  /** 증감 %(「12.5」 · 「-3.1」) — 비교 없음 · 비교 기간 줄 없음이면 null */
  change: string | null
}

export type TargetView = {
  metric: "sales" | "ad_cost" | "roas"
  /** 「12월」 */
  month: string
  /** 금액 목표는 원 · 비율 목표는 「3.50」 */
  target: number | string
  /** 달 1일부터 기간 끝까지 실적 — 금액은 원 · 비율은 「3.25」 */
  actual: number | string | null
  /** 진도 %(「86.4」) — 실적이 없으면 null */
  pct: string | null
}

export type SummaryView = {
  hasData: boolean
  /** 쪽마다 받은 줄이 있는지 — 없는 쪽을 쓰는 지표 칸은 「—」와 그 쪽 까닭(METRIC_SIDES · R-366) */
  has: { sales: boolean; ad: boolean }
  noCosts: boolean
  /** 한쪽에만 걸리는 거르기(R-349) — 섞은 지표 칸은 「—」와 까닭 */
  oneSided: FilterKey | null
  compare: { from: string; to: string } | null
  metrics: Record<MetricId, MetricView>
  missing: { cogs: boolean; fee: boolean; shipping: boolean }
  cancelled: { count: number; won: number }
  targets: TargetView[]
}

export type TrendView = {
  /** 묶음의 ISO 날짜 범위(내보내기 파일 · 시험) */
  from: string
  to: string
  /** 그래프 축 글(「12.11」 · 「12.08 주」 · 「12.01 - 12.17」) */
  label: string
  /** 그 묶음의 날짜 범위 글(툴팁 · 표) */
  range: string
  sales: number
  adCost: number
  /** 받은 줄이 있는가 — 없으면 화면 「—」와 까닭 · 파일 빈칸(R-359) */
  hasSales: boolean
  hasAd: boolean
  provisional: boolean
  compareSales: number | null
  /** 비교 자리의 ISO 날짜 범위 · 글(툴팁 · 표 · 파일 — R-342) */
  compareFrom: string | null
  compareTo: string | null
  compareRange: string | null
}

export type ChannelView = {
  source: string
  name: string
  sales: number
  orders: number
  /** 이 기간 · 거르기에 받은 줄이 있는가 — 없으면 화면 「—」와 까닭 · 파일 빈칸(R-359) */
  hasData: boolean
  status: SourceState
  /** 「12.18 오후 6:03」(다른 해면 연도) */
  lastSuccessAt: string | null
  /** ISO 날짜 「2026-12-17」 — 글 꼴은 화면이 정함(표 「12.17」 · 수집 상태 「12월 17일」) */
  reflected: string | null
}

export type AdView = {
  source: string
  name: string
  adCost: number
  impressions: number
  clicks: number
  reportedRoas: string | null
  /** 이 기간 · 거르기에 받은 줄이 있는가(R-359) */
  hasData: boolean
  provisional: boolean
  status: SourceState
  lastSuccessAt: string | null
  reflected: string | null
}

export type ProductView = {
  key: string
  name: string
  sales: number
  orders: number
  quantity: number
}

export type StatusView = {
  lastSuccessAt: string | null
  /** 마지막 성공이 24시간보다 오래됨(받은 적이 없으면 거짓 — 그때는 빈 상태) */
  stale: boolean
  running: number
  retry: number
  failed: number
  checks: number
}

export type SalesViewData = {
  today: string
  query: SalesQuery
  /** 주소의 조건을 읽지 못해 기본으로 보임 */
  queryError: ParseError | null
  role: "admin" | "viewer"
  /** 받은 데이터가 하나라도 있는지(빈 상태) — 읽지 못하면 null(있다고 보고 칸마다 오류) */
  hasAny: boolean | null
  /** 「12월 11일 - 12월 17일」 · 한 날이면 「12월 17일」(다른 해면 연도) */
  periodText: string
  days: number
  /** 헤더의 「○○까지 반영됨」 — 곳 가운데 가장 이른 반영 날짜(ISO) */
  reflected: string | null
  tiles: Tile[]
  filters: Part<{
    brands: { id: string; name: string }[]
    products: { key: string; name: string }[]
    campaigns: { key: string; name: string }[]
  }>
  summary: Part<SummaryView>
  trend: Part<TrendView[]>
  channels: Part<ChannelView[]>
  ads: Part<AdView[]>
  products: Part<ProductView[]>
  status: Part<StatusView>
}

const n = (v: bigint) => Number(v)
/** 머리 기간 글 — 시안 B 「12월 11일 - 12월 17일」(월일 꼴 · today와 다른 해면 연도) */
export const periodTextOf = (from: string, to: string, today: string) =>
  from === to
    ? dateText(from, { style: "monthDay", today })
    : dateRangeText(from, to, { style: "monthDay", today })

/** 축 · 표 글 — 일은 「12.11」, 주는 월요일 「12.08 주」, 월은 그 달 안 기간 「12.01 - 12.17」 */
function bucketLabel(
  group: SalesQuery["group"],
  from: string,
  to: string,
  today: string,
) {
  const short = (d: string) => dateText(d, { style: "short", today })
  if (group === "month")
    return dateRangeText(from, to, { style: "short", today })
  if (group === "week") return `${short(from)} 주`
  return short(from)
}

/** 「12월」 — 목표는 달마다(ISO 「2026-12」에서 달 수만) */
const monthName = (iso: string) => `${Number(iso.split("-")[1])}월`

/** 불러오는 동안의 머리 글 — 주소 조건만으로(DB 없이) 「12월 12일 - 12월 18일(7일)」. 못 읽는 조건이면 기본 조건의 기간 */
export function loadingPeriodOf(params: Params, now = Date.now()) {
  const today = kstToday(now)
  const p = parseSalesQuery(params, today)
  const q = p.ok ? p : parseSalesQuery({}, today)
  if (!q.ok) return null
  const { from, to } = q.value
  return { period: periodTextOf(from, to, today), days: daysBetween(from, to) }
}

const toMetric = (m: R.Metric): MetricView => ({
  value: typeof m.value === "bigint" ? n(m.value) : m.value,
  change: m.change,
})

const STALE_MS = 24 * 3600_000

type Db = Session["db"]
/** 표의 시각 — 「12.18 오후 6:03」(다른 해면 연도 · 시안 B 표 꼴) */
const whenOf = (today: string) => (t: string | null) =>
  t ? dateTimeText(t, { style: "short", today }) : null

// 표 넷 — 화면(loadSales)과 내보내기(lib/export/sales.ts)가 같은 함수로 숫자를 만든다(파일 숫자 = 화면 숫자 · T-53)
export const tableTrend = (db: Db, query: SalesQuery, today: string) =>
  R.trend(db, query, today).then((rows) =>
    rows.map((r): TrendView => ({
      from: r.from,
      to: r.to,
      label: bucketLabel(query.group, r.from, r.to, today),
      range:
        r.from === r.to
          ? dateText(r.from, { style: "short", today })
          : dateRangeText(r.from, r.to, { style: "short", today }),
      sales: n(r.sales),
      adCost: n(r.adCost),
      hasSales: r.hasSales,
      hasAd: r.hasAd,
      provisional: r.provisional,
      compareSales: r.compareSales === null ? null : n(r.compareSales),
      compareFrom: r.compareFrom,
      compareTo: r.compareTo,
      compareRange:
        r.compareFrom === null || r.compareTo === null
          ? null
          : r.compareFrom === r.compareTo
            ? dateText(r.compareFrom, { style: "short", today })
            : dateRangeText(r.compareFrom, r.compareTo, {
                style: "short",
                today,
              }),
    })),
  )

export const tableChannels = (db: Db, query: SalesQuery, today: string) => {
  const when = whenOf(today)
  return R.channels(db, query, today).then((rows) =>
    byLargest(
      rows.map((r): ChannelView => ({
        source: r.source,
        name: r.name,
        sales: n(r.sales),
        orders: n(r.orders),
        hasData: r.rows > 0,
        status: r.status,
        lastSuccessAt: when(r.lastSuccessAt),
        reflected: r.reflectedThrough,
      })),
      (r) => r.sales,
    ),
  )
}

export const tableAds = (db: Db, query: SalesQuery, today: string) => {
  const when = whenOf(today)
  return R.ads(db, query, today).then((rows) =>
    byLargest(
      rows.map((r): AdView => ({
        source: r.source,
        name: r.name,
        adCost: n(r.adCost),
        impressions: n(r.impressions),
        clicks: n(r.clicks),
        reportedRoas: r.reportedRoas,
        hasData: r.rows > 0,
        provisional: r.provisional,
        status: r.status,
        lastSuccessAt: when(r.lastSuccessAt),
        reflected: r.reflectedThrough,
      })),
      (r) => r.adCost,
    ),
  )
}

/** 반영 기준(곳 표 둘을 다 읽었을 때 받은 적 있는 곳 가운데 가장 이른 날) — 화면 머리 · 수집 상태 칸 · 내보낸 파일 「잠정」이 같은 값(R-354 · R-367) */
export const reflectedOfTables = (
  channels: readonly ChannelView[],
  ads: readonly AdView[],
) => reflectedOfSources([...channels, ...ads]).earliest

/** 내보낸 파일용 — 화면과 같은 곳 표 둘로 반영 기준을 셈(R-367) */
export const tableReflected = (db: Db, query: SalesQuery, today: string) =>
  Promise.all([
    tableChannels(db, query, today),
    tableAds(db, query, today),
  ]).then(([c, a]) => reflectedOfTables(c, a))

export const tableProducts = (db: Db, query: SalesQuery) =>
  R.products(db, query).then((rows) =>
    rows.map((r): ProductView => ({
      key: r.key,
      name: r.name,
      sales: n(r.sales),
      orders: n(r.orders),
      quantity: n(r.quantity),
    })),
  )

/** 화면 값 한 벌 — 칸마다 따로 읽어 하나가 실패해도 다른 칸은 보인다 */
export async function loadSales(
  s: Session,
  params: Params,
  now = Date.now(),
): Promise<SalesViewData> {
  const today = kstToday(now)
  const parsed = parseSalesQuery(params, today)
  const fallback = parseSalesQuery({}, today)
  if (!fallback.ok) throw new Error("기본 조건을 만들지 못함")
  const query = parsed.ok ? parsed.value : fallback.value
  const db = s.db

  const [
    hasAny,
    tiles,
    filters,
    summary,
    trend,
    channels,
    ads,
    products,
    status,
  ] = await Promise.all([
    R.hasAnyData(db).catch((e: unknown) => {
      console.error("통합 매출 데이터 유무 읽기 실패", e)
      return null
    }),
    readTiles(s).catch((e: unknown) => {
      console.error("지표 칸 읽기 실패", e)
      return DEFAULT_TILES
    }),
    part(
      "거르기",
      Promise.all([R.brands(db), R.filterOptions(db, query)]).then(
        ([brands, o]) => ({ brands, ...o }),
      ),
    ),
    part(
      "지표",
      Promise.all([R.summary(db, query), R.targetProgress(db, query)]).then(
        ([sm, tg]): SummaryView => ({
          hasData: sm.hasData,
          has: sm.has,
          noCosts: sm.noCosts,
          oneSided: sm.oneSided,
          compare: sm.compare,
          metrics: Object.fromEntries(
            Object.entries(sm.metrics).map(([k, v]) => [k, toMetric(v)]),
          ) as Record<MetricId, MetricView>,
          missing: sm.costs.missing,
          cancelled: {
            count: n(sm.cancelled.count),
            won: n(sm.cancelled.orig),
          },
          targets: tg.map((t) => ({
            metric: t.metric,
            month: monthName(t.month),
            target: t.metric === "roas" ? t.target : Number(t.target),
            actual: typeof t.actual === "bigint" ? n(t.actual) : t.actual,
            pct: t.pct,
          })),
        }),
      ),
    ),
    part("추이", tableTrend(db, query, today)),
    part("채널별", tableChannels(db, query, today)),
    part("매체별", tableAds(db, query, today)),
    part("상품별", tableProducts(db, query)),
    part(
      "수집 상태",
      Promise.all([R.collectState(db), listChecks(s, 1)]).then(
        ([c, checks]): StatusView => ({
          lastSuccessAt: c.lastSuccessAt
            ? dateTimeText(c.lastSuccessAt, { style: "monthDay", today })
            : null,
          stale:
            c.lastSuccessAt !== null &&
            now - Date.parse(c.lastSuccessAt) > STALE_MS,
          running: c.running,
          retry: c.retry,
          failed: c.failed,
          checks: checks.total,
        }),
      ),
    ),
  ])

  // 「○○까지 반영됨」 — 받은 적 있는 곳 가운데 가장 이른 날(다 받은 날까지만 믿을 수 있음 · 수집 상태 칸과 같은 함수 — R-354)
  const earliest = reflectedOfTables(
    channels.ok ? channels.data : [],
    ads.ok ? ads.data : [],
  )

  return {
    today,
    query,
    queryError: parsed.ok ? null : parsed.error,
    role: s.role,
    hasAny,
    periodText: periodTextOf(query.from, query.to, today),
    days: daysBetween(query.from, query.to),
    reflected: earliest,
    tiles,
    filters,
    summary,
    trend,
    channels,
    ads,
    products,
    status,
  }
}
