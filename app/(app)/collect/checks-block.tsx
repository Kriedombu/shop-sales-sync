"use client"
// SC-3 수집 로그의 「확인 필요」 칸 — 고른 시안 B(app/design/sian/screens/collect.tsx의 그 칸: 평면 칸 · 표 flush)
// 판 충돌 줄: 곳 · 외부 ID · 판 정보 · 지금 판과 새 판의 금액 · 알아챈 시각 / 빠졌을 수 있음 줄: 기간 · 첫 · 끝 건수
// 상태: 빈(확인할 것 없음) · 로딩(loading.tsx) · 오류(이 칸만 다시 시도) · 많음(한 쪽 20줄 · 쪽 넘김) · 긴 문자열(말줄임 + 툴팁)
import { useRouter } from "next/navigation"
import {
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

const C = COPY.screens.collect.checks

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
    // 안내(「기간 다시 수집을 누르세요」)가 잘리지 않게 줄바꿈 — 곳 · 외부 ID만 말줄임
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

const CHECKS_MIN_WIDTH = 760

export function ChecksBlock({
  checks,
  hrefFor,
}: {
  checks: ChecksPage | { error: true }
  hrefFor: (page: number) => string
}) {
  const router = useRouter()
  const head = (
    <SectionHead
      title={C.title}
      description={"error" in checks || checks.total === 0 ? undefined : C.kept}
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
      <DataTable
        label={C.label}
        variant="flush"
        columns={CHECK_COLS}
        rows={checks.rows}
        minWidth={CHECKS_MIN_WIDTH}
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
 * kui 표의 로딩(isLoading)은 쓰지 않는다: 뼈대 줄의 행 머리 칸이 비어 axe empty-table-header
 * (kriedombu-ui 결함 후보 · docs/시안.md 「kriedombu-ui 제약」 9)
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
