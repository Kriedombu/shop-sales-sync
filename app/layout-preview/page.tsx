// 배치 견본 SC-2 통합 매출 — OverviewPage. 숫자는 견본(긴 이름 · 큰 수로 넘침을 본다)
// 배치: 지표 칸 → 채널별 · 매체별 표(전체 폭) → 지난 7일 그림 + 수집 상태(두 칸) → 날짜별 표(전체 폭) → 기준 각주
// 표를 두 칸에 나눠 두면 1280에서도 열이 가려졌다(3-C 측정) — 표는 전체 폭
import type { ReactNode } from "react"
import {
  Alert,
  AreaChart,
  BulletList,
  Columns,
  DataTable,
  DetailList,
  OverviewPage,
  Panel,
  Prose,
  StatTiles,
  StatusBadge,
  StatusTabs,
  TextLink,
  type Column,
} from "kriedombu-ui"

type State = "ok" | "wait" | "fail"
const STATE: Record<State, ReactNode> = {
  ok: <StatusBadge tone="success">정상</StatusBadge>,
  wait: <StatusBadge tone="warning">재시도 대기</StatusBadge>,
  fail: <StatusBadge tone="danger">끝내 실패</StatusBadge>,
}
const STATE_FIT = Object.values(STATE)

type ChannelRow = {
  id: string
  name: string
  sales: string
  orders: string
  last: string
  state: State
}
const CHANNELS: ChannelRow[] = [
  {
    id: "p",
    name: "모의몰 P",
    sales: "128,450,000원",
    orders: "1,284",
    last: "06:12",
    state: "ok",
  },
  {
    id: "c",
    name: "모의몰 C",
    sales: "97,320,500원",
    orders: "973",
    last: "06:13",
    state: "ok",
  },
  {
    id: "o",
    name: "모의몰 O(정산일 기준)",
    sales: "1,203,948,000원",
    orders: "12,040",
    last: "06:15",
    state: "wait",
  },
  {
    id: "l",
    name: "모의몰 L",
    sales: "8,400원",
    orders: "1",
    last: "어제 18:09",
    state: "fail",
  },
]
type MediaRow = {
  id: string
  name: string
  spend: ReactNode
  imp: string
  clicks: string
  last: string
  state: State
}
const MEDIA: MediaRow[] = [
  {
    id: "g",
    name: "매체 G(UTC 날짜)",
    spend: (
      <>
        38,201,330원 <StatusBadge tone="info">잠정</StatusBadge>
      </>
    ),
    imp: "4,820,113",
    clicks: "61,204",
    last: "06:14",
    state: "ok",
  },
  {
    id: "m",
    name: "매체 M",
    spend: "21,004,000원",
    imp: "2,104,882",
    clicks: "30,118",
    last: "06:14",
    state: "ok",
  },
]
const CH_COLS: Column<ChannelRow>[] = [
  { id: "name", label: "채널", cell: (r) => r.name, isRowHeader: true },
  { id: "sales", label: "매출", cell: (r) => r.sales, isNumeric: true },
  { id: "orders", label: "주문 수", cell: (r) => r.orders, isNumeric: true },
  { id: "last", label: "마지막 수집", cell: (r) => r.last, isNowrap: true },
  { id: "state", label: "상태", cell: (r) => STATE[r.state], fit: STATE_FIT },
]
const MD_COLS: Column<MediaRow>[] = [
  { id: "name", label: "매체", cell: (r) => r.name, isRowHeader: true },
  { id: "spend", label: "광고비", cell: (r) => r.spend, isNumeric: true },
  { id: "imp", label: "노출", cell: (r) => r.imp, isNumeric: true },
  { id: "clicks", label: "클릭", cell: (r) => r.clicks, isNumeric: true },
  { id: "last", label: "마지막 수집", cell: (r) => r.last, isNowrap: true },
  { id: "state", label: "상태", cell: (r) => STATE[r.state], fit: STATE_FIT },
]
const DAYS = [
  ["12.11", 1180],
  ["12.12", 1322],
  ["12.13", 1490],
  ["12.14", 1201],
  ["12.15", 1388],
  ["12.16", 1460],
  ["12.17", 1430],
].map(([label, value]) => ({
  label: String(label),
  value: Number(value) * 1_000_000,
}))
type DayRow = { id: string; day: string; sales: string; spend: ReactNode }
const DAY_ROWS: DayRow[] = DAYS.map((d, i) => {
  const spend = `${Math.round(d.value * 0.041).toLocaleString("ko-KR")}원`
  return {
    id: d.label,
    day: d.label,
    sales: `${d.value.toLocaleString("ko-KR")}원`,
    spend:
      i === DAYS.length - 1 ? (
        <>
          {spend} <StatusBadge tone="info">잠정</StatusBadge>
        </>
      ) : (
        spend
      ),
  }
})
const DAY_COLS: Column<DayRow>[] = [
  { id: "day", label: "날짜", cell: (r) => r.day, isRowHeader: true },
  { id: "sales", label: "매출", cell: (r) => r.sales, isNumeric: true },
  { id: "spend", label: "광고비", cell: (r) => r.spend, isNumeric: true },
]
const P = "/layout-preview"

