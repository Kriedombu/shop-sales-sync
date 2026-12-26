"use client"
// SC-2 통합 매출(docs/spec/screens.md SC-2) — 고른 시안 B(app/design/sian/screens/sales.tsx · D-017 · 팔레트 2 · 흰 본문 D-023)
// 차례: 제목 + 동작(지표 칸 고르기 · 질문하기) → 기간 · 비교 · 거르기 한 줄(W2-1) → 띠(주소 조건 · 조회자 · 경고) → 지표 칸(링크 꼴)
// → 추이 그래프(흰 카드 D-017) | 수집 상태 → 채널별 · 매체별 · 상품별 · 일 · 주 · 월 표 → 기준 · 지표 정의
// 글 꼴은 시안 B: 머리 · 수집 상태는 「12월 17일」, 표는 「12.17」, 큰 금액 요약은 「13억 1,920만 원」, 지표 칸 아래는 한두 줄
// 값은 서버가 만든 SalesViewData(lib/sales/view.ts)만 받는다 — 칸마다 { ok: false }면 그 칸만 「다시 시도」(다른 칸은 그대로)
// 조건은 주소 쿼리(?from · to · brand · compare · group · vat · campaign · product · status)에 두어 새로 고쳐도 유지(lib/sales/query.ts toSearch)
import { useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import {
  Alert,
  AreaChart,
  BulletList,
  ButtonLink,
  ChartFrame,
  DataTable,
  DateRangePicker,
  DetailList,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterDrawer,
  FilterPanel,
  FilterPick,
  Meter,
  OverviewPage,
  Panel,
  SectionHead,
  SegmentedControl,
  Skeleton,
  SkeletonGroup,
  Split,
  Stack,
  StatTiles,
  StatusBadge,
  TextLink,
  Truncate,
  dateRangeText,
  dateText,
  type Column,
  type StatTile,
} from "kriedombu-ui"
import { COPY, sourceName } from "@/app/copy"
import {
  MAX_DAYS,
  MIXED_METRICS,
  filtersOn,
  missingSideOf,
  oneSidedOf,
  comparePeriod,
  pendingOf,
  presetsOf,
  reflectedOfSources,
  rowStateOf,
  SALES_TABLES,
  ratio2,
  toSearch,
  trendMarks,
  type FilterKey,
  type SalesQuery,
} from "@/lib/sales/query"
import type {
  AdView,
  ChannelView,
  MetricId,
  Part,
  ProductView,
  SalesViewData,
  SourceState,
  SummaryView,
  TargetView,
  TrendView,
} from "@/lib/sales/view"
import type { TileId } from "@/lib/settings/rules"
import { downloadChecked, exportHref, savePng } from "./export-actions"
import { AgentDrawer, type AskSample } from "./agent/drawer"
import { TilePicker } from "./tile-picker"

const C = COPY.screens.sales
/**
 * 머리 동작의 차례 — 본 화면과 불러오는 자리(SalesLoading)가 같은 목록을 쓴다(R-356: 불러오는 자리에 「내보내기」가 빠져
 * 셋째 「질문하기」가 「더보기」로 접히지 않고 따로 보였다 — 그 뒤 질문하기를 더보기로 옮긴 판과 달라 보임)
 */
const HEADER_ACTIONS = ["export", "pick", "ask"] as const
const U = COPY.unit
const F = C.filter
const T = C.tiles

// ── 글 도우미(정수 원 · 음수는 「−」 U+2212 — 명세 간이 손익) ──
const num = (v: number) =>
  v < 0 ? `−${(-v).toLocaleString("ko-KR")}` : v.toLocaleString("ko-KR")
const won = (v: number) => `${num(v)}${U.won}`
/** 큰 금액의 줄인 글 — 「13억 1,920만 원」(시안 B 그래프 요약 · 목표). 만 원 아래는 반올림 · 1만 원 아래는 그대로 */
export const wonShort = (v: number) => {
  const sign = v < 0 ? "−" : ""
  const a = Math.abs(Math.round(v))
  if (a < 10_000) return `${sign}${a.toLocaleString("ko-KR")}${U.won}`
  let eok = Math.floor(a / 100_000_000)
  let man = Math.round((a % 100_000_000) / 10_000)
  if (man === 10_000) {
    eok += 1
    man = 0
  }
  const parts = [
    eok ? `${eok.toLocaleString("ko-KR")}${U.eok}` : null,
    man ? `${man.toLocaleString("ko-KR")}${U.man}` : null,
  ].filter(Boolean)
  return `${sign}${parts.join(" ")} ${U.won}`
}
/** 목표처럼 어림 금액 — 「16.6억 원」(시안 B 「월 목표 16.6억 원 중」) · 1억 아래는 wonShort */
const eok = (v: number) =>
  Math.abs(v) >= 100_000_000
    ? `${(v / 100_000_000).toFixed(1).replace(/\.0$/, "")}${U.eok} ${U.won}`
    : wonShort(v)
const times = (v: string | null) =>
  v === null ? C.none : T.times(v.replace(/^-/, "−"))

/** 날짜 글 — 머리 · 수집 상태 「12월 17일」, 표 「12.17」(today와 다른 해면 연도) */
const monthDay = (iso: string, today: string) =>
  dateText(iso, { style: "monthDay", today })
const shortDay = (iso: string, today: string) =>
  dateText(iso, { style: "short", today })
const shortRange = (r: { from: string; to: string }, today: string) =>
  r.from === r.to
    ? shortDay(r.from, today)
    : dateRangeText(r.from, r.to, { style: "short", today })

/** 비교 기간의 이름 — 증감 글 「지난 7일보다」 · 그래프 「지난 기간 매출」 */
const compareName = (q: SalesQuery) =>
  q.compare === "yoy" ? F.compares.yoy : F.compares.prev

function changeText(c: string | null, q: SalesQuery, days: number) {
  if (q.compare === "none") return null
  if (c === null) return T.noCompare
  const than = T.than(q.compare, days)
  const n = Number(c)
  return n > 0
    ? T.up(c, than)
    : n < 0
      ? T.down(c.replace(/^-/, ""), than)
      : T.flat(than)
}

const STATE_TONE: Record<
  SourceState,
  "success" | "info" | "warning" | "danger"
> = {
  ok: "success",
  running: "info",
  retry: "warning",
  failed: "danger",
}
const StateBadge = ({ s }: { s: SourceState }) => (
  <StatusBadge tone={STATE_TONE[s]}>{C.states[s]}</StatusBadge>
)
const NotYet = () => <StatusBadge tone="info">{C.notYet}</StatusBadge>
type EmptyWhy = "none" | "product" | "campaign"
/** 받은 줄이 없는 표 칸의 까닭 배지(R-359 — 「0원」 대신 「—」와 까닭 하나) */
const RowEmpty = ({ why }: { why: EmptyWhy }) => (
  <StatusBadge tone="neutral">{C.rowEmpty[why]}</StatusBadge>
)
/** 곳 줄의 상태 칸 — 판정은 내보내기 파일과 같은 함수(rowStateOf · R-359 · R-366) */
const rowState = (
  r: { hasData: boolean; status: SourceState; reflected: string | null },
  q: SalesQuery,
  filter: "product" | "campaign",
) => {
  const k = rowStateOf(r, q, filter)
  return k === "notYet" ? (
    <NotYet />
  ) : k === "none" || k === "product" || k === "campaign" ? (
    <RowEmpty why={k} />
  ) : (
    <StateBadge s={k} />
  )
}
/** 일별 표 칸이 비었을 때의 까닭 — 반영 전 날 · 거르기에 걸림 · 데이터 없음(R-359) */
const dayEmpty = (pending: boolean, filtered: EmptyWhy | null) => (
  <>
    {C.none} {pending ? <NotYet /> : <RowEmpty why={filtered ?? "none"} />}
  </>
)
/** 상태 열의 폭 — 가장 긴 배지에 맞춤 */
const STATE_FIT = [
  ...(Object.keys(STATE_TONE) as SourceState[]).map((s) => (
    <StateBadge key={s} s={s} />
  )),
  <NotYet key="not-yet" />,
  ...(["none", "product", "campaign"] as const).map((w) => (
    <RowEmpty key={w} why={w} />
  )),
]
const Provisional = () => <StatusBadge tone="info">{C.provisional}</StatusBadge>

const MONEY: readonly TileId[] = [
  "sales",
  "ad_cost",
  "simple_profit",
  "net_profit",
  "contribution",
]
const COST_TILES: readonly TileId[] = [
  "net_profit",
  "contribution",
  "breakeven_roas",
]
/** 칸을 누르면 그 지표의 표(D-015) — 표가 없는 지표는 정의로 */
const TILE_HREF: Record<TileId, string> = {
  sales: "#sc2-channels",
  ad_cost: "#sc2-ads",
  roas: "#sc2-daily",
  simple_profit: "#sc2-daily",
  net_profit: "#sc2-notes",
  contribution: "#sc2-notes",
  breakeven_roas: "#sc2-notes",
  target: "#sc2-notes",
  reported_roas: "#sc2-ads",
}
/** 비용 · 목표가 없는 칸의 갈 곳 — 명세 SC-7(비용 · 목표) 링크. 목표는 그 화면의 목표 탭 */
const COSTS_HREF = "/settings/costs"
const TARGETS_HREF = "/settings/costs?tab=targets"
export const SECTION = {
  channels: "sc2-channels",
  ads: "sc2-ads",
  products: "sc2-products",
  daily: "sc2-daily",
  notes: "sc2-notes",
} as const

/** 평면 칸(시안 B — 절 머리 + 내용) */
function Section({
  id,
  title,
  description,
  action,
  children,
}: {
  id?: string
  title: string
  description?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Stack id={id} gap="item">
      <SectionHead title={title} description={description} action={action} />
      {children}
    </Stack>
  )
}

/** 그래프 칸 — 흰 바탕 카드(D-017 · 제목 없는 Panel) 안 ChartFrame(제목 · 글 요약 — svg 이름 · 설명이 여기서 온다).
 *  그래프를 ChartFrame 밖에 두면 svg role=img의 이름이 비어 axe svg-img-alt(test/unit/chart-frame.test.mjs가 막음) */
function ChartCard({
  title,
  summary,
  children,
}: {
  title: string
  summary: ReactNode
  children: ReactNode
}) {
  return (
    <Panel>
      <ChartFrame title={title} headingLevel={2} summary={summary}>
        {children}
      </ChartFrame>
    </Panel>
  )
}

/** 오류 — 그 칸만 다시 시도(명세: 다른 칸은 그대로) */
function Retry() {
  const router = useRouter()
  return (
    <ErrorState
      variant="block"
      title={C.error}
      description={C.errorHelp}
      onRetry={() => router.refresh()}
      live
    />
  )
}

const targetText = (t: TargetView) =>
  typeof t.target === "number" ? eok(t.target) : times(t.target)
const actualText = (t: TargetView) =>
  t.actual === null
    ? C.none
    : typeof t.actual === "number"
      ? eok(t.actual)
      : times(t.actual)

/** 「목표 대비」 칸(시안 B 「86% · 월 목표 16.6억 원 중」) — 매출 목표가 먼저, 없으면 있는 목표 하나. 막대는 명세 REQ-31 */
function targetTile(
  s: SummaryView,
  role: SalesViewData["role"],
): Pick<StatTile, "value" | "hint" | "href"> & { primary: TargetView | null } {
  const t = s.targets.find((x) => x.metric === "sales") ?? s.targets[0]
  if (!t)
    return {
      value: C.none,
      hint: role === "admin" ? T.noTarget : T.noTargetViewer,
      href: role === "admin" ? TARGETS_HREF : TILE_HREF.target,
      primary: null,
    }
  return {
    value: t.pct === null ? C.none : `${t.pct}%`,
    hint: (
      <Meter
        label={T.targetOf(
          t.month,
          t.metric === "sales" ? null : T.names[t.metric],
          targetText(t),
        )}
        value={t.pct === null ? 0 : Math.min(Number(t.pct), 100)}
        maxValue={100}
        valueLabel={actualText(t)}
      />
    ),
    href: TILE_HREF.target,
    primary: t,
  }
}

type Reach = { reflected: string | null; failed: boolean; today: string }
/** 기간에 받은 줄이 없을 때의 까닭 한 줄 — 지표 칸과 추이 그래프가 같은 글(R-359) */
const emptyWhy = (q: SalesQuery, reach: Reach) =>
  reach.reflected !== null && q.from > reach.reflected
    ? reach.failed
      ? T.empty.failed
      : T.empty.notYet(shortDay(reach.reflected, reach.today))
    : T.empty.none

/** 비교 기간의 모든 칸에 받은 매출 줄이 있는가(추이 머리 합 · 비교 선 — R-366) */
const compareFull = (rows: readonly { compareSales: number | null }[]) =>
  rows.length > 0 && rows.every((r) => r.compareSales !== null)

/** 받은 줄이 없는 칸 — 0원 · ▼100% 대신 「—」와 까닭 하나(간이 손익은 「손익계산서가 아닙니다」도 늘) */
function emptyTile(id: MetricId, label: string, why: string): StatTile {
  const lines = id === "simple_profit" ? [why, T.simpleNote] : [why]
  const hint = (
    <Stack gap="tight">
      {lines.map((l, i) => (
        <span key={i}>{l}</span>
      ))}
    </Stack>
  )
  const href = TILE_HREF[id]
  // 빈 글 값은 「—」(kui StatTile) · 숫자 칸은 null → 「—」
  return MONEY.includes(id)
    ? { id, label, value: null, unit: U.won, hint, href }
    : { id, label, value: "", hint, href }
}

function tileOf(
  id: TileId,
  s: SummaryView,
  q: SalesQuery,
  days: number,
  role: SalesViewData["role"],
  reach: Record<"all" | "sales" | "ad", Reach>,
): StatTile {
  const label = T.names[id]
  // 이번 기간에 받은 줄이 없으면 0원 · ▼100% 대신 「—」와 까닭 하나(README 시나리오 ① · 블랙박스 채점 1회차)
  if (!s.hasData && id !== "target")
    return emptyTile(id, label, emptyWhy(q, reach.all))
  if (id === "target") {
    const t = targetTile(s, role)
    return {
      id,
      label,
      value: String(t.value ?? C.none),
      hint: t.hint,
      href: t.href,
    }
  }
  const m = s.metrics[id as MetricId]
  const lines: string[] = []
  const missingCosts = s.noCosts && COST_TILES.includes(id)
  // 한쪽에만 걸리는 거르기: 섞은 칸은 「—」와 까닭 · 거르지 않은 쪽 칸은 「전체」라고 밝힘(R-349)
  const mixed =
    s.oneSided !== null && (MIXED_METRICS as readonly string[]).includes(id)
  // 지표가 쓰는 쪽에 받은 줄이 없으면(오늘 하루의 광고비 등) 그 쪽 까닭 — 거르기 까닭이 먼저(R-366)
  const gone = mixed ? null : missingSideOf(id as MetricId, s.has)
  if (gone && !missingCosts)
    return emptyTile(id as MetricId, label, emptyWhy(q, reach[gone]))
  if (mixed && s.oneSided) lines.push(T.oneSided[s.oneSided](label))
  else if (missingCosts)
    lines.push(role === "admin" ? T.noCosts(label) : T.noCostsViewer(label))
  else {
    const ch = changeText(m.change, q, days)
    // 받는 중인 날이 든 기간의 증감은 잠정(R-341)
    if (ch)
      lines.push(
        pendingOf(reach.all.reflected, q.from, q.to) === "none"
          ? ch
          : C.partial.change(ch),
      )
  }
  // 거르지 않은 쪽 칸에만 「전체」 — 두 쪽이 다 걸리면(캠페인 + 상품 등) 밝히지 않음(R-364)
  const on = filtersOn(q)
  const names = (ks: FilterKey[]) =>
    ks.map((k) => T.oneSided.names[k]).join(" · ")
  if (id === "sales" && on.ad.length > 0 && on.sales.length === 0)
    lines.push(T.oneSided.salesWhole(names(on.ad)))
  if (id === "ad_cost" && on.sales.length > 0 && on.ad.length === 0)
    lines.push(T.oneSided.adWhole(names(on.sales)))
  if (id === "roas" && m.value === null && !mixed) lines.push(T.noAd)
  if (id === "simple_profit" && !mixed) lines.push(T.simpleNote)
  if ((id === "net_profit" || id === "contribution") && !s.noCosts) {
    const miss = (["cogs", "fee", "shipping"] as const)
      .filter((k) => s.missing[k])
      .map((k) => T.costNames[k])
    if (miss.length) lines.push(T.missing(miss.join(" · ")))
  }
  if (id === "breakeven_roas" && typeof m.value === "string") {
    const cur = s.metrics.roas.value
    if (typeof cur === "string")
      lines.push(
        Number(cur) >= Number(m.value)
          ? T.breakevenOver(cur)
          : T.breakevenUnder(cur),
      )
  }
  // 「목표 대비」 칸이 그리지 않은 목표는 그 지표 칸에 한 줄(명세 REQ-31 — 지표 칸에 진도)
  const primary = targetTile(s, role).primary
  const own = s.targets.find((t) => t.metric === id && t !== primary)
  if (own && own.pct !== null)
    lines.push(T.targetLine(own.month, targetText(own), own.pct))
  const hint = lines.length ? (
    <Stack gap="tight">
      {lines.map((l, i) => (
        <span key={i}>{l}</span>
      ))}
    </Stack>
  ) : undefined
  const href = missingCosts ? COSTS_HREF : TILE_HREF[id]
  if (MONEY.includes(id))
    return {
      id,
      label,
      value: typeof m.value === "number" ? m.value : null,
      unit: U.won,
      hint,
      href,
    }
  return {
    id,
    label,
    value: typeof m.value === "string" ? times(m.value) : "",
    hint,
    href,
  }
}

type Row<V> = V & { id: string }

/** 채널별 — 명세 열(채널 · 매출 · 주문 수 · 마지막 수집 · 반영 기준 · 상태) · 시안 B 꼴(곳 기준 표시 · 「12.17」) */
const chCols = (today: string, q: SalesQuery): Column<Row<ChannelView>>[] => [
  {
    id: "name",
    label: C.channels.cols.name,
    cell: (r) => <Truncate maxWidth="16rem">{sourceName(r)}</Truncate>,
    isRowHeader: true,
  },
  {
    id: "sales",
    label: C.channels.cols.sales,
    cell: (r) => (r.hasData ? won(r.sales) : C.none),
    isNumeric: true,
  },
  {
    id: "orders",
    label: C.channels.cols.orders,
    cell: (r) => (r.hasData ? num(r.orders) : C.none),
    isNumeric: true,
  },
  {
    id: "last",
    label: C.channels.cols.last,
    cell: (r) => r.lastSuccessAt ?? C.none,
    isNowrap: true,
  },
  {
    id: "reflected",
    label: C.channels.cols.reflected,
    cell: (r) => (r.reflected ? shortDay(r.reflected, today) : C.none),
    isNowrap: true,
  },
  {
    id: "state",
    label: C.channels.cols.state,
    cell: (r) => rowState(r, q, "product"),
    fit: STATE_FIT,
  },
]

const adCols = (today: string, q: SalesQuery): Column<Row<AdView>>[] => [
  {
    id: "name",
    label: C.ads.cols.name,
    cell: (r) => <Truncate maxWidth="14rem">{sourceName(r)}</Truncate>,
    isRowHeader: true,
  },
  {
    id: "spend",
    label: C.ads.cols.spend,
    cell: (r) =>
      !r.hasData ? (
        C.none
      ) : r.provisional ? (
        <>
          {won(r.adCost)} <Provisional />
        </>
      ) : (
        won(r.adCost)
      ),
    isNumeric: true,
  },
  {
    id: "imp",
    label: C.ads.cols.imp,
    cell: (r) => (r.hasData ? num(r.impressions) : C.none),
    isNumeric: true,
  },
  {
    id: "clicks",
    label: C.ads.cols.clicks,
    cell: (r) => (r.hasData ? num(r.clicks) : C.none),
    isNumeric: true,
  },
  {
    id: "reported",
    label: C.ads.cols.reported,
    cell: (r) => (r.hasData ? times(r.reportedRoas) : C.none),
    isNumeric: true,
  },
  {
    id: "last",
    label: C.ads.cols.last,
    cell: (r) => r.lastSuccessAt ?? C.none,
    isNowrap: true,
  },
  {
    id: "reflected",
    label: C.ads.cols.reflected,
    cell: (r) => (r.reflected ? shortDay(r.reflected, today) : C.none),
    isNowrap: true,
  },
  {
    id: "state",
    label: C.ads.cols.state,
    cell: (r) => rowState(r, q, "campaign"),
    fit: STATE_FIT,
  },
]

/** 상품별 — 명세 열(상품 · 매출 · 주문 수 · 수량) + 시안 B 비중(이 표 매출 합에 견줌 · 소수 첫째 자리) */
const prCols = (total: number): Column<Row<ProductView>>[] => [
  {
    id: "name",
    label: C.products.cols.name,
    cell: (r) => (
      <Truncate maxWidth="20rem">
        {r.key === "none" ? F.productNone : r.name}
      </Truncate>
    ),
    isRowHeader: true,
  },
  {
    id: "sales",
    label: C.products.cols.sales,
    cell: (r) => won(r.sales),
    isNumeric: true,
  },
  {
    id: "orders",
    label: C.products.cols.orders,
    cell: (r) => num(r.orders),
    isNumeric: true,
  },
  {
    id: "qty",
    label: C.products.cols.qty,
    cell: (r) => (r.key === "none" ? C.none : num(r.quantity)),
    isNumeric: true,
  },
  {
    id: "share",
    label: C.products.cols.share,
    cell: (r) =>
      total > 0 ? `${((r.sales / total) * 100).toFixed(1)}%` : C.none,
    isNumeric: true,
  },
]

function dailyCols(
  group: SalesQuery["group"],
  compare: string | null,
  reflected: string | null,
  filters: Pick<SalesQuery, FilterKey>,
): Column<Row<TrendView>>[] {
  // 「잠정」은 내보낸 파일 · 그래프와 같은 함수(R-367) — 빈 칸의 「반영 전」도 같은 매출 쪽 판정
  const mark = (r: TrendView) => trendMarks(r, reflected)
  const pending = (r: TrendView) => mark(r).sales
  // 걸린 쪽 칸만 「이 상품 · 이 캠페인 줄 없음」(R-359) — 캠페인 + 상품이면 두 쪽 모두(R-364)
  const oneSided = oneSidedOf(filters)
  const salesWhy = filters.product ? "product" : null
  const adWhy = filters.campaign ? "campaign" : null
  const cols: Column<Row<TrendView>>[] = [
    {
      id: "bucket",
      label: group === "day" ? C.daily.cols.day : C.daily.cols.bucket,
      cell: (r) => r.range,
      isRowHeader: true,
      isNowrap: true,
    },
    {
      id: "sales",
      label: C.daily.cols.sales,
      // 반영 기준 뒤의 줄은 매출도 잠정(광고비 「잠정」은 매체가 준 잠정 값 — 따로 · R-341)
      cell: (r) =>
        !r.hasSales ? (
          dayEmpty(pending(r), salesWhy)
        ) : !mark(r).sales ? (
          won(r.sales)
        ) : (
          <>
            {won(r.sales)} <Provisional />
          </>
        ),
      isNumeric: true,
    },
    {
      id: "spend",
      label: C.daily.cols.spend,
      cell: (r) =>
        !r.hasAd ? (
          dayEmpty(pending(r), adWhy)
        ) : mark(r).ad ? (
          <>
            {won(r.adCost)} <Provisional />
          </>
        ) : (
          won(r.adCost)
        ),
      isNumeric: true,
    },
    {
      id: "roas",
      label: C.daily.cols.roas,
      // 한쪽에만 걸리는 거르기면 섞은 비율을 내지 않음(R-349)
      cell: (r) =>
        oneSided || !r.hasSales || !r.hasAd
          ? C.none
          : times(ratio2(BigInt(r.sales), BigInt(r.adCost))),
      isNumeric: true,
    },
  ]
  if (compare)
    cols.push({
      id: "compareRange",
      label: C.daily.cols.compareRange(compare),
      cell: (r) => r.compareRange ?? C.none,
      isNowrap: true,
    })
  if (compare)
    cols.push({
      id: "compare",
      label: C.daily.cols.compareSales(compare),
      cell: (r) => (r.compareSales === null ? C.none : won(r.compareSales)),
      isNumeric: true,
    })
  return cols
}

const withId = <V extends object>(xs: readonly V[], key: (x: V) => string) =>
  xs.map((x) => ({ ...x, id: key(x) }))

/** 칸 하나 — 읽었으면 그리고, 못 읽었으면 다시 시도 */
const show = <V,>(p: Part<V>, draw: (d: V) => ReactNode) =>
  p.ok ? draw(p.data) : <Retry />

export function SalesView({
  data,
  ask,
}: {
  data: SalesViewData
  /** AI 질문 서랍(SC-2.1) — 모드는 서버 환경 변수로만(page.tsx aiMode) · 견본 쪽은 받은 대화를 연 채로 */
  ask: { mode: "mock" | "live"; sample?: AskSample }
}) {
  const router = useRouter()
  const q = data.query
  const today = data.today
  const [picking, setPicking] = useState(false)
  const [asking, setAsking] = useState(ask.sample !== undefined)
  const [pngFailed, setPngFailed] = useState(false)
  const [fileFailed, setFileFailed] = useState(false)
  const opener = useRef<HTMLElement | null>(null)

  const href = (patch: Partial<SalesQuery>) =>
    `/${toSearch({ ...q, ...patch }, today)}`
  const go = (patch: Partial<SalesQuery>) =>
    router.push(href(patch), { scroll: false })

  const brandName =
    q.brand === "all"
      ? F.brandAll
      : ((data.filters.ok
          ? data.filters.data.brands.find((b) => b.id === q.brand)?.name
          : null) ?? q.brand)
  const description = C.describe(
    `${data.periodText}(${C.days(data.days)})`,
    brandName,
    data.reflected ? monthDay(data.reflected, today) : null,
  )

  // 기간 · 비교 고르기의 이름에 날짜 범위(시안 B 「지난 7일(12.11 - 12.17)」 · 「지난 기간(12.04 - 12.10)」)
  const presets = presetsOf(today)
  const preset = (name: string, r: { from: string; to: string }) => ({
    label: F.withRange(name, shortRange(r, today)),
    value: r,
  })
  const compareLabel = (c: SalesQuery["compare"]) => {
    const r = comparePeriod({ from: q.from, to: q.to, compare: c })
    return r ? F.withRange(F.compares[c], shortRange(r, today)) : F.compares[c]
  }
  const filters = (
    <FilterBar label={F.label}>
      <DateRangePicker
        label={F.period}
        value={{ from: q.from, to: q.to }}
        maxValue={today}
        presets={[
          preset(F.presets.yesterday, presets.yesterday),
          preset(F.presets.d7, presets.d7),
          preset(F.presets.d30, presets.d30),
          preset(F.presets.month, presets.month),
        ]}
        onChange={(v) => {
          if (v.from && v.to) go({ from: v.from, to: v.to })
        }}
      />
      <FilterPick
        label={F.compare}
        clearable={false}
        value={q.compare}
        options={(["prev", "yoy", "none"] as const).map((v) => ({
          value: v,
          label: compareLabel(v),
        }))}
        onChange={(v) => v && go({ compare: v as SalesQuery["compare"] })}
      />
      <FilterPick
        label={F.brand}
        clearable={false}
        value={q.brand}
        options={[
          { value: "all", label: F.brandAll },
          ...(data.filters.ok
            ? data.filters.data.brands.map((b) => ({
                value: b.id,
                label: b.name,
              }))
            : []),
        ]}
        onChange={(v) => v && go({ brand: v, campaign: null, product: null })}
      />
      <FilterPick
        label={F.vat}
        clearable={false}
        value={q.vat}
        options={(["incl", "excl"] as const).map((v) => ({
          value: v,
          label: F.vats[v],
        }))}
        onChange={(v) => v && go({ vat: v as SalesQuery["vat"] })}
      />
      <FilterDrawer
        label={F.more}
        count={[q.campaign, q.product, q.status].filter(Boolean).length}
        placement="auto"
        resultLabel={F.moreResult}
        resetHref={href({ campaign: null, product: null, status: null })}
        replace
      >
        <FilterPanel
          replace
          groups={[
            {
              title: F.campaign,
              items: [
                { key: "", label: F.any },
                ...(data.filters.ok
                  ? data.filters.data.campaigns.map((c) => ({
                      key: c.key,
                      label: c.name,
                    }))
                  : []),
              ].map((i) => ({
                ...i,
                href: href({ campaign: i.key || null }),
                isCurrent: (q.campaign ?? "") === i.key,
              })),
            },
            {
              title: F.product,
              items: [
                { key: "", label: F.any },
                ...(data.filters.ok
                  ? data.filters.data.products.map((p) => ({
                      key: p.key,
                      label: p.name,
                    }))
                  : []),
                { key: "none", label: F.productNone },
              ].map((i) => ({
                ...i,
                href: href({ product: i.key || null }),
                isCurrent: (q.product ?? "") === i.key,
              })),
            },
            {
              title: F.status,
              items: [
                { key: "", label: F.any },
                ...(["normal", "cancelled"] as const).map((v) => ({
                  key: v,
                  label: F.statuses[v],
                })),
              ].map((i) => ({
                ...i,
                href: href({
                  status: (i.key || null) as SalesQuery["status"],
                }),
                isCurrent: (q.status ?? "") === i.key,
              })),
            },
          ]}
        />
      </FilterDrawer>
    </FilterBar>
  )

  // 곳마다 반영 날짜 — 경고 띠(멈춘 곳) · 수집 상태 「반영 기준」(늦은 곳)
  const sources = [
    ...(data.channels.ok ? data.channels.data : []),
    ...(data.ads.ok ? data.ads.data : []),
  ]
  const st = data.status.ok ? data.status.data : null
  const reachAll: Reach = {
    reflected: data.reflected,
    failed: (st?.failed ?? 0) > 0,
    today,
  }
  // 쪽마다 까닭 — 매출은 판매 곳 표 · 광고비는 매체 표의 반영 기준 · 끝내 실패(R-366)
  const reachOf = (
    p: Part<{ status: SourceState; reflected: string | null; name: string }[]>,
  ): Reach =>
    p.ok
      ? {
          reflected: reflectedOfSources(p.data).earliest,
          failed: p.data.some((r) => r.status === "failed"),
          today,
        }
      : reachAll
  const reach = {
    all: reachAll,
    sales: reachOf(data.channels),
    ad: reachOf(data.ads),
  }
  // 표에 받은 줄이 없는 칸이 있으면 표 위에 「—」의 뜻 한 줄(R-359)
  const someEmpty = <V,>(p: Part<V[]>, empty: (r: V) => boolean) =>
    p.ok && p.data.some(empty)
  const failed = sources.filter((r) => r.status === "failed")
  const warnText = st
    ? [
        failed.length
          ? C.warn.failedSources(
              failed
                .map((r) =>
                  C.warn.failedSource(
                    r.name,
                    r.reflected ? monthDay(r.reflected, today) : null,
                  ),
                )
                .join(" · "),
            )
          : null,
        !failed.length && st.failed > 0 ? C.warn.failedSome : null,
        !failed.length && !st.failed && st.checks > 0 ? C.warn.checks : null,
        st.stale ? C.warn.stale : null,
      ]
        .filter(Boolean)
        .join(" ")
    : ""
  // 경고 띠(시안 B — 제목 + 어디가 언제부터인지. 수집 로그로 가는 길은 바로 아래 「수집 상태」의 링크)
  const warn =
    st && (st.failed > 0 || st.checks > 0 || st.stale) ? (
      <Alert
        tone="warning"
        title={C.warn.title(st.failed, st.checks, st.stale)}
        description={warnText}
      />
    ) : null
  const pending = pendingOf(data.reflected, q.from, q.to)
  const notices = [
    fileFailed ? (
      <Alert
        key="file"
        tone="danger"
        title={C.export.failed}
        description={C.export.failedHelp}
      />
    ) : null,
    pngFailed ? (
      <Alert
        key="png"
        tone="danger"
        title={C.export.pngFailed}
        description={C.export.pngFailedHelp}
      />
    ) : null,
    // 고른 기간 끝이 반영 기준보다 늦으면 — 반쪽 날을 다 받은 날처럼 견주지 않게(블랙박스 채점 1회차 · 기간 전체가 받는 중이어도 — R-341)
    data.reflected !== null && pending !== "none" ? (
      <Alert
        key="partial"
        tone="info"
        title={(pending === "all" ? C.partial.allTitle : C.partial.title)(
          shortDay(data.reflected, today),
        )}
        description={C.partial.description}
      />
    ) : null,
    data.queryError ? (
      <Alert
        key="q"
        tone="warning"
        title={C.queryReset}
        description={C.queryResetWhy[data.queryError]}
      />
    ) : null,
    data.role === "viewer" ? (
      <Alert
        key="v"
        tone="info"
        title={C.viewer.title}
        description={C.viewer.description}
      />
    ) : null,
    // 빈 상태에는 경고 띠를 두지 않는다(시안 B — 빈 상태가 수집 로그로 보냄)
    warn && data.hasAny !== false ? <Stack key="w">{warn}</Stack> : null,
  ].filter(Boolean)

  // 「반영 기준」 줄 — 곳 표를 다 읽었을 때만(일부만이면 틀린 기준이 됨). 머리 「○○까지 반영」과 같은 날(곳마다 다 받은 날 가운데
  // 가장 이른 날 · R-354 — 고치기 전에는 가장 늦은 날을 적고 늦은 곳을 괄호로 달아 한 화면에 반영 기준이 둘로 보였다)
  const allSources = data.channels.ok && data.ads.ok
  const reflectedNow = reflectedOfSources(sources)
  const earliest = allSources ? reflectedNow.earliest : null
  const { latest, slowest } = reflectedNow

  const header = {
    title: C.title,
    description:
      data.hasAny === false
        ? `${data.periodText}(${C.days(data.days)}) · ${brandName} · ${C.noData}`
        : description,
  }
  const X = C.export
  const tableItems = (format: "csv" | "xlsx", name: string) =>
    SALES_TABLES.map((t) => ({
      id: `${format}:${t}`,
      label: X.item(X.tables[t], name),
    }))
  // 내보내기(시안 B 머리 보조 동작 첫째 · REQ-21) — 표마다 CSV · 엑셀, 화면 전체 PDF · 그림
  const exportAction = {
    label: X.open,
    menu: [
      { id: "csv", label: X.csv, items: tableItems("csv", "CSV") },
      { id: "xlsx", label: X.xlsx, items: tableItems("xlsx", U.xlsx) },
      {
        id: "screen",
        label: X.screen,
        items: [
          { id: "pdf", label: X.pdf },
          { id: "png", label: X.png },
        ],
      },
    ],
    onAction: (id: string) => {
      setPngFailed(false)
      setFileFailed(false)
      if (id === "pdf") return window.print()
      if (id === "png") {
        void savePng(`sales-${q.from}-${q.to}.png`).then((ok) =>
          setPngFailed(!ok),
        )
        return
      }
      const [format, table] = id.split(":") as [
        "csv" | "xlsx",
        (typeof SALES_TABLES)[number],
      ]
      void downloadChecked(exportHref(table, format, q, today)).then((ok) =>
        setFileFailed(!ok),
      )
    },
  }
  const byKey = {
    export: exportAction,
    pick: {
      label: C.pick.open,
      onPress: (o: HTMLElement | null) => {
        opener.current = o
        setPicking(true)
      },
    },
    ask: {
      label: C.ask.open,
      onPress: (o: HTMLElement | null) => {
        opener.current = o
        setAsking(true)
      },
    },
  }
  const actions = HEADER_ACTIONS.map((k) => byKey[k])
  const overlays = (
    <>
      <TilePicker
        tiles={data.tiles}
        isOpen={picking}
        onOpenChange={setPicking}
        returnFocus={opener}
      />
      <AgentDrawer
        isOpen={asking}
        onOpenChange={setAsking}
        mode={ask.mode}
        role={data.role}
        {...(ask.sample ? { sample: ask.sample } : {})}
      />
    </>
  )

  if (data.hasAny === false)
    return (
      <OverviewPage
        width="full"
        header={header}
        secondaryActions={actions}
        notice={notices.length ? <Stack>{notices}</Stack> : undefined}
      >
        {filters}
        <EmptyState
          variant="card"
          title={C.empty}
          description={C.emptyHelp}
          level={2}
          actions={<ButtonLink href="/collect">{C.toCollect}</ButtonLink>}
        />
        {overlays}
      </OverviewPage>
    )

  const cmp = q.compare !== "none" ? compareName(q) : null
  const hasCompare =
    cmp !== null &&
    data.trend.ok &&
    data.trend.data.some((r) => r.compareSales !== null)
  const cancelled = data.summary.ok ? data.summary.data.cancelled : null
  return (
    <OverviewPage
      width="full"
      header={header}
      secondaryActions={actions}
      notice={notices.length ? <Stack>{notices}</Stack> : undefined}
    >
      {filters}
      {show(data.summary, (s) => (
        <StatTiles
          label={T.label}
          formatValue={num}
          tiles={data.tiles.map((t) =>
            tileOf(t.id, s, q, data.days, data.role, reach),
          )}
        />
      ))}
      <Split>
        <ChartCard
          title={C.chart.title}
          summary={
            data.trend.ok
              ? (() => {
                  const rows = data.trend.data
                  // 받은 줄이 하나도 없는 쪽의 합은 0원이 아니라 「—」(R-359)
                  const cur = rows.some((r) => r.hasSales)
                    ? wonShort(rows.reduce((a, r) => a + r.sales, 0))
                    : C.none
                  // 비교 기간에 받은 줄이 없는 칸이 하나라도 있으면 합을 「—」(빈 칸을 0원으로 더해 덜 세지 않음 · R-366)
                  const prev = compareFull(rows)
                    ? wonShort(
                        rows.reduce((a, r) => a + (r.compareSales ?? 0), 0),
                      )
                    : C.none
                  const span = (f?: string | null, t?: string | null) =>
                    f && t ? dateRangeText(f, t, { style: "short", today }) : ""
                  const last = rows.at(-1)
                  return hasCompare && cmp
                    ? C.chart.sum(
                        cmp,
                        prev,
                        cur,
                        span(
                          rows.find((r) => r.compareFrom)?.compareFrom,
                          rows.findLast((r) => r.compareTo)?.compareTo,
                        ),
                        span(rows[0]?.from, last?.to),
                      )
                    : C.chart.sumNoCompare(cur)
                })()
              : C.error
          }
        >
          {show(data.trend, (rows) =>
            // 추이 기간에 받은 매출 줄이 없으면 0원 선 대신 지표 칸과 같은 까닭(R-359)
            !rows.some((r) => r.hasSales) ? (
              <EmptyState
                title={emptyWhy(
                  { ...q, from: rows[0]?.from ?? q.from },
                  reach.sales,
                )}
                level={3}
                variant="line"
              />
            ) : (
              <AreaChart
                name={C.chart.series}
                height={300}
                isInteger
                format={won}
                axis={num}
                // 받은 매출 줄이 있는 날만 점으로(R-359 — kui AreaChart는 빈 점을 받지 않아 0원으로 꺾임 · 디자인 시스템 요청 후보 K-24) · 비교도 같은 순번
                data={rows
                  .filter((r) => r.hasSales)
                  .map((r) => ({
                    label: r.label,
                    range: C.chart.point(
                      r.range,
                      trendMarks(r, data.reflected).sales,
                    ),
                    value: r.sales,
                  }))}
                // 비교 선은 비교 기간의 모든 칸에 받은 줄이 있을 때만 — 빈 칸을 0원 점으로 그리지 않음(R-366 · kui AreaChart는 빈 점을 받지 않음 · K-24)
                compare={
                  hasCompare && cmp && compareFull(rows)
                    ? {
                        name: C.chart.compare(cmp),
                        data: rows
                          .filter((r) => r.hasSales)
                          .map((r) => ({
                            label: r.label,
                            range: r.compareRange ?? r.range, // 비교 자리의 날(R-342)
                            value: r.compareSales ?? 0,
                          })),
                      }
                    : undefined
                }
              />
            ),
          )}
        </ChartCard>
        <Section title={C.status.title}>
          {show(data.status, (s) => (
            <Stack gap="item">
              <DetailList
                items={[
                  {
                    label: C.status.lastSuccess,
                    value: s.lastSuccessAt ?? C.status.never,
                  },
                  ...(earliest
                    ? [
                        {
                          label: C.status.reflected,
                          value: C.status.reflectedValue(
                            monthDay(earliest, today),
                            slowest,
                            latest && latest > earliest
                              ? shortDay(latest, today)
                              : null,
                          ),
                        },
                      ]
                    : []),
                  ...(s.running > 0
                    ? [
                        {
                          label: C.status.running,
                          value: C.status.runningValue(s.running),
                        },
                      ]
                    : []),
                  { label: C.status.retry, value: C.status.count(s.retry) },
                  { label: C.status.failed, value: C.status.count(s.failed) },
                  { label: C.status.checks, value: C.status.count(s.checks) },
                ]}
              />
              <TextLink href="/collect">{C.status.link}</TextLink>
            </Stack>
          ))}
        </Section>
      </Split>
      <Section
        id={SECTION.channels}
        title={C.channels.title}
        description={
          q.product
            ? C.rowEmpty.productNote
            : someEmpty(data.channels, (r) => !r.hasData)
              ? C.rowEmpty.note
              : undefined
        }
      >
        {show(data.channels, (rows) => (
          <DataTable
            label={C.channels.label}
            variant="flush"
            columns={chCols(today, q)}
            rows={
              withId(
                rows,
                (r) => r.source,
              ) /* 순서는 읽기 층(byLargest — 파일과 같음) */
            }
            minWidth={760}
          />
        ))}
      </Section>
      <Section
        id={SECTION.ads}
        title={C.ads.title}
        description={
          someEmpty(data.ads, (r) => !r.hasData) ? C.rowEmpty.note : undefined
        }
      >
        {show(data.ads, (rows) => (
          <DataTable
            label={C.ads.label}
            variant="flush"
            columns={adCols(today, q)}
            rows={withId(rows, (r) => r.source)}
            minWidth={820}
          />
        ))}
      </Section>
      <Section
        id={SECTION.products}
        title={C.products.title}
        description={C.products.noneNote}
      >
        {show(data.products, (rows) => (
          <DataTable
            label={C.products.label}
            variant="flush"
            columns={prCols(rows.reduce((a, r) => a + r.sales, 0))}
            rows={withId(rows, (r) => r.key)}
            minWidth={560}
            empty={
              <EmptyState title={C.products.empty} level={3} variant="line" />
            }
          />
        ))}
      </Section>
      <Section
        id={SECTION.daily}
        title={C.daily.title}
        description={
          <>
            {data.days >= MAX_DAYS
              ? C.daily.descriptionMax(MAX_DAYS)
              : C.daily.description}
            {someEmpty(data.trend, (r) => !r.hasSales || !r.hasAd)
              ? ` · ${C.rowEmpty.note}`
              : null}
            {/* 한쪽에만 걸리는 거르기면 ROAS 칸이 모두 「—」 — 지표 칸과 같은 까닭을 표 위에(R-367) */}
            {((k) => (k ? ` · ${T.oneSided[k](C.daily.cols.roas)}` : null))(
              oneSidedOf(q),
            )}
          </>
        }
        action={
          <SegmentedControl
            label={C.daily.group}
            isLabelHidden
            value={q.group}
            options={(["day", "week", "month"] as const).map((g) => ({
              value: g,
              label: C.daily.groups[g],
            }))}
            onChange={(v) => v && go({ group: v as SalesQuery["group"] })}
          />
        }
      >
        {show(data.trend, (rows) => (
          <DataTable
            label={C.daily.label(C.daily.groups[q.group])}
            variant="flush"
            columns={dailyCols(q.group, cmp, data.reflected, q)}
            rows={withId(rows, (r) => r.range)}
            minWidth={cmp ? 620 : 480}
          />
        ))}
      </Section>
      <Section id={SECTION.notes} title={C.notes.title}>
        <BulletList items={C.notes.items} />
        <SectionHead title={C.notes.defsTitle} level={3} />
        <DetailList
          items={(Object.keys(C.notes.defs) as TileId[]).map((k) => ({
            label: T.names[k],
            // 매출 정의에 이 기간 취소 건수 · 금액(명세 REQ-26 「매출 칸 정의 설명에」)
            value:
              k === "sales" && cancelled && cancelled.count > 0
                ? `${C.notes.defs[k]} ${T.cancelled(num(cancelled.count), num(cancelled.won))}`
                : C.notes.defs[k],
          }))}
        />
      </Section>
      {overlays}
    </OverviewPage>
  )
}

/** 불러오는 중 — 같은 차례의 칸 모양 자리(명세 「칸 모양 자리 표시」). 템플릿의 loading(본문 전체를 한 뼈대로)이 아니라 칸마다 제 뼈대.
 *  처음 까닭이던 kui 결함(템플릿 loading이 aria-hidden뿐 — docs/시안.md 제약 8)은 v0.12.0에서 고쳐졌고(inert) 꼴은 판정 J-35까지 그대로.
 *  지표 칸은 제 isLoading으로 aria-busy를 단다 */
export function SalesLoading({
  period,
}: {
  /** 주소 조건만으로 만든 기간(page.tsx loadingPeriodOf) — 시안 B처럼 머리 글 · 동작 자리를 그대로 둔다 */
  period?: { period: string; days: number } | null
}) {
  return (
    <OverviewPage
      width="full"
      header={{
        title: C.title,
        description: period
          ? `${period.period}(${C.days(period.days)})`
          : undefined,
      }}
      // 불러오는 동안은 잠깐 못 씀(kui 규칙 29) — 자리가 흔들리지 않게 본 화면과 같은 단추 · 같은 차례(HEADER_ACTIONS · R-356)
      secondaryActions={HEADER_ACTIONS.map((k) =>
        k === "export"
          ? {
              label: C.export.open,
              menu: [],
              onAction: () => {},
              isDisabled: true,
            }
          : {
              label: k === "pick" ? C.pick.open : C.ask.open,
              onPress: () => {},
              isDisabled: true,
            },
      )}
    >
      <Skeleton shape="line" width="60%" />
      <StatTiles label={T.label} tiles={[]} isLoading skeletonTiles={8} />
      <Split>
        <Panel title={C.chart.title} headingLevel={2}>
          <Skeleton shape="box" />
        </Panel>
        <Section title={C.status.title}>
          <Skeleton lines={5} />
        </Section>
      </Split>
      <Section title={C.channels.title}>
        {/* 표 자리는 줄 모양 뼈대(수집 로그와 같음). 표 뼈대(DataTable isLoading)의 빈 행 머리 칸 결함은 kui v0.12.0에서 고쳐짐 — 표 모양으로 바꿀지는 판정 J-35 */}
        <SkeletonGroup label={C.channels.label}>
          <Skeleton lines={5} />
        </SkeletonGroup>
      </Section>
    </OverviewPage>
  )
}
