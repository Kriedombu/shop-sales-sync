// 와이어프레임 SH-1 · SC-8.1 알림함(W8a · 14장) — 지금 부품으로 근사한 꼴: 옆 메뉴 「알림」 → 알림 쪽(따로 쪽 6/9)
// 빈도 꼴(머리말 종 7/9 + 판)은 AdminFrame에 자리가 없어 디자인 시스템에 요청(판정 W8-1 · 결정 D-027)
import { ListPage } from "kriedombu-ui"
import { Region } from "../box"

export default function WireAlerts() {
  return (
    <ListPage
      width="full"
      header={{
        title: "알림 3",
        description: "안 읽은 수는 제목 · 메뉴 이름 글로(배지 자리 없음)",
      }}
      primaryAction={{ label: "모두 읽음", href: "/design/wire/alerts" }}
      secondaryActions={[
        { label: "알림 설정(관리자만)", href: "/design/wire/notifications" },
      ]}
    >
      <Region
        name="알림 줄 — 안 읽음 점(왼쪽) · 종류 아이콘 · 굵은 제목(대상 이름) · 회색 본문 한 줄 · 언제"
        basis="두 층 7/8 · 대상 6/8 · 상대 시각 5/7 · 점 4/5(왼쪽 3/4) · 종류 표시 5/8 · 누르면 그 작업 · 연결로 + 읽음(출처 글 6 · 명세)"
        lines={8}
      />
      <Region
        name="더 보기(50개 넘으면) · 빈: 「새 알림이 없습니다」"
        basis="모두 보기 0/1 · 빈 0 — 근거 없음 · 명세"
        lines={1}
      />
    </ListPage>
  )
}
