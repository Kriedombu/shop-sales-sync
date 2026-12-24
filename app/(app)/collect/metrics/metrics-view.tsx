"use client"
// SC-12 운영 지표(docs/spec/screens.md SC-12 · REQ-50 · 결정 D-049) — 시안 W14(app/design/sian/screens/w14-metrics.tsx · 시안 B · 팔레트 2)
// 차례: 기간 줄 → 띠(거절 E59 · 끝나지 않은 작업) → 지표 칸 넷 + 기준 각주 → 그래프 카드 둘(날별 작업 수 │ 날별 걸린 시간) → 곳별 표
// 지금 판에 없는 꼴은 시안과 같게 근사(협업 요청 K-14 누적 막대 → 작업 수 막대 + 끝내 실패 막대 · K-16 칸 이름 옆 ⓘ → 기준 각주)
// 값은 서버가 읽은 Metrics(lib/data/metrics.ts)만 — 읽지 못하면 지표 칸 · 그래프 · 표 자리만 「다시 시도」(기간 줄은 그대로 · E60)
// 조회자 · 관리자 모두 같은 화면(바꾸는 동작 없음)
import type { ReactNode } from "react"
import { useRouter } from "next/navigation"
import {
  Alert,
  AreaChart,
  Bars,
  ChartFrame,
  DataTable,
  DateRangePicker,
  EmptyState,
  ErrorState,
  FilterBar,
  OverviewPage,
  Panel,
  Prose,
  SectionHead,
  Skeleton,
  SkeletonGroup,
  Split,
  Stack,
  StatTiles,
  StatusBadge,
  TextLink,
  dateRangeText,
  dateText,
  dateTimeText,
  type Column,
  type StatTile,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import {
  METRICS_RANGES,
  presetRange,
  type Metrics,
  type MetricsRange,
  type MetricsSource,
  type SourceState,
} from "@/lib/data/metrics"
import { failHref, pctOf, rangeText, tookText } from "./format"

const M = COPY.screens.metrics
const STATES = COPY.screens.sales.states

export type MetricsData = {
  range: MetricsRange
  today: string
  metrics: Metrics | { error: true }
}

const TONE: Record<SourceState, "success" | "info" | "warning" | "danger"> = {
  ok: "success",
  running: "info",
  retry: "warning",
  failed: "danger",
}
const StateBadge = ({ s }: { s: SourceState }) => (
  <StatusBadge tone={TONE[s]}>{STATES[s]}</StatusBadge>
)
/** 상태 열의 폭 — 가장 긴 배지에 맞춤 */
const STATE_FIT = (Object.keys(TONE) as SourceState[]).map((s) => (
  <StateBadge key={s} s={s} />
))

const num = (n: number) => n.toLocaleString("ko-KR")

/** 그래프 칸 — 흰 바탕 카드(D-017) 안 ChartFrame(svg 이름 · 설명이 여기서 — test/unit/chart-frame.test.mjs) */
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

function Retry() {
  const router = useRouter()
  return (
    <ErrorState
      variant="block"
      title={M.loadError}
      description={M.loadErrorHelp}
      onRetry={() => router.refresh()}
      live
    />
  )
}

function tilesOf(m: Metrics): StatTile[] {
  const t = m.total
  const pct = pctOf(t)
  const none = t.jobs === 0
  return [
    {
      id: "rate",
      label: M.tiles.rate,
      value: pct === null ? M.dash : M.rate(pct),
      hint: none ? (
        M.tiles.noJobs
      ) : (
        <Stack gap="tight">
          <span>{M.tiles.rateHint(t.failed, t.jobs)}</span>
          {t.failed > 0 ? <span>{M.tiles.failLink(t.failed)}</span> : null}
        </Stack>
      ),
      // 실패가 있으면 칸 전체가 실행 목록 링크(곳 없이 — screens.md SC-12)
      ...(t.failed > 0 ? { href: failHref(m.range) } : {}),
    },
    none
      ? { id: "fetched", label: M.tiles.fetched, value: M.dash }
      : {
          id: "fetched",
          label: M.tiles.fetched,
          value: t.fetched,
          unit: COPY.unit.count,
          hint: M.tiles.fetchedHint,
        },
    {
      id: "p50",
      label: M.tiles.p50,
      value: tookText(t.p50),
      hint: none ? undefined : M.tiles.tookHint,
    },
    {
      id: "p95",
      label: M.tiles.p95,
      value: tookText(t.p95),
      hint: none ? undefined : M.tiles.tookHint,
    },
  ]
}

function sourceCols(m: Metrics): Column<MetricsSource>[] {
  const C = M.sources.cols
  return [
    { id: "name", label: C.name, cell: (r) => r.name, isRowHeader: true },
    {
      id: "last",
      label: C.last,
      cell: (r) => (r.last ? <StateBadge s={r.last} /> : M.sources.never),
      fit: STATE_FIT,
    },
    {
      id: "jobs",
      label: C.jobs,
      cell: (r) => (r.jobs === 0 ? M.dash : num(r.jobs)),
      isNumeric: true,
    },
    {
      id: "rate",
      label: C.rate,
      cell: (r) => {
        const pct = pctOf(r)
        if (pct === null) return M.dash
        const text = M.sources.rateCell(pct, r.failed, r.jobs)
        return r.failed > 0 ? (
          <TextLink href={failHref(m.range, r.code)} variant="cell">
            {text}
          </TextLink>
        ) : (
          text
        )
      },
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "p50",
      label: C.p50,
      cell: (r) => tookText(r.p50),
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "p95",
      label: C.p95,
      cell: (r) => tookText(r.p95),
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "fetched",
      label: C.fetched,
      cell: (r) => (r.jobs === 0 ? M.dash : num(r.fetched)),
      isNumeric: true,
    },
    {
      id: "lastAt",
      label: C.lastAt,
      cell: (r) => (r.lastAt ? dateTimeText(r.lastAt) : M.sources.never),
      isNowrap: true,
    },
  ]
}

export function MetricsView({ data }: { data: MetricsData }) {
  const router = useRouter()
  const { range, today } = data
  const m = "error" in data.metrics ? null : data.metrics
  const presets = METRICS_RANGES.map((p) => {
    const r = presetRange(p, today)
    return {
      key: p,
      label: M.withRange(
        M.presets[p],
        dateRangeText(r.from, r.to, { style: "short", today }),
      ),
      value: r,
    }
  })
  const pick = (v: { from: string; to: string }) => {
    const p = presets.find(
      (x) => x.value.from === v.from && x.value.to === v.to,
    )
    router.push(
      p
        ? p.key === "7d"
          ? "/collect/metrics"
          : `/collect/metrics?range=${p.key}`
        : `/collect/metrics?from=${v.from}&to=${v.to}`,
      { scroll: false },
    )
  }

  const notices = [
    range.rejected ? (
      <Alert
        key="rejected"
        tone="warning"
        title={M.rangeTooLong}
        description={M.rangeReset}
      />
    ) : null,
    m && m.unfinished > 0 ? (
      <Alert
        key="unfinished"
        tone="warning"
        title={M.unfinished(m.unfinished)}
        description={
          <>
            {M.unfinishedHelp}{" "}
            <TextLink href="/collect">{M.unfinishedLink}</TextLink>
          </>
        }
      />
    ) : null,
  ].filter(Boolean)

  const none = m !== null && m.total.jobs === 0
  const noJobs = <EmptyState variant="line" title={M.none} />
  const label = (day: string) => dateText(day, { style: "short", today })
  // 걸린 시간은 끝난 작업이 있는 날만 점으로(없는 날을 0초로 그리면 빠른 날처럼 보임)
  const tookDays = m ? m.days.filter((d) => d.p50 !== null) : []

  return (
    <OverviewPage
      width="full"
      header={{
        title: M.title,
        description: M.description(rangeText(range, today)),
      }}
      notice={notices.length ? <Stack>{notices}</Stack> : undefined}
    >
      <FilterBar label={M.filters}>
        <DateRangePicker
          label={M.period}
          value={{ from: range.from, to: range.to }}
          maxValue={today}
          presets={presets.map(({ label, value }) => ({ label, value }))}
          onChange={(v) => {
            if (v.from && v.to) pick({ from: v.from, to: v.to })
          }}
        />
      </FilterBar>
      {m === null ? (
        <Retry />
      ) : (
        <Stack gap="item">
          <StatTiles
            label={M.tiles.label}
            formatValue={num}
            tiles={tilesOf(m)}
          />
          <Prose>
            <p>
              <small>{M.footnote}</small>
            </p>
          </Prose>
        </Stack>
      )}
      <Split layout="half">
        <ChartCard
          title={M.jobsChart.title}
          summary={
            m === null
              ? M.loadError
              : none
                ? M.tiles.noJobs
                : M.jobsChart.summary(m.total.jobs, m.total.failed)
          }
        >
          {m === null ? (
            <Retry />
          ) : none ? (
            noJobs
          ) : (
            <Stack gap="item">
              <small>{M.jobsChart.jobsCaption}</small>
              <Bars
                name={M.jobsChart.jobs}
                isInteger
                format={num}
                data={m.days.map((d) => ({
                  label: label(d.day),
                  range: dateText(d.day),
                  value: d.jobs,
                }))}
              />
              <small>{M.jobsChart.failedCaption(m.total.failed)}</small>
              <Bars
                name={M.jobsChart.failed}
                isInteger
                format={num}
                height={120}
                data={m.days.map((d) => ({
                  label: label(d.day),
                  range: dateText(d.day),
                  value: d.failed,
                  tone: "danger" as const,
                }))}
              />
            </Stack>
          )}
        </ChartCard>
        <ChartCard
          title={M.tookChart.title}
          summary={
            m === null
              ? M.loadError
              : none
                ? M.tiles.noJobs
                : M.tookChart.summary(
                    tookText(m.total.p50),
                    tookText(m.total.p95),
                  )
          }
        >
          {m === null ? (
            <Retry />
          ) : none ? (
            noJobs
          ) : (
            <AreaChart
              name={M.tookChart.p50}
              format={(v) => tookText(v)}
              axis={(v) => tookText(v)}
              data={tookDays.map((d) => ({
                label: label(d.day),
                range: dateText(d.day),
                value: d.p50 ?? 0,
              }))}
              compare={{
                name: M.tookChart.p95,
                data: tookDays.map((d) => ({
                  label: label(d.day),
                  range: dateText(d.day),
                  value: d.p95 ?? 0,
                })),
              }}
            />
          )}
        </ChartCard>
      </Split>
      <Stack gap="item">
        <SectionHead title={M.sources.title} />
        {m === null ? (
          <Retry />
        ) : none ? (
          // 빈 기간은 표 자리도 한 줄(screens.md 「운영 지표 상태」 빈 — 곳마다 「–」 열한 줄을 늘어놓지 않음)
          noJobs
        ) : (
          <DataTable
            label={M.sources.label}
            variant="flush"
            columns={sourceCols(m)}
            rows={m.sources.map((x) => ({ ...x, id: x.code }))}
            narrow="list"
            minWidth={980}
          />
        )}
      </Stack>
    </OverviewPage>
  )
}

/** 로딩(loading.tsx) — 기간 줄 자리 · 지표 칸 · 그래프 · 표 자리(SkeletonGroup: 읽는 글 하나 — 다른 쪽과 같은 꼴) */
export function MetricsLoading() {
  return (
    <OverviewPage width="full" header={{ title: M.title }}>
      <Skeleton shape="line" width="40%" />
      <StatTiles label={M.tiles.label} tiles={[]} isLoading skeletonTiles={4} />
      <Split layout="half">
        <Panel title={M.jobsChart.title} headingLevel={2}>
          <Skeleton shape="box" />
        </Panel>
        <Panel title={M.tookChart.title} headingLevel={2}>
          <Skeleton shape="box" />
        </Panel>
      </Split>
      <Stack gap="item">
        <SectionHead title={M.sources.title} />
        <SkeletonGroup label={M.loading}>
          <Skeleton lines={7} />
        </SkeletonGroup>
      </Stack>
    </OverviewPage>
  )
}
