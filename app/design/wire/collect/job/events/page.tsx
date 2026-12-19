// 와이어프레임 SC-4.1 사건 줄 전체 페이지(W8e · 9장)
// 머리: 대상 요약 4/6(이름 · 상태 4/4 · 오른쪽 동작 4/4) → 거르기 표 위 왼쪽 5/8 → 표(시각 앞 6/8 · 종류 열 5/8 · 수준 7/8)
// 시각 절대 7/9 · 초까지 6/9 · 오래된 것이 위(한 실행 로그 3/3) · 줄 펼침 ▸ 5/9 · 50줄씩(명세)
import { DetailPage } from "kriedombu-ui"
import { Region } from "../../../box"

export default function WireEvents() {
  return (
    <DetailPage
      width="full"
      header={{
        title: "사건 줄 — 모의몰 O · 브랜드 A1",
        meta: "기간 12-15 - 12-17 · 시도 2 · 임대 번호 3",
        badge: { tone: "danger", label: "끝내 실패" },
      }}
      primaryAction={{
        label: "다시 돌리기",
        href: "/design/wire/collect/job/events",
      }}
      secondaryActions={[
        { label: "ID 복사(REQ-41)", href: "/design/wire/collect/job/events" },
        { label: "내려받기(REQ-21)", href: "/design/wire/collect/job/events" },
      ]}
    >
      <Region
        name="거르기 한 줄 — 검색(요청 ID · 작업 ID) · 사건 종류 · 오류 유형"
        basis="표 위 왼쪽 5/8 · 검색 4/8 반 · 종류 4/8 반(드롭다운 3)"
        lines={1}
      />
      <Region
        name="사건 표 — 발생 시각 · 사건 · 요청 ID · 고객사 ID · 작업 ID · 임대 번호 · 오류 유형 · 재시도 · 복구 시각"
        basis="시각 앞 두 열 6/8 · 종류 열 5/8 · 수준 아이콘 + 색 글 7/8 · 추적 칸 아홉(명세 · T-42) · 줄 왼쪽 ▸ 펼침 5/9 · 오래된 것이 위 3/3"
        lines={8}
      />
      <Region
        name="쪽 넘김(50줄씩)"
        basis="명세 「많음」 · 쪽 넘김 1/3(얇음)"
        lines={1}
      />
    </DetailPage>
  )
}