export default function SalesPreview() {
  return (
    <OverviewPage
      width="full"
      header={{
        title: "통합 매출",
        description: "어제(2026-12-17 · 한국 날짜) · 브랜드 전체",
      }}
      secondaryActions={[
        { label: "기간 바꾸기(최대 31일)", href: `${P}?period=1` },
      ]}
      notice={
        <Alert
          tone="warning"
          title="끝내 실패한 작업이 1건 있습니다"
          description="모의몰 L · 브랜드 A2 — 연결 정보를 확인한 뒤 수집 로그에서 다시 돌리세요."
        />
      }
    >
      <StatusTabs
        label="브랜드"
        items={[
          { label: "전체", href: P, isCurrent: true },
          { label: "브랜드 A1", href: `${P}?brand=b1` },
          { label: "브랜드 A2", href: `${P}?brand=b2` },
        ]}
      />
      <StatTiles
        label="어제 매출 · 광고비 · 간이 손익"
        tiles={[
          {
            id: "sales",
            label: "매출",
            value: 1_429_726_900,
            unit: "원",
            hint: "채널 4곳 합",
          },
          {
            id: "spend",
            label: "광고비(부가세 포함)",
            value: 59_205_330,
            unit: "원",
            hint: "매체 G 집계 중 — 잠정",
          },
          {
            id: "roas",
            label: "광고 대비 매출",
            value: "24.15배",
            hint: "매출 ÷ 광고비",
          },
          // kriedombu-ui v0.10.0부터 링크 없는 칸도 1 → 2 → 4열 — 셋이면 1280에서 마지막 줄이 덜 차므로 간이 손익을 같은 묶음에(한 줄 4칸)
          {
            id: "profit",
            label: "간이 손익",
            value: 1_370_521_570,
            unit: "원",
            hint: "매출 − 광고비",
          },
        ]}
      />
      <Prose>
        <p>
          원가 · 채널 수수료 · 배송비 · 인건비는 넣지 않았습니다. 손익계산서가
          아닙니다.
        </p>
      </Prose>
      <Panel title="채널별" headingLevel={2}>
        <DataTable
          label="채널별 매출"
          columns={CH_COLS}
          rows={CHANNELS}
          minWidth={560}
        />
      </Panel>
      <Panel title="매체별" headingLevel={2}>
        <DataTable
          label="매체별 광고비"
          columns={MD_COLS}
          rows={MEDIA}
          minWidth={600}
        />
      </Panel>
      <Columns>
        <Panel title="지난 7일 매출" headingLevel={2}>
          <AreaChart name="매출" data={DAYS} isInteger />
        </Panel>
        <Panel title="수집 상태" headingLevel={2}>
          <DetailList
            items={[
              { label: "마지막 성공", value: "2026-12-18 06:15" },
              { label: "재시도 대기", value: "1건" },
              { label: "끝내 실패", value: "1건" },
              { label: "확인 필요", value: "2건" },
            ]}
          />
          <TextLink href={`${P}/collect`}>수집 로그 보기</TextLink>
        </Panel>
      </Columns>
      <Panel title="날짜별" headingLevel={2}>
        <DataTable
          label="지난 7일 매출과 광고비"
          columns={DAY_COLS}
          rows={DAY_ROWS}
          minWidth={420}
        />
      </Panel>
      <Panel title="기준" headingLevel={2}>
        <BulletList
          items={[
            "모의몰 O는 주문 시각을 주지 않아 정산일 기준입니다.",
            "매체 G는 UTC 날짜로만 집계를 줘 한국 날짜와 9시간 어긋납니다.",
            "금액은 원 단위로 바꾸며 반올림했습니다(줄마다 0.5원 미만 차이).",
          ]}
        />
      </Panel>
    </OverviewPage>
  )
}
