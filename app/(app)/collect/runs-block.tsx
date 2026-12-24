"use client"
// SC-3 실행 목록 — 시안 B의 「실행」 칸(평면 칸 · 표 flush) + 거르기 한 줄(ID · 계기 · 상태 — 주소에 남음) · 쪽 넘김(A3 · 20줄)
// 열: 시작 · 계기(사람 행동 줄은 누가 — 무엇 · 곳) · 작업 · 가져옴 · 새로 · 중복 · 재시도 · 소요(REQ-45) · 상태(REQ-44) · 더보기
// 더보기(⋯): ID 복사 · 링크 복사(REQ-41) · 실행 취소(돌고 있는 실행 · 관리자 — SC-3.3 · 오른쪽 끝)
import { usePathname, useRouter } from "next/navigation"
import {
  Alert,
  ButtonLink,
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterPick,
  Pagination,
  RowMenu,
  SearchField,
  SectionHead,
  Skeleton,
  SkeletonGroup,
  Stack,
  StatusBadge,
  TextLink,
  dateRangeText,
  type Column,
  type StatusTone,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { faultSourceOf } from "@/lib/faults/catalog.mjs"
import {
  RUN_STATES,
  RUN_TRIGGERS,
  runSearch,
  type RunFilter,
  type RunState,
} from "@/lib/data/runs"
import type { RunsView, RunView } from "./collect-view"

const C = COPY.screens.collect
const T = C.table

const TONE: Record<RunState | "action", StatusTone> = {
  running: "info",
  wait: "warning",
  later: "warning",
  none: "neutral",
  ok: "success",
  partial: "warning",
  fail: "danger",
  cancelled: "neutral",
  action: "neutral",
}

const badge = (s: RunState | "action") => (
  <StatusBadge tone={TONE[s]}>{T.states[s]}</StatusBadge>
)
/** 상태 열의 fit — 가장 긴 배지에 맞춘다 */
const STATE_FIT = ([...RUN_STATES, "action"] as const).map((s) => (
  <StatusBadge key={s} tone={TONE[s]}>
    {T.states[s]}
  </StatusBadge>
))

const num = (
  r: RunView,
  k: "jobs" | "fetched" | "inserted" | "deduped" | "stale" | "retries",
) => (r.type === "run" ? r[k].toLocaleString("ko-KR") : T.dash)

export function RunsBlock({
  runs,
  filter,
  viewer,
  onCancel,
  onCopied,
  onOpenJob,
  jobHref,
}: {
  runs: RunsView | { error: true }
  filter: RunFilter
  viewer: boolean
  onCancel: (run: RunView) => void
  onCopied: (ok: boolean) => void
  /** 작업 상세 서랍(SC-4)으로 — 그 실행의 대표 작업(가장 나쁜 상태) */
  onOpenJob: (jobId: string) => void
  /** 서랍 주소(?job=) — 시작 칸 링크(새 탭 · 링크 복사가 되게) */
  jobHref: (jobId: string) => string
}) {
  const router = useRouter()
  const path = usePathname()
  const go = (f: Partial<RunFilter>) =>
    router.push(`${path}${runSearch({ ...filter, page: 1, ...f })}`, {
      scroll: false,
    })

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      onCopied(true)
    } catch {
      onCopied(false)
    }
  }

  const cols: Column<RunView>[] = [
    {
      id: "started",
      label: T.cols.started,
      // 시작 칸을 누르면 대표 작업 서랍 — 입금 대조 · 연결 · 에이전트 기록 표와 같은 칸 링크(블랙박스 2회차 · R-345)
      cell: (r) =>
        r.type === "run" && r.jobId ? (
          <TextLink
            href={jobHref(r.jobId)}
            variant="cell"
            scroll={false}
            onClick={(e) => {
              // 같은 탭 이동만 가로채 서랍을 바로 연다(새 탭 · 보조 키 · 가운데 단추는 링크 그대로)
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
              e.preventDefault()
              if (r.jobId) onOpenJob(r.jobId)
            }}
          >
            {r.at}
          </TextLink>
        ) : (
          r.at
        ),
      isRowHeader: true,
      isNowrap: true,
    },
    { id: "trigger", label: T.cols.trigger, cell: (r) => r.trigger },
    {
      id: "jobs",
      label: T.cols.jobs,
      cell: (r) => num(r, "jobs"),
      isNumeric: true,
    },
    {
      id: "fetched",
      label: T.cols.fetched,
      cell: (r) => num(r, "fetched"),
      isNumeric: true,
    },
    {
      id: "inserted",
      label: T.cols.inserted,
      cell: (r) => num(r, "inserted"),
      isNumeric: true,
    },
    {
      id: "deduped",
      label: T.cols.deduped,
      cell: (r) => num(r, "deduped"),
      isNumeric: true,
    },
    {
      id: "stale",
      label: T.cols.stale,
      cell: (r) => num(r, "stale"),
      isNumeric: true,
    },
    {
      id: "retries",
      label: T.cols.retries,
      // 다시 돌려 끝난 실행도 앞선 끝내 실패를 보임(R-350)
      cell: (r) =>
        r.type === "run" && r.pastFinal > 0 ? (
          <Stack gap="none">
            {num(r, "retries")}
            <small>{T.pastFinal(r.pastFinal)}</small>
          </Stack>
        ) : (
          num(r, "retries")
        ),
      isNumeric: true,
    },
    {
      id: "took",
      label: T.cols.took,
      cell: (r) => (r.type === "run" ? r.took : T.dash),
      isNowrap: true,
    },
    {
      id: "state",
      label: T.cols.state,
      cell: (r) => badge(r.type === "run" ? r.state : "action"),
      fit: STATE_FIT,
    },
    {
      id: "menu",
      label: T.cols.menu,
      pin: "end",
      cell: (r) =>
        r.type === "run" ? (
          <RowMenu
            label={T.menu.label(r.at)}
            items={[
              ...(r.jobId ? [{ id: "job", label: COPY.screens.job.open }] : []),
              { id: "copy-id", label: T.menu.copyId },
              { id: "copy-link", label: T.menu.copyLink },
              ...(r.open > 0
                ? [
                    {
                      id: "cancel",
                      label: T.menu.cancel,
                      isDanger: true,
                      isDisabled: viewer,
                    },
                  ]
                : []),
            ]}
            onAction={(id) => {
              if (id === "job" && r.jobId) onOpenJob(r.jobId)
              else if (id === "copy-id") void copy(r.id)
              else if (id === "copy-link")
                void copy(
                  `${window.location.origin}/collect${runSearch({ q: r.id })}`,
                )
              else if (id === "cancel" && !viewer) onCancel(r)
            }}
          />
        ) : null,
    },
  ]

  // 운영 지표(SC-12)의 실패 링크가 건 거르기(곳 · 끝내 실패 · 기간) — 거르기 줄에 고르는 칸이 없어 띠로 보이고 풀게 한다
  const linked = [
    filter.source ? (faultSourceOf(filter.source)?.name ?? filter.source) : "",
    filter.failed ? T.linked.failed : "",
    filter.from && filter.to
      ? dateRangeText(filter.from, filter.to, { style: "short" })
      : "",
  ].filter(Boolean)
  const unlink = `${path}${runSearch({
    ...filter,
    page: 1,
    source: "",
    failed: false,
    from: "",
    to: "",
  })}`
  const filtered =
    filter.trigger !== "all" ||
    filter.status !== "all" ||
    filter.q !== "" ||
    linked.length > 0

  return (
    <Stack gap="item">
      <SectionHead
        title={C.runs}
        description={
          "error" in runs || runs.total <= 20 ? undefined : T.many(runs.total)
        }
      />
      <FilterBar label={T.filters}>
        <SearchField
          label={T.search}
          placeholder={T.searchPlaceholder}
          value={filter.q}
          onSearch={(q) => go({ q: q.trim() })}
        />
        <FilterPick
          label={T.triggerFilter.label}
          clearable={false}
          value={filter.trigger}
          onChange={(v) =>
            go({ trigger: (v ?? "all") as RunFilter["trigger"] })
          }
          options={[
            { value: "all", label: T.triggerFilter.all },
            ...RUN_TRIGGERS.map((t) => ({
              value: t,
              label: T.triggerFilter[t],
            })),
          ]}
        />
        <FilterPick
          label={T.stateFilter.label}
          clearable={false}
          value={filter.status}
          onChange={(v) => go({ status: (v ?? "all") as RunFilter["status"] })}
          options={[
            { value: "all", label: T.stateFilter.all },
            ...RUN_STATES.map((s) => ({ value: s, label: T.states[s] })),
          ]}
        />
      </FilterBar>
      {linked.length > 0 ? (
        <Alert
          tone="info"
          title={T.linked.band(linked)}
          description={<TextLink href={unlink}>{T.clear}</TextLink>}
        />
      ) : null}
      {"error" in runs ? (
        <ErrorState
          variant="block"
          title={T.error}
          description={COPY.screens.settings.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      ) : runs.total === 0 ? (
        <EmptyState
          title={T.none}
          description={filtered ? T.noneHelp : undefined}
          level={3}
          {...(filtered
            ? {
                actions: (
                  <ButtonLink href={path} variant="secondary">
                    {T.clear}
                  </ButtonLink>
                ),
              }
            : {})}
        />
      ) : (
        <>
          <DataTable
            label={T.label}
            variant="flush"
            columns={cols}
            rows={runs.rows /* 실행 ID(uuid)와 행동 ID(수)는 겹치지 않는다 */}
            minWidth={880}
          />
          <Pagination
            page={runs.page}
            size={20}
            total={runs.total}
            hrefFor={(n) => `${path}${runSearch({ ...filter, page: n })}`}
            label={T.pages}
          />
        </>
      )}
    </Stack>
  )
}

/** 로딩(loading.tsx) — 오늘 실행 · 실행 목록의 뼈대(SkeletonGroup: 읽는 글 하나 · 조각은 장식 — ChecksLoading과 같은 꼴 · 판정 J-35) */
export function RunsLoading() {
  return (
    <>
      <Stack gap="item">
        <SectionHead title={C.today.title} />
        <SkeletonGroup label={C.today.loading}>
          <Skeleton shape="box" />
        </SkeletonGroup>
      </Stack>
      <Stack gap="item">
        <SectionHead title={C.runs} />
        <SkeletonGroup label={T.loading}>
          <Skeleton lines={5} />
        </SkeletonGroup>
      </Stack>
    </>
  )
}
