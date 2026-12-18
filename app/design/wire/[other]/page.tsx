// 와이어프레임에서 기준 화면이 아닌 메뉴(사고 스위치 · 알림 · 보고) — 비용 · 목표(SC-7)와 멤버 · 역할(SC-9)은 W7 조사로 따로 그림(costs · members)
// 출시 화면 빈도로 정하지 않는다 — 기준 화면(W2 · W3 · W4 · W6)을 따라 「나머지 조립」 단계에서 짠다
import { OverviewPage } from "kriedombu-ui"
import { Region } from "../box"

export default function WireOther() {
  return (
    <OverviewPage
      width="full"
      header={{
        title: "기준 화면이 아닌 메뉴",
        description: "SC-5 · SC-8 — 기준 화면을 따라 나중에 짭니다",
      }}
    >
      <Region
        name="설정 양식(원형 W7)"
        basis="빈도로 세지 않음 — 디자인 시스템 FormPage · 표 기본"
        lines={4}
      />
    </OverviewPage>
  )
}
