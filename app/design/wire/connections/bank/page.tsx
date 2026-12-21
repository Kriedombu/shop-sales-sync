// 와이어프레임 SC-6.7 은행 계정 — 연결 목록의 통장 줄(표 꼴 3/4 · 상태 칸 4/4 · 은행 이름 3/4)과 은행 계정 상세 머리
// 상세 · 멈추기 · 다시 연결 · 다시 받기는 다른 곳과 같음(요구 SC-6.7 — W6 상세 · W8d 설정 탭 결론을 그대로) · 브랜드 칸 「고객사 전체」
import { DetailPage } from "kriedombu-ui"
import { Region } from "../../box"

export default function WireBankAccount() {
  return (
    <DetailPage
      width="full"
      header={{
        title: "모의은행 K · 고객사 전체",
        meta: "통장 ****4097 → 고객사 A DB · 하루 두 번",
        badge: { tone: "success", label: "정상" },
      }}
      primaryAction={{
        label: "지금 수집",
        href: "/design/wire/connections/bank",
      }}
      secondaryActions={[
        { label: "멈추기", href: "/design/wire/connections/bank" },
        { label: "다시 연결", href: "/design/wire/connections/bank" },
      ]}
    >
      <Region
        name="연결 목록의 통장 줄(SC-6 표 안) — 곳 「모의은행 K」 · 브랜드 「고객사 전체」 · 가린 번호 · 상태 · 마지막 수집 · 다음 예정 · 줄 동작"
        basis="표 꼴 3/4(3/3곳) · 상태 칸 4/4(색 0/4 — 우리 상태 배지 체계를 씀) · 은행 이름 3/4 · 마지막 받은 시각 0 · 다시 연결 0(W6 · W8d 결론을 그대로) · 브랜드 「고객사 전체」(요구 SC-6.7)"
        lines={2}
      />
      <Region
        name="상세 탭 — 개요 · 수집 기록 · 설정(다른 곳과 같음)"
        basis="요구 SC-6.7 「연결 상세 · 멈추기 · 다시 연결 · 다시 받기는 다른 곳과 같음」 — W6 상세 · W8d"
        lines={4}
      />
    </DetailPage>
  )
}
