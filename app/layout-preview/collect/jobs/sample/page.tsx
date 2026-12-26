// 배치 견본 SC-4 작업 상세 — DetailPage(머리 · 작업과 재개 지점 두 칸 · 사건 표는 전체 폭)
// 옆 칸(aside)을 두면 사건 표의 추적 칸(복구 시각)이 가려졌다(3-C 측정)
import {
  Alert,
  Columns,
  DataTable,
  DetailList,
  DetailPage,
  Panel,
  Prose,
  type Column,
} from "kriedombu-ui"

const JOB = "3c2d1e0f-7a6b-4c5d-9e8f-0a1b2c3d4e5f"
type Ev = {
  id: string
  at: string
  req: string
  lease: string
  what: string
  err: string
  attempts: string
  recovered: string
}
const EVENTS: Ev[] = [
  {
    id: "e1",
    at: "어제 18:09:12",
    req: "1a2b3c4d-5e6f-4a1b-9c8d-7e6f5a4b3c2d",
    lease: "6",
    what: "늦은 쓰기 거절",
    err: "stale_lease",
    attempts: "1",
    recovered: "—",
  },
  {
    id: "e2",
    at: "06:12:40.118",
    req: "9f1c0a7e-3b2d-4e5f-8a9b-0c1d2e3f4a5b",
    lease: "7",
    what: "가져감",
    err: "—",
    attempts: "2",
    recovered: "—",
  },
  {
    id: "e3",
    at: "06:12:41.902",
    req: "9f1c0a7e-3b2d-4e5f-8a9b-0c1d2e3f4a5b",
    lease: "7",
    what: "페이지 끝(3쪽 · 50건)",
    err: "—",
    attempts: "2",
    recovered: "—",
  },
  {
    id: "e4",
    at: "06:12:52.004",
    req: "9f1c0a7e-3b2d-4e5f-8a9b-0c1d2e3f4a5b",
    lease: "7",
    what: "재시도 예약(4쪽)",
    err: "http_5xx",
    attempts: "3",
    recovered: "—",
  },
  {
    id: "e5",
    at: "어제 06:31:20",
    req: "5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a",
    lease: "5",
    what: "복구",
    err: "timeout",
    attempts: "2",
    recovered: "어제 06:31:20",
  },
]
const COLS: Column<Ev>[] = [
  {
    id: "at",
    label: "발생 시각",
    cell: (e) => e.at,
    isRowHeader: true,
    isNowrap: true,
  },
  { id: "what", label: "사건", cell: (e) => e.what },
  { id: "err", label: "오류 유형", cell: (e) => e.err, isNowrap: true },
  { id: "lease", label: "임대 번호", cell: (e) => e.lease, isNumeric: true },
  {
    id: "attempts",
    label: "실패 횟수",
    cell: (e) => e.attempts,
    isNumeric: true,
  },
  { id: "req", label: "요청 ID", cell: (e) => e.req },
  { id: "tenant", label: "고객사", cell: () => "고객사 A", isNowrap: true },
  { id: "job", label: "작업 ID", cell: () => JOB.slice(0, 8), isNowrap: true },
  {
    id: "recovered",
    label: "복구 시각",
    cell: (e) => e.recovered,
    isNowrap: true,
  },
]

export default function JobPreview() {
  return (
    <DetailPage
      width="full"
      header={{
        title: "모의몰 O · 브랜드 A1",
        meta: `고객사 A · 기간 2026-12-11 ~ 2026-12-17 · 작업 ${JOB}`,
        badge: { tone: "warning", label: "재시도 대기" },
      }}
      primaryAction={{ label: "다시 돌리기", href: "/layout-preview/collect" }}
      notice={
        <Alert
          tone="warning"
          title="4쪽에서 멈췄습니다"
          description="채널 서버가 500을 세 번 냈습니다. 다음 실행(오늘 18시 무렵)이나 지금 수집에서 4쪽부터 이어 받습니다."
        />
      }
    >
      <Columns>
        <Panel title="작업" headingLevel={2}>
          <DetailList
            items={[
              { label: "계기", value: "예약(06시)" },
              { label: "시도", value: "3 / 5" },
              { label: "다음 재시도", value: "06:42 이후 첫 실행" },
              { label: "임대 번호", value: "7" },
              {
                label: "가져옴 · 새로 넣음 · 중복 제거",
                value: "300 · 12 · 288",
              },
              { label: "옛 판 · 판 충돌", value: "4 · 0" },
            ]}
          />
        </Panel>
        <Panel title="재개 지점" headingLevel={2}>
          <DetailList
            items={[
              { label: "커서", value: "오프셋 240(20건 겹쳐 받음)" },
              { label: "지난 쪽", value: "3쪽까지 넣음" },
            ]}
          />
          <Prose>
            <p>다음 실행은 여기서 시작합니다.</p>
          </Prose>
        </Panel>
      </Columns>
      <Panel title="사건" headingLevel={2}>
        <DataTable
          label="작업 사건"
          columns={COLS}
          rows={EVENTS}
          minWidth={960}
        />
      </Panel>
    </DetailPage>
  )
}
