// 카드(FocusPage 서피스) 안이라 패널이 아닌 FlatRegion
// 와이어프레임 SC-1.1 초대 받기(W8l · 14장) — 앱 껍데기 없음 12/12 · 가운데 카드 9/12 · 로고 카드 위 가운데 6 · 카드 폭 단추 6/9
import { FocusPage, PlainFrame } from "kriedombu-ui"
import { FlatRegion } from "../box"

export default function WireInvite() {
  return (
    <PlainFrame>
      <FocusPage
        header={{
          title: "초대 받기",
          description: "가운데 카드 하나(로그인과 같은 꼴 — 결정 D-024)",
        }}
      >
        <FlatRegion
          name="로고 · 앱 이름(카드 위 가운데)"
          basis="6장 · 4제품"
          lines={1}
        />
        <FlatRegion
          name="초대 정보 — 고객사(굵게) · 내 이름 · 역할 배지"
          basis="조직 이름 4/7 · 역할 1/7(얇음 — 명세)"
          lines={2}
        />
        <FlatRegion
          name="「들어가기」(카드 폭)"
          basis="카드 폭 6/9 · 거절 단추 판정 W8-2"
          lines={1}
        />
        <FlatRegion
          name="작은 글 — 체험 데모 고지 · 만료 7일"
          basis="단추 아래 작은 글 5/7 · 만료 표시 0/12(요구 E27)"
          lines={1}
        />
        <FlatRegion
          name="쓸 수 없는 링크일 때 — 같은 카드 안 한 문장 + 「관리자에게 새 링크를 받으세요」 + 로그인으로"
          basis="2/2(표본 작음) · 명세 E27"
          lines={2}
        />
      </FocusPage>
    </PlainFrame>
  )
}
