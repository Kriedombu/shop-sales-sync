"use client"
// SC-3 수집 로그 — 고른 시안 B(app/design/sian/screens/collect.tsx) · 창은 W8 시안(screens/w8-overlays.tsx)
// 머리: 제목 + 다음 예약(판정 W3-1 설명 줄) · 주요 동작 「지금 수집」 · 보조 동작 기간 다시 수집 · 처음부터 다시 받기 · 내려받기
// 경고 띠: 누른 결과 · 진행(3초마다 다시 읽음 — README N2) · 끝내 실패(확인 안 한 것만 — 결정 8-1 ①) · 멈춘 연결
// 조회자: 바꾸는 동작은 보조 줄의 비활성 + 「관리자만 할 수 있습니다」(primaryAction은 비활성이 없다 — kui 규칙 29) · 내려받기는 그대로
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useState, useTransition, type ReactNode } from "react"
import {
  Alert,
  Bars,
  Button,
  ChartFrame,
  EmptyState,
  ErrorState,
  ListPage,
  Panel,
  SectionHead,
  Stack,
  type SecondaryAction,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import type { ChecksPage } from "@/lib/data/checks"
import type {
  CollectAlerts,
  HourBar,
  RunFilter,
  RunState,
} from "@/lib/data/runs"
import { runSearch } from "@/lib/data/runs"
import { collectNow } from "@/app/(app)/client-actions"
import { overlayInUrl } from "@/lib/client/url-overlay"
import { ChecksBlock } from "./checks-block"
import {
  CancelDialog,
  DownloadDialog,
  RecollectDialog,
  ResyncDialog,
  type CancelTarget,
  type Done,
} from "./collect-dialogs"
import { JobDrawer, type DrawerJob } from "./job-drawer"
import { RunsBlock } from "./runs-block"

const C = COPY.screens.collect
const noop = () => {}

export type RunView =
  | {
      type: "run"
      id: string
      at: string
      trigger: string
      jobs: number
      fetched: number
      inserted: number
      deduped: number
      stale: number
      retries: number
      /** 다시 돌리기 전에 끝내 실패한 횟수(R-350) */
      pastFinal: number
      took: string
      state: RunState
      open: number
      jobId: string | null
    }
  | { type: "action"; id: string; at: string; trigger: string }

export type RunsView = {
  rows: RunView[]
  total: number
  page: number
  filter: RunFilter
}

export type CollectViewProps = {
  viewer: boolean
  /** 한국 날짜(YYYY-MM-DD) — 창의 날짜 한도 */
  today: string
  /** 다음 예약 시각 글 */
  next: string
  last: {
    trigger: string
    at: string
    jobs: number
    done: number
    /** 지금 받는 중인 작업(0이면 실행이 끝남 — 재시도 대기 · 다음 실행을 기다리는 작업은 따로) */
    inFlight: number
    retry: number
    failed: number
  } | null
  active: number
  alerts: CollectAlerts
  filter: RunFilter
  runs: RunsView | { error: true }
  hours: HourBar[] | { error: true }
  checks: ChecksPage | { error: true }
  /** 주소의 ?job= — 작업 상세 서랍(SC-4) */
  job: DrawerJob | null
}

type Notice = {
  tone: "info" | "success" | "warning" | "danger"
  title: string
  description?: string
  /** 누를 때 화면이 알던 마지막 실행 시각(새 실행이 화면에 잡혔는지 견줌) */
  atPress?: string | null
}

type Open =
  "recollect" | "resync" | "download" | { cancel: CancelTarget } | null

export function CollectView(p: CollectViewProps) {
  const { last, active, alerts, viewer } = p
  const router = useRouter()
  const [pending, start] = useTransition()
  const [notice, setNotice] = useState<Notice | null>(null)
  const [open, setOpen] = useState<Open>(null)
  const running = (last?.inFlight ?? 0) > 0
  const path = usePathname()
  const [opening, startOpen] = useTransition()
  const [picked, setPicked] = useState<string | null>(null)

  /** 서랍 열기 · 옮기기 · 닫기 — 주소의 ?job=에 남긴다(링크 복사 · 뒤로 가기) */
  const jobHref = (id: string | null) => {
    const q = new URLSearchParams(runSearch(p.filter).slice(1))
    if (id) q.set("job", id)
    const s = q.toString()
    return `${path}${s ? `?${s}` : ""}`
  }
  const openJob = (id: string) => {
    setPicked(id)
    startOpen(() => router.push(jobHref(id), { scroll: false }))
  }
  const closeJob = () => {
    setPicked(null)
    // 여는 이동이 아직 끝나지 않았으면(주소가 아직 바뀌기 전) 닫기 이동으로 덮어씀 — 안 그러면 늦게 끝난 열기가 서랍을 다시 띄움(R-320)
    if (opening || overlayInUrl(path, "job"))
      startOpen(() => router.push(jobHref(null), { scroll: false }))
  }
  const drawerJob = picked === null && opening ? null : p.job
  const drawerLoading =
    opening &&
    picked !== null &&
    !(p.job && "id" in p.job && p.job.id === picked)

  // 수집 중이면 3초마다 서버에서 다시 읽는다
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => router.refresh(), 3000)
    return () => clearInterval(t)
  }, [running, router])

  const press = () =>
    start(async () => {
      const r = await collectNow()
      if (!r.ok) {
        setNotice({ tone: "danger", title: r.message })
        return
      }
      const skipped = r.data.skipped.length
      setNotice({
        tone: "info",
        title: r.data.alreadyRunning ? C.alreadyRunning : C.started,
        description: skipped > 0 ? C.skipped(skipped) : undefined,
        atPress: last?.at ?? null,
      })
      router.refresh()
    })

  /** 창이 닫히며 남기는 결과 — 진행 띠를 가리지 않게 누른 결과 자리에 */
  const done = (d: Done) => {
    setOpen(null)
    setNotice({ tone: "success", ...d, atPress: undefined })
    router.refresh()
  }

  const status: Notice | null = last
    ? running
      ? { tone: "info", title: C.running(last.done, last.jobs) }
      : {
          tone: last.failed + last.retry > 0 ? "warning" : "success",
          title: C.finished(last.done, last.jobs, last.failed, last.retry),
        }
    : null

  // 누른 결과 안내는 실행이 도는 동안 · 새 실행이 아직 화면에 잡히지 않은 동안만. 상태(진행 · 끝 요약)를 가리지 않는다
  // 창이 남긴 성공(atPress 없음)은 다음 동작까지 그대로
  const danger = notice?.tone === "danger" ? notice : null
  const dialogDone =
    notice?.tone === "success" && notice.atPress === undefined ? notice : null
  const pressInfo =
    notice &&
    !danger &&
    !dialogDone &&
    (running || (last?.at ?? null) === notice.atPress)
      ? notice
      : null
  const notYetSeen = pressInfo !== null && !running
  const main =
    danger ?? dialogDone ?? (notYetSeen ? pressInfo : status) ?? pressInfo
  const description =
    [
      main === status && last ? C.lastRun(last.at, last.trigger) : null,
      main === pressInfo ? (pressInfo?.description ?? null) : null,
      main !== pressInfo && pressInfo ? pressInfo.title : null,
      main === dialogDone ? (dialogDone?.description ?? null) : null,
      main === danger ? (danger?.description ?? null) : null,
      !running && active > 0 ? C.waiting(active) : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined

  const failedBand =
    alerts.failed.count > 0 ? (
      <Alert
        tone="danger"
        title={C.failed.title(
          alerts.failed.count,
          alerts.failed.where ?? C.table.dash,
        )}
        description={
          <>
            {alerts.failed.error === "auth_invalid"
              ? C.failed.auth
              : C.failed.other}
            {alerts.failed.jobId ? (
              <>
                {" "}
                <Link href={jobHref(alerts.failed.jobId)} scroll={false}>
                  {COPY.screens.job.openFailed}
                </Link>
              </>
            ) : null}
          </>
        }
      />
    ) : null
  const pausedBand =
    alerts.paused > 0 ? (
      <Alert
        tone="warning"
        title={C.paused.title(alerts.paused)}
        description={
          <>
            {C.paused.description}{" "}
            <Link href="/connections">{C.paused.link}</Link>
          </>
        }
      />
    ) : null
  const bands: ReactNode[] = [
    main ? (
      <Alert
        key="main"
        live="status"
        tone={main.tone}
        title={main.title}
        description={description}
      />
    ) : null,
    viewer ? (
      <Alert
        key="viewer"
        tone="info"
        title={COPY.screens.settings.viewerTitle}
        description={COPY.screens.settings.viewerDescription(C.viewerWhat)}
      />
    ) : null,
    failedBand,
    pausedBand,
  ].filter(Boolean)

  const hasSources = alerts.sources.length > 0
  const never = last === null && !("error" in p.runs) && p.runs.total === 0

  // 조회자 — 바꾸는 동작은 보조 줄의 비활성(누르면 아무것도 하지 않음) · 내려받기는 그대로
  const secondaryActions: SecondaryAction[] = viewer
    ? [
        { label: C.collectNow, onPress: noop, isDisabled: true },
        { label: C.actions.recollect, onPress: noop, isDisabled: true },
        { label: C.actions.resync, onPress: noop, isDisabled: true },
        { label: C.actions.download, onPress: () => setOpen("download") },
      ]
    : [
        {
          label: C.actions.recollect,
          onPress: () => setOpen("recollect"),
          isDisabled: !hasSources,
        },
        {
          label: C.actions.resync,
          onPress: () => setOpen("resync"),
          isDisabled: !hasSources,
        },
        { label: C.actions.download, onPress: () => setOpen("download") },
      ]

  return (
    <ListPage
      width="full"
      header={{
        title: C.title,
        description: never ? C.nextNone(p.next) : C.next(p.next),
      }}
      {...(viewer || never
        ? {}
        : {
            primaryAction: {
              label: C.collectNow,
              onPress: press,
              isPending: pending,
            },
          })}
      secondaryActions={secondaryActions}
      notice={
        bands.length === 0 ? undefined : bands.length === 1 ? (
          bands[0]
        ) : (
          <Stack>{bands}</Stack>
        )
      }
    >
      {never ? (
        <EmptyState
          variant="card"
          title={C.empty.title}
          description={C.empty.description(alerts.sources.length)}
          level={2}
          actions={
            viewer ? undefined : (
              <Button onPress={press} isPending={pending}>
                {C.collectNow}
              </Button>
            )
          }
        />
      ) : (
        <>
          <TodayBlock hours={p.hours} />
          <RunsBlock
            runs={p.runs}
            filter={p.filter}
            viewer={viewer}
            onCancel={(run) =>
              run.type === "run" &&
              setOpen({
                cancel: {
                  triggerId: run.id,
                  run: `${run.at} · ${run.trigger} · ${C.table.cols.jobs} ${run.jobs}`,
                  open: run.open,
                },
              })
            }
            onOpenJob={openJob}
            jobHref={(id) => jobHref(id)}
            onCopied={(ok) =>
              setNotice(
                ok
                  ? // 성공 + atPress 없음 = 창이 남긴 결과처럼 다음 동작까지 보임(8-J 잼: info였을 때는 실행이
                    // 돌 때만 고르는 「누른 결과」 자리로 가 끝난 실행 화면에서는 보이지 않았다)
                    {
                      tone: "success",
                      title: C.table.copied,
                      atPress: undefined,
                    }
                  : {
                      tone: "danger",
                      title: C.table.copyFailed,
                    },
              )
            }
          />
          <ChecksBlock
            checks={p.checks}
            viewer={viewer}
            unchecked={alerts.unchecked}
            hrefFor={(n) => (n > 1 ? `/collect?checks=${n}` : "/collect")}
          />
        </>
      )}
      <RecollectDialog
        isOpen={open === "recollect"}
        onClose={() => setOpen(null)}
        onDone={done}
        today={p.today}
        sources={alerts.sources}
        paused={alerts.paused}
      />
      <ResyncDialog
        isOpen={open === "resync"}
        onClose={() => setOpen(null)}
        onDone={done}
        sources={alerts.sources}
      />
      <DownloadDialog
        key={
          `${p.filter.from}-${p.filter.to}` /* 걸린 기간이 바뀌면 기본 기간도 새로 */
        }
        isOpen={open === "download"}
        onClose={() => setOpen(null)}
        onDone={done}
        today={p.today}
        filter={p.filter}
      />
      <CancelDialog
        target={open && typeof open === "object" ? open.cancel : null}
        onClose={() => setOpen(null)}
        onDone={done}
      />
      <JobDrawer
        job={drawerJob}
        loading={drawerLoading}
        viewer={viewer}
        onClose={closeJob}
        onPick={openJob}
        onCancel={(j) =>
          j.triggerId &&
          setOpen({
            cancel: { triggerId: j.triggerId, run: j.where, open: j.runOpen },
          })
        }
      />
    </ListPage>
  )
}

/** 오늘 실행 — 시간대별 작업 수 막대(색 = 그 시간 가장 나쁜 결과 · 간트 부품이 없어 가깝게 — P6-1).
 *  그래프 칸은 흰 바탕 카드(D-017) 안 ChartFrame(svg 이름 · 설명 — SC-2 ChartCard와 같은 꼴) */
function TodayBlock({ hours }: { hours: HourBar[] | { error: true } }) {
  const router = useRouter()
  if ("error" in hours)
    return (
      <Stack gap="item">
        <SectionHead title={C.today.title} />
        <ErrorState
          variant="block"
          title={C.today.error}
          description={COPY.screens.settings.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      </Stack>
    )
  const total = hours.reduce((n, h) => n + h.jobs, 0)
  return (
    <Panel>
      <ChartFrame
        title={C.today.title}
        headingLevel={2}
        summary={C.today.summary(total)}
      >
        <Bars
          name={C.today.name}
          isInteger
          data={hours.map((h) => ({
            label: C.today.hour(h.hour),
            value: h.jobs,
            ...(h.tone ? { tone: h.tone } : {}),
          }))}
        />
      </ChartFrame>
    </Panel>
  )
}
