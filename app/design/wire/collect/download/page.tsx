// 와이어프레임 SC-3.4 수집 로그 내려받기 메뉴 — SC-2 내보내기 메뉴 꼴(결정 D-026) · 결정 8-5 ①
import { ListPage } from "kriedombu-ui"
import { Region } from "../../box"

export default function WireDownload() {
  return (
    <ListPage
      width="full"
      header={{
        title: "수집 로그",
        description: "머리 보조 동작 「내려받기」를 연 모습",
      }}
      primaryAction={{ label: "지금 수집", href: "/design/wire/collect" }}
      secondaryActions={[
        { label: "기간 다시 수집", href: "/design/wire/collect/recollect" },
        { label: "처음부터 다시 받기", href: "/design/wire/collect/resync" },
        { label: "내려받기 ▾", href: "/design/wire/collect/download" },
      ]}
    >
      <Region
        name="내려받기 메뉴(머리 동작 아래 오른쪽 맞춤)"
        basis="SC-2 내보내기 메뉴 꼴 — 실행 목록 CSV · 엑셀 / 사건 줄 CSV · 엑셀 · 지금 거르기 그대로(REQ-21 · 결정 8-5 ①)"
        lines={4}
      />
    </ListPage>
  )
}
