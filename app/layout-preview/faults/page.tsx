// 배치 견본 SC-5 사고 스위치 — 기본안 A(screens.md 그대로): 행 = 곳 · 열 = F01-F12 · 그 곳에 없는 사고는 빈칸
// 비교안 B(곳마다 패널)는 ./panels
import {
  Alert,
  BulletList,
  DataTable,
  OverviewPage,
  Panel,
  type Column,
} from "kriedombu-ui"
import { FaultCell } from "./switches"

const FAULTS = [
  ["F01", "인증 만료"],
  ["F02", "호출 제한"],
  ["F03", "페이지 중간 실패"],
  ["F04", "일부 구간만 응답"],
  ["F05", "타임아웃"],
  ["F06", "같은 페이지 중복 응답"],
  ["F07", "며칠 뒤 바뀌는 정산"],
  ["F08", "옛 응답 늦게 도착"],
  ["F09", "페이지 경계 밀림 — 끼어듦"],
  ["F10", "페이지 경계 밀림 — 빠짐 · 자리 옮김"],
  ["F11", "수정 버전 같은데 내용 다름"],
  ["F12", "수정 시각 같은데 내용 다름"],
] as const

type Row = { id: string; name: string; has: string[] }
const ROWS: Row[] = [
  {
    id: "p",
    name: "모의몰 P",
    has: ["F01", "F02", "F03", "F04", "F05", "F06", "F07", "F08", "F09", "F11"],
  },
  {
    id: "c",
    name: "모의몰 C",
    has: ["F02", "F03", "F04", "F05", "F06", "F07", "F08", "F12"],
  },
  {
    id: "o",
    name: "모의몰 O",
    has: ["F02", "F03", "F04", "F05", "F06", "F07", "F10"],
  },
  {
    id: "l",
    name: "모의몰 L",
    has: ["F01", "F02", "F03", "F05", "F06", "F07", "F08", "F12"],
  },
  { id: "g", name: "매체 G", has: ["F01", "F02", "F03", "F05", "F07"] },
  {
    id: "m",
    name: "매체 M",
    has: ["F01", "F02", "F03", "F04", "F05", "F06", "F07", "F08", "F11"],
  },
]

const COLS: Column<Row>[] = [
  {
    id: "name",
    label: "곳",
    cell: (r) => r.name,
    isRowHeader: true,
    isNowrap: true,
  },
  ...FAULTS.map(([code, name]): Column<Row> => ({
    id: code,
    label: code,
    srLabel: `${code} ${name}`,
    cell: (r) => {
      if (!r.has.includes(code)) return ""
      const fault = `${code} ${name}`
      return <FaultCell source={r.name} fault={fault} />
    },
  })),
]

export default function FaultsPreview() {
  return (
    <OverviewPage
      width="full"
      header={{
        title: "사고 스위치",
        description:
          "켠 사고는 다음 수집에서 일어납니다. 내 고객사의 모의 계정에만 걸립니다.",
      }}
      secondaryActions={[
        { label: "모두 끄기", href: "/layout-preview/faults" },
      ]}
      notice={
        <Alert
          tone="warning"
          title="사고 스위치 2개가 켜져 있습니다"
          description="켠 스위치는 30분 뒤 자동으로 꺼집니다. 남은 시간: 모의몰 P F01 인증 만료 24분 · 매체 G F02 호출 제한 7분"
        />
      }
    >
      <DataTable
        label="곳 × 사고 스위치"
        columns={COLS}
        rows={ROWS}
        minWidth={900}
      />
      <Panel title="사고 번호" headingLevel={2}>
        <BulletList items={FAULTS.map(([code, name]) => `${code} ${name}`)} />
      </Panel>
    </OverviewPage>
  )
}
