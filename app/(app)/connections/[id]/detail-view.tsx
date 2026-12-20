"use client"
// SC-6.2 연결 상세 — 시안 B ConnectionDetailScreen(DetailPage full · 밑줄 탭 P10-1) · 기록 · 설정 탭은 W8 시안(w8-connections.tsx)
// 머리: 이름 · 곳 → 고객사 DB · 주기 · 상태 배지 / 지금 수집(주) · 멈추기 · 다시 켜기 · 다시 연결 — 파일 곳은 파일 올리기(주) · 손 입력
// 머리 아래: 누른 결과 → 저절로 멈춤 띠(연속 N번 + 다시 켜기) · 사람이 멈춤 띠 → 해결 안내(끝내 실패 · REQ-36)
// 탭은 주소 ?tab=(새로 고쳐도 그대로) — 누르면 바로 바뀌고 그 탭 내용은 서버가 읽어 오는 동안 자리 표시
// 조회자: 주 동작 없이 보조 동작 비활성 + 「관리자만 할 수 있습니다」(kui 제약 6)
import { usePathname, useRouter } from "next/navigation"
import { useState, useTransition, type ReactNode } from "react"
import {
  Alert,
  AlertActions,
  Bars,
  Button,
  ButtonLink,
  ChartFrame,
  DateRangePicker,
  DetailPage,
  EmptyState,
  ErrorState,
  FilterBar,
  Panel,
  Skeleton,
  SkeletonGroup,
  Stack,
  StatTiles,
  Tabs,
  type SecondaryAction,
  type StatusTone,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { addDays } from "@/lib/collect/time.mjs"
import {
  DETAIL_TABS,
  type DetailTab as Tab,
  type HistoryFilter,
  type OverviewPeriod,
} from "@/lib/data/connections-query"
import { collectNow } from "../../collect/actions"
import { pause, resume } from "../actions"
import type { DayView, DetailView } from "../conn-view"
import { HistoryTab, SettingsTab, type HistoryPage } from "./detail-tabs"

const C = COPY.screens.connections
const D = C.detail
const O = D.overview

export type Notice = {
  tone: "success" | "info" | "danger"
  title: string
  description?: string
}

export type DetailProps = {
  conn: DetailView | null | { error: true }
  tab: Tab
  viewer: boolean
  /** 개요 탭일 때만 */
  overview?: {
    period: OverviewPeriod
    today: string
    days: DayView[] | { error: true }
  }
  /** 기록 탭일 때만 */
  history?: { filter: HistoryFilter; page: HistoryPage | { error: true } }
  /** 다른 화면에서 끝내고 온 결과(?done= — 만듦 · 다시 연결함) */
  done?: Notice
}

const noop = () => undefined

export function ConnectionDetailView(p: DetailProps) {
  const router = useRouter()
  const path = usePathname()
  const [pending, start] = useTransition()
  const [notice, setNotice] = useState<Notice | null>(p.done ?? null)
  // 누른 탭은 바로 보이고, 그 탭 내용은 서버에서 온 뒤 — 주소가 바뀌면 따라감(렌더 중 맞춤)
  const [shown, setShown] = useState<Tab>(p.tab)
  const [prevTab, setPrevTab] = useState<Tab>(p.tab)
  if (p.tab !== prevTab) {
    setPrevTab(p.tab)
    setShown(p.tab)
  }

  if (p.conn === null)
    return (
      <DetailPage width="full" header={{ title: D.title }}>
        <EmptyState
          variant="card"
          title={D.notFound}
          description={D.notFoundHelp}
          level={2}
          actions={
            <ButtonLink href="/connections" variant="outline">
              {D.toList}
            </ButtonLink>
          }
        />
      </DetailPage>
    )
  if ("error" in p.conn)
    return (
      <DetailPage width="full" header={{ title: D.title }}>
        <ErrorState
          variant="block"
          title={D.error}
          description={COPY.screens.settings.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      </DetailPage>
    )
  const conn = p.conn
  const viewer = p.viewer
  const paused = conn.state === "paused"
  const base = `/connections/${conn.id}`

  /** 머리 동작 — 결과는 머리 아래 알림 · 화면은 서버에서 다시 읽음 */
  const run = (
    fn: () => Promise<
      { ok: true } | { ok: false; code: string; message: string }
    >,
    done: Notice | (() => Notice),
  ) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) {
        if (r.code === "UNAUTHENTICATED")
          router.push(`/login?next=${encodeURIComponent(base)}`)
        setNotice({ tone: "danger", title: r.message })
        return
      }
      setNotice(typeof done === "function" ? done() : done)
      router.refresh()
    })

  const collect = () =>
    start(async () => {
      const r = await collectNow({ account: conn.id })
      if (!r.ok) {
        if (r.code === "UNAUTHENTICATED")
          router.push(`/login?next=${encodeURIComponent(base)}`)
        setNotice({ tone: "danger", title: r.message })
        return
      }
      setNotice(
        r.data.alreadyRunning
          ? {
              tone: "info",
              title: D.alreadyRunning,
              description: D.alreadyRunningHelp,
            }
          : { tone: "success", title: D.started, description: D.startedHelp },
      )
      router.refresh()
    })
  const doPause = () =>
    run(() => pause({ accountId: conn.id }), {
      tone: "success",
      title: D.paused,
      description: D.pausedHelp,
    })
  const doResume = () =>
    run(() => resume({ accountId: conn.id }), {
      tone: "success",
      title: D.resumed,
      description: D.resumedHelp,
    })

  const secondaryActions: SecondaryAction[] = conn.file
    ? viewer
      ? [
          { label: D.upload, onPress: noop, isDisabled: true },
          { label: D.manual, onPress: noop, isDisabled: true },
        ]
      : [{ label: D.manual, href: `${base}/manual` }]
    : viewer
      ? [
          { label: D.collectNow, onPress: noop, isDisabled: true },
          {
            label: paused ? D.resume : D.pause,
            onPress: noop,
            isDisabled: true,
          },
          { label: D.reconnect, onPress: noop, isDisabled: true },
        ]
      : [
          ...(paused
            ? []
            : [{ label: D.pause, onPress: doPause, isDisabled: pending }]),
          { label: D.reconnect, href: `${base}/reconnect` },
        ]
  const primaryAction = viewer
    ? undefined
    : conn.file
      ? { label: D.upload, href: `${base}/upload` }
      : paused
        ? { label: D.resume, onPress: doResume, isPending: pending }
        : { label: D.collectNow, onPress: collect, isPending: pending }

  const notices: ReactNode[] = []
  if (viewer)
    notices.push(
      <Alert
        key="viewer"
        tone="info"
        title={C.viewer.title}
        description={C.viewer.description(
          conn.file ? D.viewerWhatFile : D.viewerWhat,
        )}
      />,
    )
  if (notice)
    notices.push(
      <Alert
        key="notice"
        tone={notice.tone}
        title={notice.title}
        description={notice.description}
        live={notice.tone === "danger" ? "alert" : "status"}
      />,
    )
  if (conn.autoPaused && paused)
    notices.push(
      <Alert
        key="auto"
        tone="warning"
        title={D.autoBand(conn.autoPaused.failures)}
        description={D.autoBandHelp(conn.autoPaused.at)}
      >
        {viewer ? null : (
          <AlertActions>
            <Button onPress={doResume} isPending={pending}>
              {D.resume}
            </Button>
          </AlertActions>
        )}
      </Alert>,
    )
  else if (paused && conn.pausedAt)
    notices.push(
      <Alert
        key="paused"
        tone="info"
        title={D.pausedBand(conn.pausedAt)}
        description={D.pausedBandHelp}
      />,
    )
  if (conn.fix)
    notices.push(
      <Alert
        key="fix"
        tone="danger"
        title={O.fixTitle(conn.fix.title)}
        description={conn.fix.help}
      >
        {conn.fix.reconnect && !viewer ? (
          <AlertActions>
            <ButtonLink href={`${base}/reconnect`} variant="outline">
              {O.fixReconnect}
            </ButtonLink>
          </AlertActions>
        ) : null}
      </Alert>,
    )

  const tabHref = (t: Tab) => `${path}?tab=${t}`
  const pick = (k: unknown) => {
    const t = k as Tab
    if (t === shown) return
    setShown(t)
    router.push(tabHref(t), { scroll: false })
  }
  const loadingTab = (
    <SkeletonGroup label={D.tabLoading}>
      <Stack>
        <Skeleton shape="line" width="40%" />
        <Skeleton shape="box" />
        <Skeleton lines={4} />
      </Stack>
    </SkeletonGroup>
  )
  const content = (t: Tab) => {
    if (t !== p.tab) return loadingTab
    if (t === "overview" && p.overview)
      return (
        <OverviewTab
          conn={conn}
          viewer={viewer}
          data={p.overview}
          tabHref={tabHref}
        />
      )
    if (t === "history" && p.history) return <HistoryTab {...p.history} />
    if (t === "settings")
      return (
        <SettingsTab
          conn={conn}
          viewer={viewer}
          onDone={(n) => {
            setNotice(n)
            router.refresh()
          }}
        />
      )
    return loadingTab
  }

  return (
    <DetailPage
      width="full"
      header={{
        title: conn.name,
        meta: conn.meta,
        badge: {
          tone: C.stateTone[conn.state] as StatusTone,
          label: conn.auto ? C.autoPaused : C.states[conn.state],
        },
      }}
      {...(primaryAction ? { primaryAction } : {})}
      secondaryActions={secondaryActions}
      notice={
        notices.length === 0 ? undefined : notices.length === 1 ? (
          notices[0]
        ) : (
          <Stack>{notices}</Stack>
        )
      }
    >
      <Tabs
        label={D.tabs.label}
        variant="underline"
        selectedKey={shown}
        onSelectionChange={pick}
        items={DETAIL_TABS.map((t) => ({
          id: t,
          label: D.tabs[t],
          content: content(t),
        }))}
      />
    </DetailPage>
  )
}

