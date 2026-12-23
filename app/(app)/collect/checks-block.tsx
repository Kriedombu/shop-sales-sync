"use client"
// SC-3 수집 로그의 「확인 필요」 칸 — 고른 시안 B(app/design/sian/screens/collect.tsx의 그 칸: 평면 칸 · 표 flush)
// 판 충돌 줄: 곳 · 외부 ID · 판 정보 · 지금 판과 새 판의 금액 · 알아챈 시각 / 빠졌을 수 있음 줄: 기간 · 첫 · 끝 건수
// 상태: 빈(확인할 것 없음) · 로딩(loading.tsx) · 오류(이 칸만 다시 시도) · 많음(한 쪽 20줄 · 쪽 넘김) · 긴 문자열(말줄임 + 툴팁)
// 확인함(REQ-46 · 결정 8-1 ①): 줄마다 「확인함」 단추 → 누가 · 언제. 조회자는 「확인 전」 글만(바꾸는 동작 없음)
// 좁은 폭(부모 800 아래 — 768 · 360): 일곱 칸 표가 칸 안에서 420px 밀려 새 판 · 확인이 가려지므로 줄마다 카드(목록)로
// (D-020 다시 견주기 권고안 ① · kui DataTable listBelow={800} — v0.12.0 · 협업 K-10. 그 전에는 useWidth + List로 근사)
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import {
  Alert,
  Button,
  CellText,
  DataTable,
  EmptyState,
  ErrorState,
  Pagination,
  SectionHead,
  Skeleton,
  SkeletonGroup,
  Stack,
  type Column,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import type { CheckRow, ChecksPage } from "@/lib/data/checks"
import { ack } from "@/app/(app)/client-actions"

const C = COPY.screens.collect.checks

/** 줄 ID(conflict-<uuid> · gap-<사건 번호>) → 확인함 입력 */
const ackInput = (id: string) =>
  id.startsWith("conflict-")
    ? { conflictId: id.slice("conflict-".length) }
    : { eventId: id.slice("gap-".length) }

const CHECK_COLS: Column<CheckRow>[] = [
  {
    id: "where",
    label: C.cols.where,
    cell: (r) => <CellText maxWidth="12rem">{r.where}</CellText>,
    isRowHeader: true,
  },
  {
    id: "external",
    label: C.cols.external,
    cell: (r) =>
      r.externalId ? (
        <CellText maxWidth="10rem">{r.externalId}</CellText>
      ) : (
        C.none
      ),
  },
  {
    id: "what",
    label: C.cols.what,
    // 안내(「기간 다시 수집을 누르십시오」)가 잘리지 않게 줄바꿈 — 곳 · 외부 ID만 말줄임
    cell: (r) => r.what,
  },
  {
    id: "current",
    label: C.cols.current,
    cell: (r) => r.current ?? C.none,
    isNumeric: true,
    isNowrap: true,
  },
  {
    id: "incoming",
    label: C.cols.incoming,
    cell: (r) => r.incoming ?? C.none,
    isNumeric: true,
    isNowrap: true,
  },
  { id: "at", label: C.cols.at, cell: (r) => r.at, isNowrap: true },
]

const CHECKS_MIN_WIDTH = 900

export function ChecksBlock({
  checks,
  hrefFor,
  viewer,
  unchecked,
}: {
  checks: ChecksPage | { error: true }
  hrefFor: (page: number) => string
  viewer: boolean
  /** 확인하지 않은 줄 수(모든 쪽) */
  unchecked: number
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [, start] = useTransition()
  const press = (id: string) => {
    setBusy(id)
    setFailed(false)
    start(async () => {
      const r = await ack(ackInput(id))
      setBusy(null)
      if (!r.ok) return setFailed(true)
      router.refresh()
    })
  }
  const ackCol: Column<CheckRow> = {
    id: "ack",
    label: C.cols.ack,
    isNowrap: true,
    cell: (r) =>
      r.acked ? (
        C.acked(r.acked.by, r.acked.at)
      ) : viewer ? (
        C.notAcked
      ) : (
        <Button
          size="xs"
          variant="secondary"
          isPending={busy === r.id}
          aria-label={C.ackLabel(r.where)}
          onPress={() => press(r.id)}
        >
          {C.ack}
        </Button>
      ),
  }
  const head = (
    <SectionHead
      title={C.title}
      description={
        "error" in checks || checks.total === 0
          ? undefined
          : `${C.unchecked(unchecked)} · ${C.kept}`
      }
    />
  )
  if ("error" in checks)
    return (
      <Stack gap="item">
        {head}
        <ErrorState
          variant="block"
          title={C.error}
          description={C.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      </Stack>
    )
  if (checks.total === 0)
    return (
      <Stack gap="item">
        {head}
        <EmptyState title={C.empty} description={C.emptyHelp} level={3} />
      </Stack>
    )
  return (
    <Stack gap="item">
      {head}
      {failed ? (
        <Alert live="status" tone="danger" title={C.ackFailed} />
      ) : null}
      <DataTable
        label={C.label}
        variant="flush"
        columns={[...CHECK_COLS, ackCol]}
        rows={checks.rows}
        minWidth={CHECKS_MIN_WIDTH}
        narrow="list"
        listBelow={800}
      />
      <Pagination
        page={checks.page}
        size={20}
        total={checks.total}
        hrefFor={hrefFor}
        label={C.pages}
      />
    </Stack>
  )
}

/**
 * 로딩(loading.tsx) — 줄 모양 뼈대(SkeletonGroup: 읽는 글 하나 · 조각은 장식).
 * kui 표의 로딩(isLoading)은 쓰지 않았다: 뼈대 줄의 행 머리 칸이 비어 axe empty-table-header
 * (docs/시안.md 「kriedombu-ui 제약」 9 — v0.12.0에서 고쳐짐 · 표 모양 뼈대로 바꿀지는 판정 J-35)
 */
export function ChecksLoading() {
  return (
    <Stack gap="item">
      <SectionHead title={C.title} />
      <SkeletonGroup label={C.loading}>
        <Skeleton lines={5} />
      </SkeletonGroup>
    </Stack>
  )
}
