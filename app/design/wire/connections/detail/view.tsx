// 와이어프레임 SC-6 연결 상세(원형 W6 상세 · 12장)
// 위에서 아래: 빵 부스러기(8/9 — 셸 상단 바) → 머리(이름 9/9 · 소스 아이콘 5/9 · 소스 → 목적지 · 상태 배지 1차 3/5 · 오른쪽 멈춤 5/8)
// → 탭(11/11 — 개요 · 상태 첫 탭 9/11 → 기록 둘째 8/11 → 설정 끝 7/11) → 첫 탭: 기간 고르기(5/8) → 시간축 그림(6/8)
import { DetailPage, Tabs } from "kriedombu-ui"
import { HISTORY, OVERVIEW, SETTINGS } from "./tabs"

export function ConnectionDetail({ tab }: { tab: string }) {
  return (
    <DetailPage
      width="full"
      header={{
        title: "모의몰 P · 브랜드 A1",
        meta: "모의몰 P → 고객사 A DB · 하루 두 번(주기 4/9)",
        badge: { tone: "success", label: "정상" },
      }}
      primaryAction={{
        label: "지금 수집(3/8)",
        href: "/design/wire/connections/detail",
      }}
      secondaryActions={[
        {
          label: "멈추기(5/8 · REQ-34)",
          href: "/design/wire/connections/detail",
        },
        { label: "다시 연결(REQ-37)", href: "/design/wire/connections/detail" },
      ]}
    >
      <Tabs
        label="연결 상세"
        variant="underline"
        defaultSelectedKey={tab}
        items={[
          { id: "overview", label: "개요", content: OVERVIEW },
          { id: "history", label: "수집 기록", content: HISTORY },
          { id: "settings", label: "설정", content: SETTINGS },
        ]}
      />
    </DetailPage>
  )
}
