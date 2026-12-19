// 와이어프레임 SC-8 알림 · 보고 설정(W8b · 13장)
// 설정 안 4/7 · 메뉴 항목 3/4 · 제목 5/5 · 절 쌓음(갈림 3 대 3 — 탭 둘은 대상 상세라 뜻이 다름) · 종류 줄 7/7 · 스위치 오른쪽 3/3 · 바로 반영 4/5
import { FormPage } from "kriedombu-ui"
import { Region } from "../box"

export default function WireNotifications() {
  return (
    <FormPage
      layout="one"
      header={{
        title: "알림 · 보고",
        description:
          "수집 문제 · 이상 지표 · 정기 보고를 어디로 받을지 정합니다",
      }}
    >
      <Region
        name="받는 곳 — 앱 안 알림함(늘 켜짐) · 웹훅(스위치 → 그 자리 펼침: 모의 수신함 만들기 · 주소 · 수신함 열기 · 보내지 못한 알림 N건)"
        basis="받을 곳 줄 3/5 · 아이콘 3/3 · 상태 3/3 · 줄 안 펼침 1(판정 W8-13) · 웹훅 4/10(요구 REQ-33 · E35)"
        lines={4}
      />
      <Region
        name="알림 종류 — 끝내 실패 · 저절로 멈춤(이름 · 설명 · 오른쪽 스위치)"
        basis="종류 줄 7/7 · 하나 켜고 끄기 6/7 · 설명 4/7 · 스위치 오른쪽 3/3 · 바로 반영 4/5 · REQ-33 · REQ-40"
        lines={3}
      />
      <Region
        name="이상 감지 — 스위치 + 「[매출 ▾]이 앞 7일 평균보다 [30]% 넘게 바뀌면 알림」 + 저장"
        basis="근거 없음(기준 꼴 셋이 다 다름 · ±% 0) · 문장 꼴(판정 W8-14) · REQ-28"
        lines={2}
      />
      <Region
        name="정기 보고 — 일간 · 주간(월요일) 줄마다 스위치 + 시각 + 저장"
        basis="켜는 칸 2 · 빈도 · 시각 0(근거 없음) · REQ-23 · 받는 곳은 위 절"
        lines={2}
      />
    </FormPage>
  )
}
