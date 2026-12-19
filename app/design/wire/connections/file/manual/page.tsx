// 와이어프레임 SC-6.6 손 입력(W8f — 그림 0 · 근거 없음 · 요구 REQ-27 · 결정 8-6 ①)
// 셸 안의 입력이라 FormPage(kriedombu-ui docs/templates.md — FocusPage는 셸 밖)
import { FormPage } from "kriedombu-ui"
import { Region } from "../../../box"

export default function WireManual() {
  return (
    <FormPage
      header={{
        title: "손 입력 — 오프라인 매장(매출)",
        description: "한 번에 200줄까지 · 60일 안 날짜",
      }}
    >
      <Region
        name="줄 넣는 표 — 날짜 · 줄 키 · 금액 · 주문 수(광고비 곳은 노출 · 클릭) · 줄마다 빼기"
        basis="근거 없음 — 파일과 같은 칸(FILE_HEADERS) · 틀린 칸은 그 칸 아래 글(명세 거절)"
        lines={6}
      />
      <Region name="「줄 더하기」" basis="근거 없음" lines={1} />
      <Region
        name="아래 — 취소(왼쪽) · 넣기(오른쪽)"
        basis="W8f 주 단추 오른쪽 아래 8/10과 같은 자리"
        lines={1}
      />
    </FormPage>
  )
}
