"use client"
// SC-4.1 사건 줄 전체 페이지 — DetailPage(머리: 곳 · 브랜드 · 사건 수 / 오른쪽 다시 돌리기 · 실행 취소 · 내려받기 · ID 복사)
// → 거르기 한 줄(요청 ID · 종류 · 오류 유형) → 사건 표(추적 칸 아홉 · 오래된 것이 위) → 쪽 넘김(50줄)
// 빵 부스러기(수집 로그 › 작업 상세 › 사건 줄)는 셸이 그린다 — 머리에 back을 두지 않는다(kui 규칙 4.7)
// 상태: 빈(아직 사건 없음) · 로딩(loading.tsx) · 거절(남의 작업 → 찾을 수 없음) · 오류(표만 다시 시도) · 권한 없음(바꾸는 동작 비활성)
// · 많음(쪽 넘김) · 긴 문자열(ID 칸 말줄임 + 툴팁)
import { usePathname, useRouter } from "next/navigation"
import { useState } from "react"
import {
  Alert,
  CellText,
  DataTable,
  DetailPage,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterPick,
  Pagination,
  SearchField,
  Stack,
  StatusBadge,
  type Column,
  type SecondaryAction,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import {
  EVENT_GROUPS,
  eventSearch,
  type EventFilter,
  type EventRow,
  type EventsPage,
} from "@/lib/data/job"
import { downloadChecked } from "../../../export-actions"
import { noteText } from "../../job-view"
import { rerun } from "@/app/(app)/client-actions"
import {
  CancelDialog,
  type CancelTarget,
  type Done,
} from "../../collect-dialogs"
import type { DrawerJob } from "../../job-drawer"

const E = COPY.screens.events
const J = COPY.screens.job
const noop = () => {}

const COLS: Column<EventRow>[] = [
  {
    id: "at",
    label: E.cols.at,
    cell: (r) => r.at,
    isRowHeader: true,
    isNowrap: true,
  },
  {
    id: "type",
    label: E.cols.type,
    cell: (r) => {
      const notes = Array.isArray(r.detail.notes)
        ? (r.detail.notes as string[])
        : []
      return (
        <>
          <StatusBadge tone={E.typeTone[r.type] ?? "info"}>
            {E.nameOf(r.type, r.detail)}
          </StatusBadge>
          {r.type === "page_done" && notes.length > 0
            ? ` ${noteText(notes)}`
            : null}
        </>
      )
    },
  },
  {
    id: "request",
    label: E.cols.request,
    cell: (r) => <CellText maxWidth="9rem">{r.requestId}</CellText>,
  },
  {
    id: "tenant",
    label: E.cols.tenant,
    cell: (r) => COPY.frame.tenant(r.tenant),
    isNowrap: true,
  },
  {
    id: "job",
    label: E.cols.job,
    cell: (r) => <CellText maxWidth="7rem">{r.jobId}</CellText>,
  },
  { id: "lease", label: E.cols.lease, cell: (r) => r.leaseNo, isNumeric: true },
  {
    id: "error",
    label: E.cols.error,
    cell: (r) => r.errorType ?? J.summary.none,
    isNowrap: true,
  },
  {
    id: "attempts",
    label: E.cols.attempts,
    cell: (r) => r.attempts,
    isNumeric: true,
  },
  {
    id: "recovered",
    label: E.cols.recovered,
    cell: (r) => r.recoveredAt ?? J.summary.none,
    isNowrap: true,
  },
]

export function EventsView({
  viewer,
  job,
  events,
  filter,
}: {
  viewer: boolean
  /** null = 없거나 남의 작업 */
  job: DrawerJob | null
  events: EventsPage | { error: true } | null
  filter: EventFilter
}) {
  const router = useRouter()
  const path = usePathname()
  const [cancel, setCancel] = useState<CancelTarget | null>(null)
  const [notice, setNotice] = useState<{
    tone: "success" | "danger"
    title: string
    description?: string
  } | null>(null)
  const [pending, setPending] = useState(false)

  if (job === null || "notFound" in job)
    return (
      <DetailPage width="full" header={{ title: E.title }}>
        <EmptyState
          variant="card"
          title={J.notFound}
          description={J.notFoundHelp}
          level={2}
        />
      </DetailPage>
    )
  if ("loadError" in job)
    return (
      <DetailPage width="full" header={{ title: E.title }}>
        <ErrorState
          variant="block"
          title={J.error}
          description={COPY.screens.settings.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      </DetailPage>
    )

  const go = (f: Partial<EventFilter>) =>
    router.push(`${path}${eventSearch({ ...filter, page: 1, ...f })}`, {
      scroll: false,
    })
  const exportHref = (format: "csv" | "xlsx") => {
    const q = new URLSearchParams(eventSearch({ ...filter, page: 1 }).slice(1))
    q.set("job", job.id)
    q.set("format", format)
    return `/api/export/events?${q.toString()}`
  }
  const doRerun = async () => {
    setPending(true)
    const r = await rerun({ jobId: job.id }).finally(() => setPending(false))
    setNotice(
      r.ok
        ? { tone: "success", title: J.rerunDone, description: J.rerunDoneHelp }
        : { tone: "danger", title: J.failedAction, description: r.message },
    )
    router.refresh()
  }
  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(job.id)
      setNotice({ tone: "success", title: COPY.screens.collect.table.copied })
    } catch {
      setNotice({
        tone: "danger",
        title: COPY.screens.collect.table.copyFailed,
      })
    }
  }

  const actions: SecondaryAction[] = [
    ...(job.canRerun
      ? [
          {
            label: J.rerun,
            onPress: viewer ? noop : () => void doRerun(),
            isDisabled: viewer,
            isPending: pending,
          },
        ]
      : []),
    ...(job.canCancel
      ? [
          {
            label: J.cancel,
            tone: "danger" as const,
            onPress: viewer
              ? noop
              : () =>
                  job.triggerId &&
                  setCancel({
                    triggerId: job.triggerId,
                    run: job.where,
                    open: job.runOpen,
                  }),
            isDisabled: viewer,
          },
        ]
      : []),
    {
      label: E.download,
      menu: [
        {
          id: "format",
          items: [
            { id: "csv", label: E.csv },
            { id: "xlsx", label: E.xlsx },
          ],
        },
      ],
      onAction: (id) =>
        void downloadChecked(exportHref(id === "xlsx" ? "xlsx" : "csv")).then(
          (ok) =>
            ok
              ? undefined
              : setNotice({
                  tone: "danger",
                  title: COPY.screens.collect.download.failed,
                  description: COPY.screens.collect.download.failedHelp,
                }),
        ),
    },
    { label: J.copyId, onPress: () => void copyId() },
  ]

  const total = events && !("error" in events) ? events.total : 0
  const done = (d: Done) => {
    setCancel(null)
    setNotice({ tone: "success", ...d })
    router.refresh()
  }

  return (
    <DetailPage
      width="full"
      header={{ title: E.title, meta: E.meta(job.where, total) }}
      secondaryActions={actions}
      notice={
        notice || (viewer && (job.canRerun || job.canCancel)) ? (
          <Stack>
            {notice ? (
              <Alert
                live="status"
                tone={notice.tone}
                title={notice.title}
                description={notice.description}
              />
            ) : null}
            {viewer && (job.canRerun || job.canCancel) ? (
              <Alert
                tone="info"
                title={COPY.screens.settings.viewerTitle}
                description={COPY.screens.settings.viewerDescription(
                  J.viewerWhat,
                )}
              />
            ) : null}
          </Stack>
        ) : undefined
      }
    >
      <Stack gap="card">
        <FilterBar label={E.filters}>
          <SearchField
            label={E.search}
            placeholder={E.searchPlaceholder}
            value={filter.q}
            onSearch={(q) => go({ q: q.trim() })}
          />
          <FilterPick
            label={E.group.label}
            clearable={false}
            value={filter.group}
            onChange={(v) =>
              go({ group: (v ?? "all") as EventFilter["group"] })
            }
            options={[
              { value: "all", label: E.group.all },
              ...EVENT_GROUPS.map((g) => ({ value: g, label: E.group[g] })),
            ]}
          />
          <FilterPick
            label={E.error.label}
            clearable={false}
            value={filter.error || "all"}
            onChange={(v) => go({ error: !v || v === "all" ? "" : v })}
            options={[
              { value: "all", label: E.error.all },
              ...(events && !("error" in events) ? events.errors : []).map(
                (e) => ({ value: e, label: e }),
              ),
            ]}
          />
        </FilterBar>
        {events === null || "error" in events ? (
          <ErrorState
            variant="block"
            title={E.loadError}
            description={COPY.screens.settings.errorHelp}
            onRetry={() => router.refresh()}
            live
          />
        ) : events.total === 0 ? (
          <EmptyState
            variant="line"
            title={
              filter.group === "all" && !filter.error && !filter.q
                ? E.empty
                : E.none
            }
          />
        ) : (
          <>
            <DataTable
              label={E.label}
              variant="flush"
              columns={COLS}
              rows={events.rows}
              minWidth={980}
            />
            <Pagination
              page={events.page}
              size={50}
              total={events.total}
              hrefFor={(n) => `${path}${eventSearch({ ...filter, page: n })}`}
              label={E.pages}
            />
          </>
        )}
      </Stack>
      <CancelDialog
        target={cancel}
        onClose={() => setCancel(null)}
        onDone={done}
      />
    </DetailPage>
  )
}
