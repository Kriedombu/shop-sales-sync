// 와이어프레임 SC-8.2 모의 수신함(W8i · 18장) — 앱 껍데기 없음(바깥 서비스 흉내 · 명세)
// 왼쪽 목록 + 오른쪽 상세((가) 3/5 — 판정 W8-15) · 시각 11/13(오른쪽 끝 5/11) · 종류 9/13 · 본문 11/11 · 메타 6/7 · 새로 고침 8/13
import { ListDetailPage, PlainFrame } from "kriedombu-ui"
import { Region } from "../box"

export default function WireMockInbox() {
  return (
    // 페이지 템플릿은 셸 안에(kriedombu-ui 위치 규칙) — 메뉴 없는 바깥 서비스 흉내라 PlainFrame
    <PlainFrame>
      <ListDetailPage
        header={{
          title: "모의 수신함",
          description:
            "주소 + 복사(0/13 — 근거 없음) · 오른쪽 새로 고침(오른쪽 3)",
        }}
        list={{
          label: "받은 웹훅",
          children: (
            <Region
              name="받은 웹훅 목록 — 종류 · 제목 · 받은 시각(오른쪽 끝 · 초까지) · 최근 50개"
              basis="시각 11/13 · 종류 9/13 · 오른쪽 끝 5/11 · 명세 · 빈: 「받은 웹훅이 없습니다」"
              lines={8}
            />
          ),
        }}
        detail={{
          label: "고른 웹훅",
          children: (
            <>
              <Region
                name="메타 — 받은 시각 · 키"
                basis="머리 메타 6/7(키-값 4/7)"
                lines={2}
              />
              <Region
                name="머리글(Idempotency-Key 포함)"
                basis="머리글 3/11(얇음) · 쌓음 꼴(09) · 명세"
                lines={3}
              />
              <Region
                name="본문 JSON(색칠)"
                basis="본문 11/11 · 색칠 7/11"
                lines={6}
              />
            </>
          ),
        }}
      />
    </PlainFrame>
  )
}
