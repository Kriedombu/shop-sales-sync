"use client"
// SC-4 작업 상세 서랍 — 고른 시안 B(app/design/sian/screens/job-drawer.tsx · 판정 W4-1 오른쪽 서랍 + 사건 줄 전체 페이지)
// 상태 · 머리 동작 → 머리 요약(긴 ID는 자르고 복사 — A4) → 오류 · 해결 안내(REQ-36) → 단계별 진행(REQ-38) → 재개 지점 →
// 페이지별 결과 표 → 사건 줄 전체 보기. 같은 실행의 다른 작업은 서랍 위 고르기로 옮겨 본다(SC-3 → SC-4 여는 길 — 협업 요청 J-23)
// 상태: 빈(기다림 — 받은 페이지 없음) · 로딩(누른 뒤 서버 응답 전) · 성공(다시 돌리기 · 확인함 — 서랍 안 알림) · 거절(남의 작업 → 찾을 수 없음)
// · 오류(다시 시도) · 권한 없음(바꾸는 동작 비활성 + 까닭) · 많음(페이지 수십 줄 — 표가 서랍 안에서 스크롤) · 긴 문자열(ID 자르고 복사)
// 창 안은 패널을 겹치지 않는다(평면 배치 — 시안 W8 그대로 · kui v0.12.0부터 창 안 Panel은 평평해지고 렌더 검사가 셈)
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import {
  Alert,
  Button,
  ButtonGroup,
  CopyButton,
  DataTable,
  DetailList,
  Drawer,
  EmptyState,
  ErrorState,
  Select,
  Skeleton,
  SkeletonGroup,
  Stack,
  StatusBadge,
  Stepper,
  TextLink,
  Truncate,
  type Column,
  type DetailItem,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { ack, rerun } from "@/app/(app)/client-actions"
import type { JobView } from "./job-view"

const J = COPY.screens.job

export type DrawerJob = JobView | { notFound: true } | { loadError: true }

type Pg = JobView["pages"][number]
const PG_COLS: Column<Pg>[] = [
  { id: "n", label: J.pages.cols.n, cell: (r) => r.n, isRowHeader: true },
  {
    id: "fetched",
    label: J.pages.cols.fetched,
    cell: (r) => r.fetched,
    isNumeric: true,
  },
  {
    id: "inserted",
    label: J.pages.cols.inserted,
    cell: (r) => r.inserted,
    isNumeric: true,
  },
  {
    id: "deduped",
    label: J.pages.cols.deduped,
    cell: (r) => r.deduped,
    isNumeric: true,
  },
  {
    id: "result",
    label: J.pages.cols.result,
    cell: (r) =>
      r.failed ? <StatusBadge tone="danger">{r.result}</StatusBadge> : r.result,
    isNowrap: true,
  },
  { id: "at", label: J.pages.cols.at, cell: (r) => r.at, isNowrap: true },
]

export function JobDrawer({
  job,
  loading,
  viewer,
  onClose,
  onPick,
  onCancel,
}: {
  job: DrawerJob | null
  /** 다른 작업을 눌러 서버 응답을 기다리는 중 */
  loading: boolean
  viewer: boolean
  onClose: () => void
  onPick: (jobId: string) => void
  onCancel: (job: JobView) => void
}) {
  const title = job && "id" in job && !loading ? job.title : J.title
  return (
    <Drawer
      title={title}
      placement="right"
      size="panel"
      isOpen={job !== null || loading}
      onOpenChange={(o) => (o ? undefined : onClose())}
      closeLabel={J.close}
      // 주소가 열림의 기준 — kui 기본(안의 링크를 누르면 닫힘)이 onClose의 주소 이동으로 링크 이동을 덮지 않게(R-328)
      closeOnLink={false}
    >
      {loading || job === null ? (
        <SkeletonGroup label={J.loading}>
          <Stack>
            <Skeleton shape="line" width="30%" />
            <Skeleton lines={6} />
            <Skeleton shape="box" />
          </Stack>
        </SkeletonGroup>
      ) : "notFound" in job ? (
        <EmptyState
          variant="line"
          title={J.notFound}
          description={J.notFoundHelp}
        />
      ) : "loadError" in job ? (
        <Retry />
      ) : (
        <Body
          key={job.id}
          job={job}
          viewer={viewer}
          onPick={onPick}
          onCancel={onCancel}
        />
      )}
    </Drawer>
  )
}

function Retry() {
  const router = useRouter()
  return (
    <ErrorState
      variant="block"
      title={J.error}
      description={COPY.screens.settings.errorHelp}
      onRetry={() => router.refresh()}
      live
    />
  )
}

function Body({
  job,
  viewer,
  onPick,
  onCancel,
}: {
  job: JobView
  viewer: boolean
  onPick: (jobId: string) => void
  onCancel: (job: JobView) => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState<"rerun" | "ack" | null>(null)
  const [notice, setNotice] = useState<{
    tone: "success" | "danger"
    title: string
    description?: string
  } | null>(null)

  // 받는 중 · 기다리는 작업은 3초마다 다시 읽는다(README N2 — 수집 화면 머리와 같은 간격)
  const live = job.status === "queued" || job.status === "running"
  useEffect(() => {
    if (!live) return
    const t = setInterval(() => router.refresh(), 3000)
    return () => clearInterval(t)
  }, [live, router])

  const send = (what: "rerun" | "ack") => {
    setBusy(what)
    start(async () => {
      const r =
        what === "rerun"
          ? await rerun({ jobId: job.id })
          : await ack({ jobId: job.id })
      setBusy(null)
      if (!r.ok)
        return setNotice({
          tone: "danger",
          title: J.failedAction,
          description: r.message,
        })
      setNotice(
        what === "rerun"
          ? {
              tone: "success",
              title: J.rerunDone,
              description: J.rerunDoneHelp,
            }
          : { tone: "success", title: J.ackDone },
      )
      router.refresh()
    })
  }

  const items: DetailItem[] = job.summary.map((s) =>
    s.copy
      ? {
          label: s.label,
          // 고정 폭(rem)이면 정의 목록 값 칸이 그보다 좁을 때 바깥 상자에 잘린다 → 칸 폭에 맞춤(시안과 같음)
          value: <Truncate maxWidth="100%">{s.value}</Truncate>,
          action: (
            <CopyButton
              value={s.value}
              label={J.copy}
              accessibleLabel={J.copyOf(s.label)}
              size="sm"
            />
          ),
        }
      : { label: s.label, value: s.value },
  )

  return (
    <Stack>
      {job.siblings.length > 1 ? (
        <Select
          label={J.sibling}
          options={job.siblings}
          value={job.id}
          onChange={(v) => (v && v !== job.id ? onPick(v) : undefined)}
        />
      ) : null}
      <StatusBadge tone={J.statusTone[job.status]}>
        {J.status[job.status]}
      </StatusBadge>
      <ButtonGroup>
        {job.canRerun ? (
          <Button
            variant="outline"
            isDisabled={viewer}
            isPending={pending && busy === "rerun"}
            pendingLabel={J.rerunPending}
            onPress={() => send("rerun")}
          >
            {J.rerun}
          </Button>
        ) : null}
        {job.canAck ? (
          <Button
            variant="outline"
            isDisabled={viewer}
            isPending={pending && busy === "ack"}
            onPress={() => send("ack")}
          >
            {J.ack}
          </Button>
        ) : null}
        {job.canCancel ? (
          <Button
            variant="outline"
            tone="danger"
            isDisabled={viewer}
            onPress={() => onCancel(job)}
          >
            {J.cancel}
          </Button>
        ) : null}
        <CopyButton
          value={job.id}
          label={J.copyId}
          accessibleLabel={J.copyId}
        />
      </ButtonGroup>
      {viewer && (job.canRerun || job.canAck || job.canCancel) ? (
        <Alert
          tone="info"
          title={COPY.screens.settings.viewerTitle}
          description={COPY.screens.settings.viewerDescription(J.viewerWhat)}
        />
      ) : null}
      {notice ? (
        <Alert
          live="status"
          tone={notice.tone}
          title={notice.title}
          description={notice.description}
        />
      ) : null}
      <DetailList items={items} />
      {job.error ? (
        <Alert
          tone="danger"
          title={job.error.title}
          description={
            job.error.link ? (
              <>
                {job.error.help}{" "}
                <Link href="/connections">{job.error.link}</Link>
              </>
            ) : (
              job.error.help
            )
          }
        />
      ) : null}
      <Stepper label={J.steps.label} steps={job.steps} />
      <DetailList items={[{ label: J.resume, value: job.resume }]} />
      {job.pages.length === 0 ? (
        <EmptyState variant="line" title={J.pages.empty} />
      ) : (
        <DataTable
          label={J.pages.label}
          columns={PG_COLS}
          rows={job.pages}
          narrow="scroll"
          minWidth={360}
        />
      )}
      <TextLink href={`/collect/jobs/${job.id}`}>{J.events}</TextLink>
    </Stack>
  )
}
