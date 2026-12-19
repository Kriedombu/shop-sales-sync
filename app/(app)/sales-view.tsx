"use client"
// SC-2 통합 매출(docs/spec/screens.md SC-2) — 고른 시안 B(app/design/sian/screens/sales.tsx · D-017 · 팔레트 2 · 흰 본문 D-023)
// 차례: 제목 + 동작(지표 칸 고르기 · 질문하기) → 기간 · 비교 · 거르기 한 줄(W2-1) → 띠(주소 조건 · 조회자 · 경고) → 지표 칸(링크 꼴)
// → 추이 그래프(흰 카드 D-017) | 수집 상태 → 채널별 · 매체별 · 상품별 · 일 · 주 · 월 표 → 기준 · 지표 정의
// 값은 서버가 만든 SalesViewData(lib/sales/view.ts)만 받는다 — 칸마다 { ok: false }면 그 칸만 「다시 시도」(다른 칸은 그대로)
// 조건은 주소 쿼리(?from · to · brand · compare · group · vat · campaign · product · status)에 두어 새로 고쳐도 유지(lib/sales/query.ts toSearch)
import { useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import {
  Alert,
  AlertActions,
  AreaChart,
  BulletList,
  ButtonLink,
  ChartFrame,
  DataTable,
  DateRangePicker,
  DetailList,
  Drawer,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterPick,
  Meter,
  OverviewPage,
  Panel,
  Prose,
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
  type Column,
  type StatTile,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { presetsOf, ratio2, toSearch, type SalesQuery } from "@/lib/sales/query"
import type {
  AdView,
  ChannelView,
  MetricView,
  Part,
  ProductView,
  SalesViewData,
  SourceState,
  SummaryView,
  TrendView,
} from "@/lib/sales/view"
import type { TileId } from "@/lib/settings/rules"
import { TilePicker } from "./tile-picker"

const C = COPY.screens.sales
const F = C.filter
const T = C.tiles

// ── 글 도우미(정수 원 · 음수는 「−」 U+2212 — 명세 간이 손익) ──
const num = (v: number) =>
  v < 0 ? `−${(-v).toLocaleString("ko-KR")}` : v.toLocaleString("ko-KR")
const won = (v: number) => `${num(v)}원`
const times = (v: string | null) =>
  v === null ? C.none : T.times(v.replace(/^-/, "−"))
const changeText = (c: string | null, compare: SalesQuery["compare"]) =>
  compare === "none"
    ? null
    : c === null
      ? T.noCompare
      : Number(c) > 0
        ? T.up(c)
        : Number(c) < 0
          ? T.down(c.replace(/^-/, ""))
          : T.flat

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
/** 상태 열의 폭 — 가장 긴 배지에 맞춤 */
const STATE_FIT = (Object.keys(STATE_TONE) as SourceState[]).map((s) => (
  <StateBadge key={s} s={s} />
))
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
  reported_roas: "#sc2-ads",
}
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

function tileOf(
  id: TileId,
  s: SummaryView,
  q: SalesQuery,
  role: SalesViewData["role"],
): StatTile {
  const m: MetricView = s.metrics[id]
  const lines: ReactNode[] = []
  const missingCosts = s.noCosts && COST_TILES.includes(id)
  if (missingCosts) lines.push(role === "admin" ? T.noCosts : T.noCostsViewer)
  else {
    const ch = changeText(m.change, q.compare)
    if (ch) lines.push(ch)
  }
  if (id === "roas" && m.value === null) lines.push(T.noAd)
  if (id === "simple_profit") lines.push(T.simpleNote)
  if (id === "sales" && s.cancelled.count > 0)
    lines.push(T.cancelled(num(s.cancelled.count), num(s.cancelled.won)))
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
  const target = s.targets.find((t) => t.metric === id)
  if (target) {
    const goal =
      typeof target.target === "number"
        ? won(target.target)
        : times(target.target)
    lines.push(T.target(target.month, goal))
    if (target.pct !== null)
      lines.push(
        <Meter
          key="meter"
          label={T.targetMeter(T.names[id])}
          hideLabel
          value={Math.min(Number(target.pct), 100)}
          maxValue={100}
          valueLabel={`${target.pct}%`}
        />,
      )
  }
  const hint = lines.length ? (
    <Stack gap="tight">
      {lines.map((l, i) =>
        typeof l === "string" ? <span key={i}>{l}</span> : l,
      )}
    </Stack>
  ) : undefined
  const href = missingCosts ? "/settings/costs" : TILE_HREF[id]
  const label = T.names[id]
  if (MONEY.includes(id))
    return {
      id,
      label,
      value: typeof m.value === "number" ? m.value : null,
      unit: "원",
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

const CH_COLS: Column<ChannelView & { id: string }>[] = [
  {
    id: "name",
    label: C.channels.cols.name,
    cell: (r) => <Truncate maxWidth="14rem">{r.name}</Truncate>,
    isRowHeader: true,
  },
  {
    id: "sales",
    label: C.channels.cols.sales,
    cell: (r) => won(r.sales),
    isNumeric: true,
  },
  {
    id: "orders",
    label: C.channels.cols.orders,
    cell: (r) => num(r.orders),
    isNumeric: true,
  },
  {
    id: "cancelled",
    label: C.channels.cols.cancelled,
    cell: (r) => num(r.cancelled),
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
    cell: (r) => r.reflected ?? C.none,
    isNowrap: true,
  },
  {
    id: "state",
    label: C.channels.cols.state,
    cell: (r) => <StateBadge s={r.status} />,
    fit: STATE_FIT,
  },
]

const AD_COLS: Column<AdView & { id: string }>[] = [
  {
    id: "name",
    label: C.ads.cols.name,
    cell: (r) => <Truncate maxWidth="14rem">{r.name}</Truncate>,
    isRowHeader: true,
  },
  {
    id: "spend",
    label: C.ads.cols.spend,
    cell: (r) =>
      r.provisional ? (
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
    cell: (r) => num(r.impressions),
    isNumeric: true,
  },
  {
    id: "clicks",
    label: C.ads.cols.clicks,
    cell: (r) => num(r.clicks),
    isNumeric: true,
  },
  {
    id: "reported",
    label: C.ads.cols.reported,
    cell: (r) => times(r.reportedRoas),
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
    cell: (r) => r.reflected ?? C.none,
    isNowrap: true,
  },
  {
    id: "state",
    label: C.ads.cols.state,
    cell: (r) => <StateBadge s={r.status} />,
    fit: STATE_FIT,
  },
]

const PR_COLS: Column<ProductView & { id: string }>[] = [
  {
    id: "name",
    label: C.products.cols.name,
    cell: (r) => (
      <Truncate maxWidth="18rem">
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
    id: "cancelled",
    label: C.products.cols.cancelled,
    cell: (r) => num(r.cancelled),
    isNumeric: true,
  },
]

function dailyCols(compare: boolean): Column<TrendView & { id: string }>[] {
  const cols: Column<TrendView & { id: string }>[] = [
    {
      id: "bucket",
      label: C.daily.cols.bucket,
      cell: (r) => r.range,
      isRowHeader: true,
      isNowrap: true,
    },
    {
      id: "sales",
      label: C.daily.cols.sales,
      cell: (r) => won(r.sales),
      isNumeric: true,
    },
    {
      id: "spend",
      label: C.daily.cols.spend,
      cell: (r) =>
        r.provisional ? (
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
      cell: (r) => times(ratio2(BigInt(r.sales), BigInt(r.adCost))),
      isNumeric: true,
    },
  ]
  if (compare)
    cols.push({
      id: "compare",
      label: C.daily.cols.compareSales,
      cell: (r) => (r.compareSales === null ? C.none : won(r.compareSales)),
      isNumeric: true,
    })
  return cols
}

const withId = <T extends object>(xs: readonly T[], key: (x: T) => string) =>
  xs.map((x) => ({ ...x, id: key(x) }))

/** 칸 하나 — 읽었으면 그리고, 못 읽었으면 다시 시도 */
const show = <T,>(p: Part<T>, draw: (d: T) => ReactNode) =>
  p.ok ? draw(p.data) : <Retry />

export function SalesView({ data }: { data: SalesViewData }) {
  const router = useRouter()
  const q = data.query
  const [picking, setPicking] = useState(false)
  const [asking, setAsking] = useState(false)
  const opener = useRef<HTMLElement | null>(null)

  const go = (patch: Partial<SalesQuery>) =>
    router.push(`/${toSearch({ ...q, ...patch }, data.today)}`, {
      scroll: false,
    })

  const brandName =
    q.brand === "all"
      ? F.brandAll
      : ((data.filters.ok
          ? data.filters.data.brands.find((b) => b.id === q.brand)?.name
          : null) ?? q.brand)
  const description = C.describe(
    `${data.periodText}(${C.days(data.days)})`,
    brandName,
    data.reflected,
  )

  const presets = presetsOf(data.today)
  const filters = (
    <FilterBar label={F.label}>
      <DateRangePicker
        label={F.period}
        value={{ from: q.from, to: q.to }}
        maxValue={data.today}
        presets={[
          { label: F.presets.yesterday, value: presets.yesterday },
          { label: F.presets.d7, value: presets.d7 },
          { label: F.presets.d30, value: presets.d30 },
          { label: F.presets.month, value: presets.month },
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
          label: F.compares[v],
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
      <FilterPick
        label={F.campaign}
        value={q.campaign}
        options={
          data.filters.ok
            ? data.filters.data.campaigns.map((c) => ({
                value: c.key,
                label: c.name,
              }))
            : []
        }
        onChange={(v) => go({ campaign: v })}
      />
      <FilterPick
        label={F.product}
        value={q.product}
        options={[
          ...(data.filters.ok
            ? data.filters.data.products.map((p) => ({
                value: p.key,
                label: p.name,
              }))
            : []),
          { value: "none", label: F.productNone },
        ]}
        onChange={(v) => go({ product: v })}
      />
      <FilterPick
        label={F.status}
        value={q.status}
        options={(["normal", "cancelled"] as const).map((v) => ({
          value: v,
          label: F.statuses[v],
        }))}
        onChange={(v) => go({ status: v as SalesQuery["status"] })}
      />
    </FilterBar>
  )

  const st = data.status.ok ? data.status.data : null
  const warn =
    st && (st.failed > 0 || st.checks > 0 || st.stale) ? (
      <Alert
        tone="warning"
        title={C.warn.title(st.failed, st.checks, st.stale)}
        description={C.warn.description}
      >
        <AlertActions>
          <ButtonLink href="/collect" variant="secondary">
            {C.warn.action}
          </ButtonLink>
        </AlertActions>
      </Alert>
    ) : null
  const notices = [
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
    warn ? <Stack key="w">{warn}</Stack> : null,
  ].filter(Boolean)

  const header = {
    title: C.title,
    description:
      data.hasAny === false ? `${data.periodText} · ${brandName}` : description,
  }
  const actions = [
    {
      label: C.pick.open,
      onPress: (o: HTMLElement | null) => {
        opener.current = o
        setPicking(true)
      },
    },
    {
      label: C.ask.open,
      onPress: (o: HTMLElement | null) => {
        opener.current = o
        setAsking(true)
      },
    },
  ]
  const overlays = (
    <>
      <TilePicker
        tiles={data.tiles}
        isOpen={picking}
        onOpenChange={setPicking}
        returnFocus={opener}
      />
      <Drawer
        title={C.ask.title}
        isOpen={asking}
        onOpenChange={setAsking}
        placement="right"
        size="panel"
      >
        <Prose>
          <p>{C.ask.body}</p>
        </Prose>
      </Drawer>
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
          title={C.empty}
          description={C.emptyHelp}
          level={2}
          actions={<ButtonLink href="/collect">{C.toCollect}</ButtonLink>}
        />
        {overlays}
      </OverviewPage>
    )

  const compareOn = q.compare !== "none"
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
          tiles={data.tiles.map((t) => tileOf(t.id, s, q, data.role))}
        />
      ))}
      <Split>
        <ChartCard
          title={C.chart.title}
          summary={
            data.trend.ok
              ? (() => {
                  const cur = data.trend.data.reduce((a, r) => a + r.sales, 0)
                  const prev = data.trend.data.reduce(
                    (a, r) => a + (r.compareSales ?? 0),
                    0,
                  )
                  return compareOn &&
                    data.trend.data.some((r) => r.compareSales !== null)
                    ? C.chart.sum(num(prev), num(cur))
                    : C.chart.sumNoCompare(num(cur))
                })()
              : C.error
          }
        >
          {show(data.trend, (rows) => (
            <AreaChart
              name={C.chart.series}
              height={300}
              isInteger
              format={won}
              data={rows.map((r) => ({
                label: r.label,
                range: r.range,
                value: r.sales,
              }))}
              compare={
                compareOn && rows.some((r) => r.compareSales !== null)
                  ? {
                      name: C.chart.compare,
                      data: rows.map((r) => ({
                        label: r.label,
                        range: r.range,
                        value: r.compareSales ?? 0,
                      })),
                    }
                  : undefined
              }
            />
          ))}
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
      <Section id={SECTION.channels} title={C.channels.title}>
        {show(data.channels, (rows) => (
          <DataTable
            label={C.channels.label}
            variant="flush"
            columns={CH_COLS}
            rows={withId(rows, (r) => r.source)}
            minWidth={760}
          />
        ))}
      </Section>
      <Section id={SECTION.ads} title={C.ads.title}>
        {show(data.ads, (rows) => (
          <DataTable
            label={C.ads.label}
            variant="flush"
            columns={AD_COLS}
            rows={withId(rows, (r) => r.source)}
            minWidth={820}
          />
        ))}
      </Section>
      <Section id={SECTION.products} title={C.products.title}>
        {show(data.products, (rows) => (
          <DataTable
            label={C.products.label}
            variant="flush"
            columns={PR_COLS}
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
        description={C.daily.description}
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
            columns={dailyCols(compareOn)}
            rows={withId(rows, (r) => r.range)}
            minWidth={compareOn ? 620 : 480}
          />
        ))}
      </Section>
      <Section id={SECTION.notes} title={C.notes.title}>
        <BulletList items={C.notes.items} />
        <SectionHead title={C.notes.defsTitle} level={3} />
        <DetailList
          items={(Object.keys(C.notes.defs) as TileId[]).map((k) => ({
            label: T.names[k],
            value: C.notes.defs[k],
          }))}
        />
      </Section>
      {overlays}
    </OverviewPage>
  )
}

/** 불러오는 중 — 같은 차례의 칸 모양 자리(명세 「칸 모양 자리 표시」). 템플릿의 loading은 쓰지 않는다 — 본문을 aria-hidden으로만
 *  감싸 안의 초점 받는 요소(표 스켈레톤)를 막지 못함(axe aria-hidden-focus · 수집 로그 loading.tsx와 같은 까닭 · docs/시안.md 제약 8).
 *  지표 칸 · 표는 제 isLoading으로 aria-busy를 단다 */
export function SalesLoading() {
  return (
    <OverviewPage width="full" header={{ title: C.title }}>
      <Skeleton shape="line" width="60%" />
      <StatTiles label={T.label} tiles={[]} isLoading skeletonTiles={4} />
      <Split>
        <Panel title={C.chart.title} headingLevel={2}>
          <Skeleton shape="box" />
        </Panel>
        <Section title={C.status.title}>
          <Skeleton lines={5} />
        </Section>
      </Split>
      <Section title={C.channels.title}>
        {/* 표 스켈레톤(DataTable isLoading)은 줄 머리 칸이 비어 axe empty-table-header — 줄 모양 자리로(수집 로그와 같음 · 제약 표) */}
        <SkeletonGroup label={C.channels.label}>
          <Skeleton lines={5} />
        </SkeletonGroup>
      </Section>
    </OverviewPage>
  )
}
