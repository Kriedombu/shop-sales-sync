// 배치 견본 SC-5 사고 스위치 — 비교안 B: 곳마다 패널 하나 · 그 곳에 있는 사고만 스위치(이름이 스위치 옆에 보임)
import { Alert, Columns, OverviewPage, Panel } from "kriedombu-ui"
import FaultSwitches from "../switches"

const SOURCES: { name: string; faults: string[] }[] = [
  {
    name: "모의몰 P",
    faults: [
      "F01 인증 만료",
      "F02 호출 제한",
      "F03 페이지 중간 실패",
      "F04 일부 구간만 응답",
      "F05 타임아웃",
      "F06 같은 페이지 중복 응답",
      "F07 며칠 뒤 바뀌는 정산",
      "F08 옛 응답 늦게 도착",
      "F09 페이지 경계 밀림 — 끼어듦",
      "F11 수정 버전 같은데 내용 다름",
    ],
  },
  {
    name: "모의몰 C",
    faults: [
      "F02 호출 제한",
      "F03 페이지 중간 실패",
      "F04 일부 구간만 응답",
      "F05 타임아웃",
      "F06 같은 페이지 중복 응답",
      "F07 며칠 뒤 바뀌는 정산",
      "F08 옛 응답 늦게 도착",
      "F12 수정 시각 같은데 내용 다름",
    ],
  },
  {
    name: "모의몰 O",
    faults: [
      "F02 호출 제한",
      "F03 페이지 중간 실패",
      "F04 일부 구간만 응답",
      "F05 타임아웃",
      "F06 같은 페이지 중복 응답",
      "F07 며칠 뒤 바뀌는 정산",
      "F10 페이지 경계 밀림 — 빠짐 · 자리 옮김",
    ],
  },
  {
    name: "모의몰 L",
    faults: [
      "F01 인증 만료",
      "F02 호출 제한",
      "F03 페이지 중간 실패",
      "F05 타임아웃",
      "F06 같은 페이지 중복 응답",
      "F07 며칠 뒤 바뀌는 정산",
      "F08 옛 응답 늦게 도착",
      "F12 수정 시각 같은데 내용 다름",
    ],
  },
  {
    name: "매체 G",
    faults: [
      "F01 인증 만료",
      "F02 호출 제한",
      "F03 페이지 중간 실패",
      "F05 타임아웃",
      "F07 며칠 뒤 바뀌는 정산",
    ],
  },
  {
    name: "매체 M",
    faults: [
      "F01 인증 만료",
      "F02 호출 제한",
      "F03 페이지 중간 실패",
      "F04 일부 구간만 응답",
      "F05 타임아웃",
      "F06 같은 페이지 중복 응답",
      "F07 며칠 뒤 바뀌는 정산",
      "F08 옛 응답 늦게 도착",
      "F11 수정 버전 같은데 내용 다름",
    ],
  },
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
          description="켠 스위치는 30분 뒤 자동으로 꺼집니다. 남은 시간: 모의몰 P 인증 만료 24분 · 매체 G 호출 제한 7분"
        />
      }
    >
      <Columns>
        {SOURCES.map((s) => (
          <Panel key={s.name} title={s.name} headingLevel={2}>
            <FaultSwitches source={s.name} faults={s.faults} />
          </Panel>
        ))}
      </Columns>
    </OverviewPage>
  )
}
