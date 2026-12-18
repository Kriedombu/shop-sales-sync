// 와이어프레임 SC-3 수집 로그(원형 W3 실행 기록 목록 · 1차 표본 11장)
// 위에서 아래: 제목 줄(6/6 · 오른쪽 동작 3/4) → 머리 정보(판정 갈림 W3-1) → 경고 띠(명세) → 시간축 그림(1/7 · REQ-39)
// → 목록 구역(구역 제목 6/8 · 거르기 표 바로 위 한 줄 9/11 · 실행 표 7/10 · 상태 글자 + 색 8/8) → 확인 필요 목록(명세)
import { ListPage } from "kriedombu-ui"
import { Region } from "../box"

export default function WireCollect() {
  return (
    <ListPage
      width="full"
      header={{
        title: "수집 로그",
        description:
          "다음 예약 18:00 무렵 · 하루 두 번(REQ-35) — 머리 정보는 판정 W3-1",
      }}
      primaryAction={{ label: "지금 수집", href: "/design/wire/collect" }}
      secondaryActions={[
        { label: "기간 다시 수집", href: "/design/wire/collect" },
        { label: "처음부터 다시 받기(REQ-42)", href: "/design/wire/collect" },
        { label: "내려받기(REQ-21)", href: "/design/wire/collect" },
      ]}
    >
      <Region
        name="경고 띠"
        basis="명세 「성공 + 경고」 — 재시도 대기 · 끝내 실패 · 일부만 성공(REQ-44)"
        lines={1}
      />
      <Region
        name="시간축 그림(최근 실행 상태 띠)"
        basis="W3 1/7(과반 아님) · W6 상세 6/8 · REQ-39 — 목록 위"
        lines={6}
      />
      <Region
        name="실행 — 거르기 한 줄"
        basis="구역 제목 6/8 · 거르기 표 바로 위 · 왼쪽부터 9/11 · 계기 · 상태 · 기간 · ID 검색 · 사람 행동(REQ-46)"
        lines={1}
      />
      <Region
        name="실행 표"
        basis="7/10 · 열: 시작 9/9 · 계기(4/8 · 명세) · 작업 수 · 가져온 · 새로 · 중복(처리 건수 5/7) · 재시도 · 소요 8/9 · 상태 10/10(맨 오른쪽 3/5) · ID 복사(REQ-41) · 쪽 넘김 20줄(A3)"
        lines={6}
      />
      <Region
        name="확인 필요 목록"
        basis="명세(판 충돌 줄) · 「확인함」(REQ-46)"
        lines={3}
      />
    </ListPage>
  )
}
