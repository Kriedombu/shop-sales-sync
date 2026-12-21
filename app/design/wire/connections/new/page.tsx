// 와이어프레임 SC-6.1 연결 추가 ① 곳 고르기(W8c · 13장)
// 따로 쪽 7/9 · 셸 그대로 3/4 · 맨 위 가로 단계(2 — 판정 W8-9) · 검색 위 왼쪽 4/4 · 갈래 거르기 3/4 · 타일 격자 3/5 · 연결됨 표시 2/4
// 셸 안의 입력이라 FormPage(kriedombu-ui docs/templates.md — FocusPage는 셸 밖) · 단계 표시는 본문 맨 위
import { FormPage, Stepper } from "kriedombu-ui"
import { Region } from "../../box"
import { ADD_STEPS } from "./steps"

export default function WireAdd() {
  return (
    <FormPage
      header={{ title: "연결 추가", description: "어디서 가져올지 고르세요" }}
    >
      <Stepper label="연결 추가 단계" steps={ADD_STEPS(0)} />
      <Region name="검색" basis="4/4 · 목록 바로 위 왼쪽 3/4" lines={1} />
      <Region
        name="갈래 알약 — 전체 · 판매 채널 · 광고 매체 · 파일로 넣는 곳 · 은행 통장(뒤 순서 13 · SC-6.7)"
        basis="갈래 거르기 3/4(꼴 갈림 — 갈래가 넷뿐이라 알약)"
        lines={1}
      />
      <Region
        name="곳 타일 격자 — 로고 · 이름 · 「연결됨 N」"
        basis="격자 3/5 · 연결됨 2/4 · 이미 연결된 곳은 다시 연결로(명세 · 같은 곳 두 번 연결 안 함)"
        lines={6}
      />
    </FormPage>
  )
}
