"use client"

// 시안 SC-4 작업 상세 서랍 — 구조는 와이어프레임(app/design/wire/collect/job/drawer.tsx) 그대로(판정 W4-1 — 오른쪽 서랍 + 사건 줄 전체 페이지)
// 상태 · 머리 동작 → 머리 요약 → 오류 · 해결 안내 → 단계별 진행(P8-1) → 재개 지점 → 페이지별 결과 표
// 상태 8종(?state=): 빈(대기 중 — 받은 페이지 없음) · 로딩 · 성공(「다시 돌리기를 시작했습니다」) · 거절(남의 작업 → 「찾을 수 없습니다」)
// · 오류(다시 시도) · 권한 없음(다시 돌리기 비활성 + 까닭) · 많음(A3 — 페이지 수십 줄 · 오래된 것부터) · 긴 문자열(A4 — ID 자르고 복사)
import { useState } from "react"
import {
  Alert,
  Button,
  ButtonGroup,
  CopyButton,
  DataTable,
  DetailList,
  Drawer,
  EmptyState,
  Skeleton,
  SkeletonGroup,
  Stack,
  Stepper,
  TextLink,
  Truncate,
  type Column,
  type DetailItem,
} from "kriedombu-ui"
import { JOB, JOB_PAGES_MANY, LONG, type State } from "../data"
import type { ViewState } from "../states"
import { NotFoundBlock, RetryBlock, StateBadge, ViewerNotice } from "./parts"

type Pg = (typeof JOB.pages)[number]
const PG_COLS: Column<Pg>[] = [
  { id: "name", label: "페이지", cell: (r) => r.name, isRowHeader: true },
  { id: "ok", label: "성공", cell: (r) => r.ok, isNumeric: true },
  { id: "fail", label: "실패", cell: (r) => r.fail, isNumeric: true },
  { id: "at", label: "시각", cell: (r) => r.at, isNowrap: true },
]

/** 긴 ID — 한 줄로 자르고 오른쪽에 복사(A4) */
const longId = (label: string, value: string): DetailItem => ({
  label,
  // 고정 폭(rem)이면 정의 목록 값 칸이 그보다 좁을 때 바깥 상자에 잘린다(보통 밀도 · 360) → 칸 폭에 맞춤
  value: <Truncate maxWidth="100%">{value}</Truncate>,
  action: (
    <CopyButton
      value={value}
      label="복사"
      accessibleLabel={`${label} 복사`}
      size="sm"
    />
  ),
})

function Body({ base, state }: { base: string; state: ViewState }) {
  if (state === "loading")
    return (
      <SkeletonGroup label="작업 상세를 불러오는 중">
        <Stack>
          <Skeleton shape="line" width="30%" />
          <Skeleton lines={6} />
          <Skeleton shape="box" />
        </Stack>
      </SkeletonGroup>
    )
  if (state === "rejected") return <NotFoundBlock what="작업" />
  if (state === "error")
    return <RetryBlock title="작업 상세를 불러오지 못했습니다" />

  const empty = state === "empty"
  const success = state === "success"
  const viewer = state === "forbidden"
  const long = state === "long"
  const jobState: State = empty ? "wait" : success ? "running" : JOB.state
  const summary: DetailItem[] = long
    ? [
        longId("실행 ID", LONG.runId),
        ...JOB.summary.slice(1),
        longId("요청 ID", LONG.requestId),
      ]
    : JOB.summary
  const pages = state === "many" ? JOB_PAGES_MANY : JOB.pages

  return (
    <Stack>
      <StateBadge state={jobState} />
      <ButtonGroup>
        <Button variant="outline" isDisabled={viewer || success}>
          다시 돌리기
        </Button>
        <Button variant="ghost">ID 복사</Button>
      </ButtonGroup>
      {viewer ? <ViewerNotice what="다시 돌리기" /> : null}
      {success ? (
        <Alert
          tone="success"
          title="다시 돌리기를 시작했습니다"
          description="재개 지점(페이지 3)부터 받습니다. 3초마다 다시 읽어 진행을 고칩니다."
        />
      ) : null}
      <DetailList items={summary} />
      {empty || success ? null : (
        <Alert
          tone="danger"
          title={JOB.error.title}
          description={long ? LONG.error : JOB.error.description}
        />
      )}
      <Stepper
        label="진행 단계"
        steps={
          empty
            ? JOB.steps.map((s) => ({ ...s, state: "todo" as const }))
            : success
              ? JOB.steps.map((s, i) => ({
                  ...s,
                  state: i === 0 ? ("now" as const) : ("todo" as const),
                }))
              : JOB.steps
        }
      />
      <DetailList
        items={[
          {
            label: "다음 실행 시작점",
            value: empty ? "처음부터 — 지난 90일" : JOB.resume,
          },
        ]}
      />
      {empty ? (
        <EmptyState
          variant="line"
          title="아직 받은 페이지가 없습니다 — 대기 중인 작업입니다"
        />
      ) : (
        <DataTable
          label="페이지별 결과"
          columns={PG_COLS}
          rows={pages}
          narrow="scroll"
          minWidth={300}
        />
      )}
      <TextLink href={`${base}/collect`}>사건 줄 전체 보기</TextLink>
    </Stack>
  )
}

export default function JobDrawer({
  base,
  state,
}: {
  base: string
  state: ViewState
}) {
  const [isOpen, setOpen] = useState(true)
  return (
    <Drawer
      title={state === "rejected" ? "작업 상세" : JOB.title}
      placement="right"
      size="panel"
      isOpen={isOpen}
      onOpenChange={setOpen}
      closeLabel="닫기"
    >
      <Body base={base} state={state} />
    </Drawer>
  )
}
