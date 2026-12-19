"use client"

// 시안 SC-3 수집 로그 — 구조는 와이어프레임(app/design/wire/collect/page.tsx) 그대로:
// 제목 줄(+ 머리 정보 — 판정 W3-1 설명 줄) → 경고 띠 → 시간축 그림 → 거르기 한 줄 → 실행 표 → 확인 필요 목록
// kriedombu-ui 한계: 간트 꼴 시간축 부품이 없다(부품 레퍼런스 P6-1) → 시간대별 작업 수 막대(색 = 그 시간 가장 나쁜 결과)로 가깝게
// 상태 8종(?state=): 빈(「지금 수집」) · 로딩 · 성공(「수집을 시작했습니다」) · 거절(기간 칸 오류 — 남의 작업은 서랍)
// · 오류(실행 칸만 다시 시도) · 권한 없음(조회자 — 바꾸는 동작 비활성 + 까닭) · 많음(A3 — 한 쪽 20줄 · 쪽 넘김) · 긴 문자열(A4)
// kriedombu-ui 제약: 페이지 주요 동작(primaryAction)은 비활성이 없다(규칙 29 — 비활성은 보조 동작만) → 조회자에게는 「지금 수집」을 보조 줄의 비활성으로 옮긴다
import {
  Alert,
  Bars,
  ButtonLink,
  DataTable,
  DateRange,
  EmptyState,
  FilterPick,
  FilterBar,
  ListPage,
  Pagination,
  SearchField,
  Skeleton,
  Stack,
  type Column,
  type SecondaryAction,
} from "kriedombu-ui"
import {
  CHECKS,
  CHECKS_MANY,
  HOURS,
  LONG,
  RUNS,
  RUNS_20,
  RUNS_TOTAL,
  type State,
} from "../data"
import type { ViewState } from "../states"
import {
  Block,
  Cut,
  noop,
  RetryBlock,
  STATE_FIT,
  StateBadge,
  ViewerNotice,
} from "./parts"

type Run = Omit<(typeof RUNS)[number], "state"> & { state: State }
type Check = (typeof CHECKS)[number]

const RUN_COLS: Column<Run>[] = [
  {
    id: "started",
    label: "시작",
    cell: (r) => r.started,
    isRowHeader: true,
    isNowrap: true,
  },
  {
    id: "trigger",
    label: "계기",
    cell: (r) => <Cut max="12rem">{r.trigger}</Cut>,
  },
  { id: "jobs", label: "작업", cell: (r) => r.jobs, isNumeric: true },
  { id: "fetched", label: "가져옴", cell: (r) => r.fetched, isNumeric: true },
  { id: "inserted", label: "새로", cell: (r) => r.inserted, isNumeric: true },
  { id: "deduped", label: "중복", cell: (r) => r.deduped, isNumeric: true },
  { id: "retries", label: "재시도", cell: (r) => r.retries, isNumeric: true },
  { id: "took", label: "소요", cell: (r) => r.took, isNowrap: true },
  {
    id: "state",
    label: "상태",
    cell: (r) => <StateBadge state={r.state} />,
    fit: STATE_FIT,
  },
]
const CHECK_COLS: Column<Check>[] = [
  {
    id: "what",
    label: "무엇",
    cell: (r) => <Cut max="28rem">{r.what}</Cut>,
    isRowHeader: true,
  },
  { id: "when", label: "언제", cell: (r) => r.when, isNowrap: true },
  { id: "who", label: "확인", cell: (r) => r.who, isNowrap: true },
]