/** 개요 — 와이어프레임 순서: 기간 고르기 → 최근 실행 막대 → 요약 칸 → 해결 안내 자리 */
function OverviewTab({
  conn,
  viewer,
  data,
  tabHref,
}: {
  conn: DetailView
  viewer: boolean
  data: NonNullable<DetailProps["overview"]>
  tabHref: (t: Tab) => string
}) {
  const router = useRouter()
  const path = usePathname()
  const { period, today, days } = data
  const d7 = { from: addDays(today, -6), to: today }
  const d30 = { from: addDays(today, -29), to: today }
  const base = `/connections/${conn.id}`
  const fileEmpty = conn.file && !conn.hasFileRows
  const total = "error" in days ? 0 : days.reduce((n, d) => n + d.jobs, 0)
  const span =
    (Date.parse(period.to) - Date.parse(period.from)) / 86_400_000 + 1

  return (
    <Stack gap="card">
      {period.error ? (
        <Alert
          tone="warning"
          title={O.periodReset}
          description={
            COPY.screens.sales.queryResetWhy[period.error] ?? undefined
          }
        />
      ) : null}
      {fileEmpty ? (
        <EmptyState
          variant="card"
          title={D.fileEmpty.title}
          description={D.fileEmpty.description}
          level={2}
          actions={
            viewer ? undefined : (
              <>
                <ButtonLink href={`${base}/upload`}>{D.upload}</ButtonLink>
                <ButtonLink href={`${base}/manual`} variant="outline">
                  {D.manual}
                </ButtonLink>
              </>
            )
          }
        />
      ) : null}
      <FilterBar label={O.period}>
        <DateRangePicker
          label={O.period}
          value={{ from: period.from, to: period.to }}
          maxValue={today}
          presets={[
            { label: O.d7, value: d7 },
            { label: O.d30, value: d30 },
          ]}
          onChange={(v) => {
            if (v.from && v.to)
              router.push(`${path}?tab=overview&from=${v.from}&to=${v.to}`, {
                scroll: false,
              })
          }}
        />
      </FilterBar>
      {"error" in days ? (
        <ErrorState
          variant="block"
          title={O.chartError}
          description={COPY.screens.settings.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      ) : (
        <Panel>
          <ChartFrame
            title={O.chart}
            headingLevel={2}
            summary={O.chartSummary(total, span)}
          >
            {total === 0 ? (
              <EmptyState variant="line" title={O.chartEmpty} />
            ) : (
              <Bars
                name={O.chartName}
                isInteger
                data={days.map((d) => ({
                  label: d.label,
                  value: d.jobs,
                  tone: d.tone,
                }))}
              />
            )}
          </ChartFrame>
        </Panel>
      )}
      <StatTiles
        label={O.tiles}
        tiles={[
          {
            id: "fails",
            label: O.fails,
            value: conn.file ? null : conn.failures,
            unit: O.failsUnit,
            href: tabHref("history"),
          },
          {
            id: "reflected",
            label: O.reflected,
            value: conn.reflected === C.dash ? "" : conn.reflected,
            href: tabHref("history"),
          },
          {
            id: "next",
            label: O.next,
            value: conn.file
              ? O.nextFile
              : conn.state === "paused"
                ? O.nextPaused
                : conn.next === C.dash
                  ? ""
                  : conn.next,
            href: tabHref("settings"),
          },
          {
            id: "auto",
            label: O.auto,
            value: conn.file ? O.autoFile : O.autoValue(conn.threshold),
            href: tabHref("settings"),
          },
        ]}
      />
      {conn.fix || conn.file ? null : (
        <Alert tone="info" title={O.okTitle} description={O.okHelp} />
      )}
    </Stack>
  )
}

/** 불러오는 중(loading.tsx) — 머리 · 뼈대(SkeletonGroup — 처음 까닭인 kui 제약 8 · 9는 v0.12.0에서 고쳐짐 · 꼴은 판정 J-35) */
export function ConnectionDetailLoading() {
  return (
    <DetailPage width="full" header={{ title: D.title }}>
      <SkeletonGroup label={D.loading}>
        <Stack>
          <Skeleton shape="line" width="40%" />
          <Skeleton shape="box" />
          <Skeleton lines={4} />
        </Stack>
      </SkeletonGroup>
    </DetailPage>
  )
}
