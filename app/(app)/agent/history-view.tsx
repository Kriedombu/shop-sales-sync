"use client"
// SC-10 에이전트 기록 — 고른 시안 W12(app/design/sian/screens/w12-agent.tsx AgentListSian · 와이어프레임 agent)
// 머리 → 알림(결과 모름 경고 띠 + 그 실행 링크 · 조회자 안내) → 거르기(상태 · 물은 사람 · 기간) → 실행 목록(30줄씩) → 쪽 넘김
// 줄을 누르면 목록 위 오른쪽 서랍(SC-10.1 · 주소 ?run= — 링크 복사 · 뒤로 가기)
import { usePathname, useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import {
  Alert,
  ButtonLink,
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterPick,
  ListPage,
  Pagination,
  Stack,
  StatusBadge,
  TextLink,
  Truncate,
  type Column,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { overlayInUrl } from "@/lib/client/url-overlay"
import { HISTORY_PAGE } from "@/lib/agent/config.mjs"
import type { History, HistoryQuery, HistoryRow } from "@/lib/agent/history"
import { at, man } from "./format"
import { RunDrawer, type DrawerRun } from "./run-drawer"

const A = COPY.screens.agent
const H = A.history

type Tone = "info" | "success" | "neutral" | "warning" | "danger"

/** 결정 알약 — 제안이 있으면 첫 제안의 결정, 없으면 실행 상태(답함 · 실패 · 묻는 중) */
function decisionOf(r: HistoryRow): { label: string; tone: Tone } {
  const p = r.first
  if (!p)
    return {
      label: H.state[r.status],
      tone:
        r.status === "done"
          ? "success"
          : r.status === "failed"
            ? "danger"
            : "info",
    }
  const tone: Record<string, Tone> = {
    pending: "info",
    approved: "success",
    executed: "success",
    failed: "success",
    rejected: "neutral",
    expired: "neutral",
  }
  return { label: H.decision[p.status], tone: tone[p.status] }
}

/** 실행 결과 알약 — 승인한 제안만 */
function outcomeOf(r: HistoryRow): { label: string; tone: Tone } | null {
  const p = r.first
  if (!p) return null
  if (p.status === "executed")
    return { label: H.outcome.executed, tone: "success" }
  if (p.status === "approved")
    return { label: H.outcome.approved, tone: "warning" }
  if (p.status === "failed")
    return p.errorType === "budget_changed"
      ? { label: H.outcome.budget_changed, tone: "warning" }
      : { label: H.outcome.media_error, tone: "danger" }
  return null
}

/** 주소 쿼리(기본값은 뺌) */
export function historySearch(q: Partial<HistoryQuery>) {
  const p = new URLSearchParams()
  if (q.status && q.status !== "all") p.set("status", q.status)
  if (q.asker) p.set("asker", q.asker)
  if (q.days && q.days !== 7) p.set("days", String(q.days))
  if (q.page && q.page > 1) p.set("page", String(q.page))
  if (q.run) p.set("run", q.run)
  const s = p.toString()
  return s ? `?${s}` : ""
}

export function HistoryView({
  history,
  query,
  role,
  run,
}: {
  history: History | { error: true }
  query: HistoryQuery
  role: "admin" | "viewer"
  run: DrawerRun | null
}) {
  const router = useRouter()
  const path = usePathname()
  const [picked, setPicked] = useState<string | null>(null)
  const [opening, startOpen] = useTransition()
  const go = (patch: Partial<HistoryQuery>) =>
    router.push(
      `${path}${historySearch({ ...query, page: 1, run: null, ...patch })}`,
      { scroll: false },
    )
  const runHref = (id: string | null) =>
    `${path}${historySearch({ ...query, run: id })}`
  const openRun = (id: string) => {
    setPicked(id)
    startOpen(() => router.push(runHref(id), { scroll: false }))
  }
  const closeRun = () => {
    setPicked(null)
    // 여는 이동이 아직 끝나지 않았으면(주소가 아직 바뀌기 전) 닫기 이동으로 덮어씀 — 안 그러면 늦게 끝난 열기가 서랍을 다시 띄움(R-320)
    if (opening || overlayInUrl(path, "run"))
      startOpen(() => router.push(runHref(null), { scroll: false }))
  }
  const drawerRun = picked === null && opening ? null : run
  const drawerLoading =
    opening && picked !== null && !(run && "id" in run && run.id === picked)

  const cols: Column<HistoryRow>[] = [
    {
      id: "at",
      label: H.cols.at,
      cell: (r) => at(r.startedAt),
      isNowrap: true,
    },
    { id: "asker", label: H.cols.asker, cell: (r) => r.asker, isNowrap: true },
    {
      id: "question",
      label: H.cols.question,
      cell: (r) => <Truncate maxWidth="18rem">{r.question}</Truncate>,
      isRowHeader: true,
    },
    {
      id: "mode",
      label: H.cols.mode,
      cell: (r) => A.mode.short[r.mode],
      isNowrap: true,
    },
    {
      id: "proposal",
      label: H.cols.proposal,
      cell: (r) =>
        r.first ? (
          <span>
            <Truncate maxWidth="14rem">{r.first.campaignName}</Truncate>{" "}
            {man(r.first.currentWon)} → {man(r.first.proposedWon)}
            {r.proposals > 1 ? ` · ${H.more(r.proposals - 1)}` : ""}
          </span>
        ) : (
          "—"
        ),
    },
    {
      id: "decision",
      label: H.cols.decision,
      cell: (r) => {
        const d = decisionOf(r)
        return <StatusBadge tone={d.tone}>{d.label}</StatusBadge>
      },
      isNowrap: true,
    },
    {
      id: "decider",
      label: H.cols.decider,
      cell: (r) =>
        r.first?.decidedBy ? (
          <>
            {H.decidedAt(r.first.decidedBy, at(r.first.decidedAt))}
            {r.first.shownAgainIn ? (
              <>
                {" · "}
                <TextLink
                  href={runHref(r.first.shownAgainIn.runId)}
                  variant="sub"
                  scroll={false}
                >
                  {H.shownAgainIn(at(r.first.shownAgainIn.startedAt))}
                </TextLink>
              </>
            ) : null}
          </>
        ) : (
          "—"
        ),
      isNowrap: true,
    },
    {
      id: "outcome",
      label: H.cols.outcome,
      cell: (r) => {
        const o = outcomeOf(r)
        return o ? <StatusBadge tone={o.tone}>{o.label}</StatusBadge> : "—"
      },
      isNowrap: true,
    },
    {
      id: "open",
      label: H.cols.open,
      cell: (r) => (
        <TextLink
          href={runHref(r.id)}
          variant="cell"
          scroll={false}
          onClick={(e) => {
            // 같은 탭 이동만 가로채 서랍을 바로 연다(새 탭 · 보조 키 · 가운데 단추는 링크 그대로)
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
            e.preventDefault()
            openRun(r.id)
          }}
        >
          {H.openLink}
        </TextLink>
      ),
      isNowrap: true,
    },
  ]

  const filtered =
    query.status !== "all" || query.asker !== null || query.days !== 7
  const ok = "error" in history ? null : history
  const notice =
    ok && (ok.unknown.count > 0 || role === "viewer") ? (
      <Stack gap="item">
        {ok.unknown.count > 0 ? (
          <Alert tone="warning" title={H.unknownBand(ok.unknown.count)}>
            {ok.unknown.runId ? (
              <TextLink href={runHref(ok.unknown.runId)} variant="sub">
                {H.unknownLink}
              </TextLink>
            ) : null}
          </Alert>
        ) : null}
        {role === "viewer" ? (
          <Alert
            tone="info"
            title={H.viewer.title}
            description={H.viewer.body}
          />
        ) : null}
      </Stack>
    ) : undefined

  return (
    <ListPage
      width="full"
      header={{ title: H.title, description: H.description }}
      {...(notice ? { notice } : {})}
    >
      <Stack gap="card">
        <FilterBar label={H.filters}>
          <FilterPick
            label={H.filter.status}
            clearable={false}
            value={query.status}
            onChange={(v) =>
              go({ status: (v ?? "all") as HistoryQuery["status"] })
            }
            options={Object.entries(H.filter.statuses).map(
              ([value, label]) => ({
                value,
                label,
              }),
            )}
          />
          <FilterPick
            label={H.filter.asker}
            clearable={false}
            value={query.asker ?? "all"}
            onChange={(v) => go({ asker: !v || v === "all" ? null : v })}
            options={[
              { value: "all", label: H.filter.anyone },
              ...(ok?.askers ?? []).map((a) => ({
                value: a.id,
                label: a.name,
              })),
            ]}
          />
          <FilterPick
            label={H.filter.period}
            clearable={false}
            value={String(query.days)}
            onChange={(v) => go({ days: v === "30" ? 30 : 7 })}
            options={Object.entries(H.filter.days).map(([value, label]) => ({
              value,
              label,
            }))}
          />
        </FilterBar>
        {!ok ? (
          <ErrorState
            variant="block"
            title={H.error}
            description={COPY.screens.settings.errorHelp}
            onRetry={() => router.refresh()}
            live
          />
        ) : ok.total === 0 ? (
          <EmptyState
            title={filtered ? H.none : H.empty}
            level={3}
            actions={
              filtered ? (
                <ButtonLink href={path} variant="secondary">
                  {H.clear}
                </ButtonLink>
              ) : (
                <ButtonLink href="/" variant="secondary">
                  {H.toSales}
                </ButtonLink>
              )
            }
          />
        ) : (
          <>
            <DataTable
              label={H.table}
              variant="flush"
              columns={cols}
              rows={ok.rows}
              minWidth={1120}
            />
            <Pagination
              page={query.page}
              size={HISTORY_PAGE}
              total={ok.total}
              hrefFor={(n) =>
                `${path}${historySearch({ ...query, page: n, run: null })}`
              }
              label={H.pages}
            />
          </>
        )}
      </Stack>
      <RunDrawer
        run={drawerRun}
        loading={drawerLoading}
        role={role}
        onClose={closeRun}
      />
    </ListPage>
  )
}