export default function CollectScreen({
  base,
  table,
  state,
  done,
}: {
  base: string
  table: "card" | "flush"
  state: ViewState
  /** W8 창 · 서랍의 성공 — 창이 닫힌 뒤 이 쪽 위에 보일 알림(없으면 이 쪽의 성공) */
  done?: { title: string; description: string }
}) {
  const B = `${base}/collect`
  const many = state === "many"
  const long = state === "long"
  const viewer = state === "forbidden"

  const started: Run = {
    id: "run-1218-1840",
    started: "12.18 18:40:12",
    trigger: "사람 — 김운영",
    jobs: "18",
    fetched: "2,140",
    inserted: "2,120",
    deduped: "20",
    retries: "0",
    took: "도는 중 · 41초",
    state: "running",
  }
  const runs: readonly Run[] = many
    ? RUNS_20
    : state === "success"
      ? [started, ...RUNS]
      : long
        ? RUNS.map((r, i) =>
            i === 1
              ? {
                  ...r,
                  trigger:
                    "사람 — 김운영(고객사 A 운영팀 · 데이터 담당 · 기간 다시 수집 12.01 - 12.17)",
                }
              : r,
          )
        : RUNS
  const checks = many
    ? CHECKS_MANY
    : long
      ? CHECKS.map((c, i) => (i === 0 ? { ...c, what: LONG.check } : c))
      : CHECKS

  // 조회자 — 바꾸는 동작은 보조 줄의 비활성(누르면 아무것도 하지 않음) · 내려받기는 그대로
  const secondaryActions: SecondaryAction[] = viewer
    ? [
        { label: "지금 수집", onPress: noop, isDisabled: true },
        { label: "기간 다시 수집", onPress: noop, isDisabled: true },
        { label: "처음부터 다시 받기", onPress: noop, isDisabled: true },
        { label: "내려받기", href: B },
      ]
    : [
        { label: "기간 다시 수집", href: B },
        { label: "처음부터 다시 받기", href: B },
        { label: "내려받기", href: B },
      ]

  const danger = (
    <Alert
      tone="danger"
      title="끝내 실패 1건 — 모의몰 L · 브랜드 A2"
      description={
        long
          ? LONG.error
          : "인증이 4번 거절되어 멈췄습니다. 연결 화면에서 다시 연결한 뒤 다시 돌리세요."
      }
    />
  )
  const notice =
    state === "empty" || state === "loading" ? undefined : state ===
        "success" && done ? (
      <Alert tone="success" title={done.title} description={done.description} />
    ) : state === "success" ? (
      <Alert
        tone="success"
        title="수집을 시작했습니다"
        description="연결 18곳을 차례로 받습니다. 이 표는 3초마다 다시 읽어 진행을 고칩니다."
      />
    ) : viewer ? (
      <Stack>
        <ViewerNotice what="지금 수집 · 기간 다시 수집 · 처음부터 다시 받기 · 다시 돌리기" />
        {danger}
      </Stack>
    ) : (
      danger
    )

  return (
    <ListPage
      width="full"
      header={{
        title: "수집 로그",
        description:
          state === "empty"
            ? "아직 수집한 적이 없습니다 · 다음 예약 12월 19일 06:00 무렵"
            : "다음 예약 12월 19일 06:00 무렵 · 하루 두 번(06시 · 18시)",
      }}
      {...(viewer || state === "empty"
        ? {}
        : { primaryAction: { label: "지금 수집", href: B } })}
      secondaryActions={secondaryActions}
      notice={notice}
      {...(state === "loading"
        ? { loading: { label: "수집 로그를 불러오는 중" } }
        : {})}
    >
      {state === "loading" ? (
        <>
          <Block
            flat={false /* 그래프 칸은 시안마다 흰 바탕 카드(D-017) */}
            title="오늘 실행"
          >
            <Skeleton shape="box" />
          </Block>
          <Block flat={table === "flush"} title="실행">
            <DataTable
              label="실행 목록"
              variant={table}
              columns={RUN_COLS}
              rows={[]}
              isLoading
              skeletonRows={5}
              minWidth={760}
            />
          </Block>
        </>
      ) : state === "empty" ? (
        <EmptyState
          title="아직 수집한 적이 없습니다"
          description="지금 수집을 누르면 연결된 18곳에서 지난 90일을 받습니다. 하루 두 번 예약도 그때부터 돕니다."
          level={2}
          actions={<ButtonLink href={B}>지금 수집</ButtonLink>}
        />
      ) : (
        <>
          {state === "rejected" ? (
            <Block
              flat={table === "flush"}
              title="기간 다시 수집"
              description="고른 기간만 다시 받아 바뀐 줄을 고칩니다"
            >
              <DateRange
                label="다시 받을 기간"
                defaultValue={{ from: "2026-11-01", to: "2026-12-15" }}
                isInvalid
                errorMessage="기간은 31일까지 고를 수 있습니다. 지금 45일입니다 — 끝 날짜를 12월 1일 앞으로 당기세요."
              />
            </Block>
          ) : null}
          <Block
            flat={false /* 그래프 칸은 시안마다 흰 바탕 카드(D-017) */}
            title="오늘 실행"
            description="시간대별 작업 수 · 막대 색은 그 시간의 가장 나쁜 결과"
          >
            <Bars
              name="작업 수"
              isInteger
              data={HOURS.map(([label, value, tone]) => ({
                label: `${label}시`,
                value,
                ...(tone ? { tone } : {}),
              }))}
            />
          </Block>
          <Block
            flat={table === "flush"}
            title="실행"
            description={
              many ? `전체 ${RUNS_TOTAL}건 · 최근 것부터 한 쪽 20줄` : undefined
            }
          >
            <FilterBar label="실행 거르기">
              <SearchField
                label="실행 ID"
                placeholder="run-…"
                {...(long ? { defaultValue: LONG.runId } : {})}
              />
              <FilterPick
                label="계기"
                clearable={false}
                defaultValue="all"
                options={[
                  { value: "all", label: "계기 전체" },
                  { value: "cron", label: "예약" },
                  { value: "manual", label: "사람" },
                  { value: "retry", label: "재시도" },
                ]}
              />
              <FilterPick
                label="상태"
                clearable={false}
                defaultValue="all"
                options={[
                  { value: "all", label: "상태 전체" },
                  { value: "ok", label: "정상" },
                  { value: "partial", label: "일부만 성공" },
                  { value: "fail", label: "끝내 실패" },
                ]}
              />
            </FilterBar>
            {state === "error" ? (
              <RetryBlock title="실행 목록을 불러오지 못했습니다" />
            ) : (
              <DataTable
                label="실행 목록"
                variant={table}
                columns={RUN_COLS}
                rows={runs}
                minWidth={760}
              />
            )}
            {many ? (
              <Pagination
                page={1}
                size={20}
                total={RUNS_TOTAL}
                hrefFor={(p) => `${B}?state=many&page=${p}`}
                label="실행 쪽"
              />
            ) : null}
          </Block>
          <Block flat={table === "flush"} title="확인 필요">
            <DataTable
              label="확인 필요 목록"
              variant={table}
              columns={CHECK_COLS}
              rows={checks}
              minWidth={480}
            />
          </Block>
        </>
      )}
    </ListPage>
  )
}
