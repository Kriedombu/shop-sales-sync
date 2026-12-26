"use client"
// SC-6.3 기록 탭 · SC-6.4 설정 탭 — W8 시안 ConnHistory · ConnSettings(app/design/sian/screens/w8-connections.tsx)
// 기록: 거르기(상태 · 계기) → 표(시작 · 상태 둘째 열 — W8-10 1안 · 끝내 실패는 까닭 한 줄 + 사건 줄) → 20줄씩
// 설정: 연결 정보(가려 보인 자격 증명 · 다시 연결) → 저절로 멈춤 기준(1-10 · 저장 — 실패는 그 양식 아래) →
//       위험 구역(처음부터 다시 받기 확인 창 — W8-11 1안 · 이 연결 하나 · 지난 60일)
import { usePathname, useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import {
  Alert,
  AmountInput,
  Button,
  ButtonLink,
  CellText,
  ConfirmDialog,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterPick,
  FormSection,
  Pagination,
  Stack,
  StatusBadge,
  TextLink,
  type Column,
  type StatusTone,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import {
  AUTO_PAUSE_MAX,
  AUTO_PAUSE_MIN,
  HISTORY_PAGE_SIZE,
  HISTORY_STATUSES,
  HISTORY_TRIGGERS,
  type HistoryFilter,
} from "@/lib/data/connections-query"
import { resync, saveThreshold } from "@/app/(app)/client-actions"
import type { DetailView, HistoryView } from "../conn-view"
import type { Notice } from "./detail-view"

const C = COPY.screens.connections
const D = C.detail
const H = D.history
const S = D.settings
const J = COPY.screens.job
const T = COPY.screens.collect.table
const R = COPY.screens.collect.resync

export type HistoryPage = {
  rows: HistoryView[]
  total: number
  page: number
  pages: number
}

function historySearch(f: HistoryFilter, over: Partial<HistoryFilter> = {}) {
  const v = { ...f, page: 1, ...over }
  const q = new URLSearchParams({ tab: "history" })
  if (v.status !== "all") q.set("status", v.status)
  if (v.trigger !== "all") q.set("trigger", v.trigger)
  if (v.page > 1) q.set("page", String(v.page))
  return `?${q.toString()}`
}

const badge = (r: Pick<HistoryView, "status" | "statusLabel">) => (
  <StatusBadge
    tone={
      (J.statusTone[r.status as keyof typeof J.statusTone] ??
        "neutral") as StatusTone
    }
  >
    {r.statusLabel}
  </StatusBadge>
)
const STATUS_FIT = HISTORY_STATUSES.map((s) =>
  badge({ status: s, statusLabel: J.status[s] }),
)

const COLS: Column<HistoryView>[] = [
  {
    id: "at",
    label: H.cols.at,
    // 줄마다 그 작업의 사건 줄로 — 오류가 있는 줄만 열리던 것(블랙박스 2회차 실행 줄과 같은 꼴 · R-345)
    cell: (r) => (
      <TextLink href={`/collect/jobs/${r.id}`} variant="cell">
        {r.at}
      </TextLink>
    ),
    isRowHeader: true,
    isNowrap: true,
  },
  {
    id: "status",
    label: H.cols.status,
    cell: (r) =>
      r.error ? (
        <Stack gap="none">
          {badge(r)}
          <small>
            <CellText maxWidth="14rem">{r.error}</CellText>{" "}
            <TextLink href={`/collect/jobs/${r.id}`}>{H.events}</TextLink>
          </small>
        </Stack>
      ) : r.past ? (
        <Stack gap="none">
          {badge(r)}
          <small>{r.past}</small>
        </Stack>
      ) : (
        badge(r)
      ),
    fit: STATUS_FIT,
  },
  {
    id: "trigger",
    label: H.cols.trigger,
    cell: (r) => <CellText maxWidth="12rem">{r.trigger}</CellText>,
  },
  { id: "took", label: H.cols.took, cell: (r) => r.took, isNowrap: true },
  {
    id: "fetched",
    label: H.cols.fetched,
    cell: (r) => r.fetched.toLocaleString("ko-KR"),
    isNumeric: true,
  },
  {
    id: "inserted",
    label: H.cols.inserted,
    cell: (r) => r.inserted.toLocaleString("ko-KR"),
    isNumeric: true,
  },
  {
    id: "deduped",
    label: H.cols.deduped,
    cell: (r) => r.deduped.toLocaleString("ko-KR"),
    isNumeric: true,
  },
]

/** SC-6.3 기록 탭 */
export function HistoryTab({
  filter,
  page,
}: {
  filter: HistoryFilter
  page: HistoryPage | { error: true }
}) {
  const router = useRouter()
  const path = usePathname()
  const go = (over: Partial<HistoryFilter>) =>
    router.push(`${path}${historySearch(filter, over)}`, { scroll: false })
  const filtered = filter.status !== "all" || filter.trigger !== "all"
  return (
    <Stack gap="item">
      <FilterBar label={H.filters}>
        <FilterPick
          label={H.status.label}
          clearable={false}
          value={filter.status}
          onChange={(v) =>
            go({ status: (v ?? "all") as HistoryFilter["status"] })
          }
          options={[
            { value: "all", label: H.status.all },
            ...HISTORY_STATUSES.map((s) => ({ value: s, label: J.status[s] })),
          ]}
        />
        <FilterPick
          label={H.trigger.label}
          clearable={false}
          value={filter.trigger}
          onChange={(v) =>
            go({ trigger: (v ?? "all") as HistoryFilter["trigger"] })
          }
          options={[
            { value: "all", label: H.trigger.all },
            ...HISTORY_TRIGGERS.map((t) => ({
              value: t,
              label: T.triggerFilter[t],
            })),
          ]}
        />
      </FilterBar>
      {"error" in page ? (
        <ErrorState
          variant="block"
          title={H.error}
          description={COPY.screens.settings.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      ) : page.total === 0 ? (
        <EmptyState
          variant="line"
          title={filtered ? H.none : H.empty}
          {...(filtered
            ? {
                actions: (
                  <ButtonLink href={`${path}?tab=history`} variant="secondary">
                    {C.clear}
                  </ButtonLink>
                ),
              }
            : {})}
        />
      ) : (
        <>
          <DataTable
            label={H.table}
            variant="flush"
            columns={COLS}
            rows={page.rows}
            minWidth={760}
          />
          {page.total > HISTORY_PAGE_SIZE ? (
            <Pagination
              page={page.page}
              size={HISTORY_PAGE_SIZE}
              total={page.total}
              hrefFor={(n) => `${path}${historySearch(filter, { page: n })}`}
              label={H.pages}
            />
          ) : null}
        </>
      )}
    </Stack>
  )
}

/** SC-6.4 설정 탭 */
export function SettingsTab({
  conn,
  viewer,
  onDone,
}: {
  conn: DetailView
  viewer: boolean
  onDone: (n: Notice) => void
}) {
  const base = `/connections/${conn.id}`
  const [threshold, setThreshold] = useState(conn.threshold)
  const [touched, setTouched] = useState(false)
  const [saving, startSave] = useTransition()
  const [saveError, setSaveError] = useState<string | null>(null)
  const [resyncOpen, setResyncOpen] = useState(false)
  const [resyncPending, setResyncPending] = useState(false)
  const [resyncError, setResyncError] = useState<{
    title: string
    detail: string
  } | null>(null)
  const bad =
    !Number.isInteger(threshold) ||
    threshold < AUTO_PAUSE_MIN ||
    threshold > AUTO_PAUSE_MAX

  if (conn.file)
    return (
      <FormSection title={S.info} description={S.fileInfoHelp}>
        <DetailList
          items={[
            { label: S.name, value: conn.fileName ?? conn.name },
            { label: S.kind, value: conn.kind },
            { label: S.brand, value: conn.brandName },
          ]}
        />
      </FormSection>
    )

  const save = () =>
    startSave(async () => {
      if (bad) return
      const r = await saveThreshold({ accountId: conn.id, threshold })
      if (!r.ok) {
        setSaveError(r.message)
        return
      }
      setSaveError(null)
      onDone({
        tone: "success",
        title: S.saved,
        description: S.savedHelp(threshold),
      })
    })

  const confirmResync = async () => {
    setResyncPending(true)
    const r = await resync({
      sources: [conn.source],
      brand: conn.brand,
    }).finally(() => setResyncPending(false))
    if (r.ok) {
      setResyncError(null)
      setResyncOpen(false)
      return onDone({
        tone: "success",
        title: R.done,
        description: R.doneHelp(r.data.jobIds.length),
      })
    }
    setResyncError(
      (r as { reason?: string }).reason === "already_running"
        ? { title: R.running, detail: R.runningHelp }
        : { title: COPY.screens.collect.dialogError.title, detail: r.message },
    )
  }

  return (
    <Stack gap="section">
      <FormSection title={S.info} description={S.infoHelp}>
        <DetailList
          items={[
            { label: S.source, value: conn.sourceName },
            { label: S.brand, value: conn.brandName },
            ...(conn.credential
              ? [
                  { label: S.clientId, value: conn.credential.clientId },
                  { label: S.secret, value: conn.credential.secret },
                ]
              : [{ label: S.secret, value: S.noCredential }]),
          ]}
        />
        <span>
          {viewer ? (
            <Button variant="outline" isDisabled>
              {D.reconnect}
            </Button>
          ) : (
            <ButtonLink href={`${base}/reconnect`} variant="outline">
              {D.reconnect}
            </ButtonLink>
          )}
        </span>
      </FormSection>
      <FormSection title={S.auto} description={S.autoHelp}>
        {/* 횟수는 자유로운 수 — QuantityField는 주문 수량 부품이라 고침 · 낭독 글이 「주문 수량 · 묶음」(블랙박스 10회차 · R-369) */}
        <AmountInput
          label={S.autoLabel}
          unit={COPY.unit.times}
          width="quarter"
          value={Number.isNaN(threshold) ? null : threshold}
          onChange={(v) => {
            setThreshold(v ?? NaN)
            setSaveError(null)
          }}
          onBlur={() => setTouched(true)}
          errorMessage={touched && bad ? S.autoRange : undefined}
          isDisabled={viewer}
          isPending={saving}
        />
        <span>
          <Button
            variant="primary"
            isDisabled={viewer || bad || threshold === conn.threshold}
            isPending={saving}
            onPress={save}
          >
            {S.save}
          </Button>
        </span>
        {saveError ? (
          <Alert
            tone="danger"
            title={S.saveError}
            description={saveError}
            live="alert"
          />
        ) : null}
      </FormSection>
      <FormSection title={S.danger} description={S.dangerHelp}>
        <DetailList items={[{ label: S.resync, value: S.resyncHelp }]} />
        <span>
          <Button
            variant="danger"
            isDisabled={viewer}
            onPress={() => setResyncOpen(true)}
          >
            {S.resync}
          </Button>
        </span>
      </FormSection>
      <ConfirmDialog
        isOpen={resyncOpen}
        onOpenChange={(o) => {
          if (!o) {
            setResyncError(null)
            setResyncOpen(false)
          }
        }}
        title={R.title}
        tone="primary"
        icon={null}
        action={R.action}
        pendingLabel={R.pending}
        isPending={resyncPending}
        cancel={COPY.screens.collect.cancelText}
        error={resyncError}
        onConfirm={() => void confirmResync()}
        notes={R.notes}
      >
        {S.resyncBody(conn.name)}
      </ConfirmDialog>
    </Stack>
  )
}
