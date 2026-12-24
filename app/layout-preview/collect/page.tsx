// 배치 견본 SC-3 수집 로그 — ListPage(필터는 표 위 StatusTabs 두 줄 · 실행 목록 · 확인 필요 목록)
// 왼쪽 필터 칸을 두면 1280에서 실행 표(최소 760px)가 10px 모자라 끝 열이 가려졌다(3-C 측정)
import type { ReactNode } from "react"
import {
  Alert,
  DataTable,
  ListPage,
  Panel,
  Prose,
  Stack,
  StatusBadge,
  StatusTabs,
  TextLink,
  type Column,
} from "kriedombu-ui"

const P = "/layout-preview/collect"
type RunState = "done" | "partial" | "running" | "failed"
type Run = {
  id: string
  trigger: string
  wake: string
  started: string
  ended: string
  jobs: string
  fetched: string
  inserted: string
  deduped: string
  retries: string
  state: RunState
}
const RUNS: Run[] = [
  {
    id: "r1",
    trigger: "예약(06시)",
    wake: "예약이 깨웠음 · 작업 24개 중 23개 끝 · 1개 재시도 대기",
    started: "06:11:02",
    ended: "06:15:40",
    jobs: "24",
    fetched: "18,204",
    inserted: "1,882",
    deduped: "16,322",
    retries: "3",
    state: "partial",
  },
  {
    id: "r2",
    trigger: "지금 수집 · 고객사 A 운영 담당자",
    wake: "작업 12개 모두 끝",
    started: "어제 21:40:11",
    ended: "어제 21:42:58",
    jobs: "12",
    fetched: "9,120",
    inserted: "12",
    deduped: "9,108",
    retries: "0",
    state: "done",
  },
  {
    id: "r3",
    trigger: "기간 다시 수집(2026-11-18 ~ 2026-12-17 · 모의몰 O)",
    wake: "작업 2개 · 41쪽 중 20쪽",
    started: "어제 18:20:00",
    ended: "—",
    jobs: "2",
    fetched: "4,000",
    inserted: "0",
    deduped: "4,000",
    retries: "1",
    state: "running",
  },
  {
    id: "r4",
    trigger: "다시 돌리기 · 모의몰 L · 브랜드 A2",
    wake: "연결 정보를 확인하십시오(auth_invalid)",
    started: "어제 18:09:00",
    ended: "어제 18:09:12",
    jobs: "1",
    fetched: "0",
    inserted: "0",
    deduped: "0",
    retries: "0",
    state: "failed",
  },
]
const STATE: Record<RunState, ReactNode> = {
  done: <StatusBadge tone="success">끝</StatusBadge>,
  partial: <StatusBadge tone="warning">재시도 대기</StatusBadge>,
  running: <StatusBadge tone="info">수집 중</StatusBadge>,
  failed: <StatusBadge tone="danger">끝내 실패</StatusBadge>,
}
const COLS: Column<Run>[] = [
  {
    id: "trigger",
    label: "계기",
    cell: (r) => (
      <Stack gap="none">
        <TextLink href={`${P}/jobs/sample`}>{r.trigger}</TextLink>
        <span>{r.wake}</span>
      </Stack>
    ),
    isRowHeader: true,
  },
  { id: "started", label: "시작", cell: (r) => r.started, isNowrap: true },
  { id: "ended", label: "종료", cell: (r) => r.ended, isNowrap: true },
  { id: "jobs", label: "작업", cell: (r) => r.jobs, isNumeric: true },
  { id: "fetched", label: "가져옴", cell: (r) => r.fetched, isNumeric: true },
  {
    id: "inserted",
    label: "새로 넣음",
    cell: (r) => r.inserted,
    isNumeric: true,
  },
  {
    id: "deduped",
    label: "중복 제거",
    cell: (r) => r.deduped,
    isNumeric: true,
  },
  {
    id: "retries",
    label: "실패 횟수",
    cell: (r) => r.retries,
    isNumeric: true,
  },
  {
    id: "state",
    label: "상태",
    cell: (r) => STATE[r.state],
    fit: Object.values(STATE),
  },
]

type Conflict = {
  id: string
  source: string
  external: string
  current: string
  incoming: string
  rev: string
  seen: string
}
const CONFLICTS: Conflict[] = [
  {
    id: "c1",
    source: "모의몰 P",
    external: "2026121700004812",
    current: "1,284,000원",
    incoming: "1,248,000원",
    rev: "수정 버전 3 = 3",
    seen: "06:12",
  },
  {
    id: "c2",
    source: "모의몰 C",
    external: "C-20261217-000913",
    current: "57,900원",
    incoming: "59,700원",
    rev: "수정 시각 2026-12-17 22:41:09 같음",
    seen: "06:13",
  },
]
const CONFLICT_COLS: Column<Conflict>[] = [
  { id: "source", label: "곳", cell: (c) => c.source, isNowrap: true },
  {
    id: "external",
    label: "외부 ID",
    cell: (c) => c.external,
    isRowHeader: true,
  },
  {
    id: "current",
    label: "지금 판 금액",
    cell: (c) => c.current,
    isNumeric: true,
  },
  {
    id: "incoming",
    label: "새 판 금액",
    cell: (c) => c.incoming,
    isNumeric: true,
  },
  { id: "rev", label: "판 정보", cell: (c) => c.rev },
  { id: "seen", label: "알아챈 시각", cell: (c) => c.seen, isNowrap: true },
]

const GROUPS = [
  {
    title: "계기",
    items: [
      { label: "전체", href: P, isCurrent: true, count: 24 },
      { label: "예약", href: `${P}?t=cron`, count: 14 },
      { label: "지금 수집", href: `${P}?t=manual`, count: 6 },
      { label: "기간 다시 수집", href: `${P}?t=recollect`, count: 3 },
      { label: "다시 돌리기", href: `${P}?t=rerun`, count: 1 },
    ],
  },
  {
    title: "상태",
    items: [
      { label: "전체", href: P, isCurrent: true, count: 24 },
      { label: "끝", href: `${P}?st=done`, count: 20 },
      { label: "재시도 대기", href: `${P}?st=wait`, count: 2 },
      { label: "끝내 실패", href: `${P}?st=fail`, count: 1 },
      { label: "수집 중", href: `${P}?st=running`, count: 1 },
    ],
  },
]

export default function CollectPreview() {
  return (
    <ListPage
      width="full"
      header={{ title: "수집 로그", meta: "실행 24건 · 최근 것이 위" }}
      primaryAction={{ label: "지금 수집", href: P }}
      secondaryActions={[{ label: "기간 다시 수집", href: `${P}?recollect=1` }]}
      notice={
        <Alert
          tone="warning"
          title="일부 작업이 재시도 대기입니다"
          description="예약(06시) 실행은 끝났지만 모의몰 O · 브랜드 A1이 4쪽에서 멈췄습니다. 다음 실행에서 이어 받습니다."
        />
      }
    >
      <Stack gap="section">
        {GROUPS.map((g) => (
          <StatusTabs key={g.title} label={g.title} items={g.items} />
        ))}
        <DataTable
          label="수집 실행"
          columns={COLS}
          rows={RUNS}
          minWidth={880}
        />
        <Panel title="확인 필요 2건" headingLevel={2}>
          <Prose>
            <p>
              같은 판 정보인데 내용이 다른 응답이 왔습니다. 집계는 앞서 유효하던
              판 그대로입니다.
            </p>
          </Prose>
          <DataTable
            label="확인 필요"
            columns={CONFLICT_COLS}
            rows={CONFLICTS}
            minWidth={640}
          />
        </Panel>
      </Stack>
    </ListPage>
  )
}
