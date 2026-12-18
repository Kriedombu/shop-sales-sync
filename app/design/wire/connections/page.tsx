// 와이어프레임 SC-6 연결 목록(원형 W6 목록 · 9장)
// 위에서 아래: 제목 줄(6/8 · 오른쪽 위 「연결 추가」 5/8) → 검색 + 거르기 한 줄(9/9 · 8/9 · 한 줄 5/8 · 검색 왼쪽 5/9)
// → 표(7/9 · 열: 선택 5/9 · 이름 9/9 · 소스 아이콘 6/9 · 목적지 5/9 · 상태 8/9 · 마지막 동기화 6/9 · 줄 동작 5/9 맨 오른쪽)
import { ListPage } from "kriedombu-ui"
import { Region } from "../box"

export default function WireConnections() {
  return (
    <ListPage
      width="full"
      header={{ title: "연결", description: "제목 줄 — W6 목록 6/8" }}
      primaryAction={{
        label: "연결 추가",
        href: "/design/wire/connections",
      }}
      secondaryActions={[
        { label: "파일 올리기(REQ-27)", href: "/design/wire/connections" },
      ]}
    >
      <Region
        name="검색 · 거르기 한 줄"
        basis="검색 9/9(왼쪽 5/9) · 거르기 8/9 · 한 줄 5/8 · 정렬은 열 머리 6/9 — 상태 · 브랜드 · 곳 종류"
        lines={1}
      />
      <Region
        name="연결 표"
        basis="표 7/9 · 열: 선택 · 곳 이름 · 소스 아이콘 · 브랜드(목적지 5/9 자리) · 상태 8/9 · 마지막 수집 6/9 · 반영 기준 날짜(REQ-30) · 다음 예정(3/9 · REQ-35) · 줄 동작 5/9(멈추기 REQ-34 · 다시 연결)"
        lines={7}
      />
    </ListPage>
  )
}
