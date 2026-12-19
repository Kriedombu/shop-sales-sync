// 와이어프레임 SC-5 사고 스위치(W8h · 16장 — 1차 0 · 넓힌 표본: 기능 플래그 · 장애 주입 · 알림 멈춤)
// 대상 모음은 표 4/6 · 목록 위 왼쪽 주 동작 4/4 · 켜짐은 색 아이콘 + 글 2/2 · 행렬 · 남은 시간 · 모두 끄기는 그림 0(글 근거)
import { ListPage } from "kriedombu-ui"
import { Region } from "../box"

export default function WireFaults() {
  return (
    <ListPage
      width="full"
      header={{
        title: "사고 스위치",
        description:
          "내 고객사의 모의 계정에만 걸림 · 켜면 30분 뒤 저절로 꺼짐(명세)",
      }}
    >
      <Region
        name="표 위 줄 — 왼쪽 「모두 끄기」(빨강 · 켠 것이 없으면 비활성)"
        basis="목록 위 왼쪽 주 동작 4/4 · 위험 빨강(글 근거) · 판정 W8-8"
        lines={1}
      />
      <Region
        name="곳 × 사고 표 — 행 6곳 · 열 F01-F12 · 칸마다 스위치 + 켜진 칸 아래 「켜짐 · 27분 남음」 · 없는 사고는 빈칸"
        basis="표 4/6 · 스위치 3 · 상태 글 2/2 · 행렬 그림 0(LaunchDarkly · WireMock 글로 유지) · 색만으로 알리지 않음(명세)"
        lines={8}
      />
    </ListPage>
  )
}
