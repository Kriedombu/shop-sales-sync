// 와이어프레임 SC-2 통합 매출(원형 W2 개요 대시보드 · 출시 화면 11장 + 좁은 화면 1장)
// 위에서 아래: 제목 줄(+ 오른쪽 동작 4/6) → 기간 · 비교 · 거르기 한 줄(7/8 · 8/9 · 6/10) → 경고 띠(4/8 · 명세)
// → 지표 칸 줄(9/9 · 한 줄 4칸이 최다 · 증감 배지 8/9) → 추이 그래프 + 옆 칸(그래프 지표 칸 아래 6/8 · 큰 쪽 57-74%)
// → 나눠 본 표(8/9 · 아래쪽 5/8) → 기준 각주(명세)
import { OverviewPage, Split, StatTiles } from "kriedombu-ui"
import { Region } from "./box"

const ROW1 = ["매출", "광고비", "광고 대비 매출", "간이 손익"]
const ROW2 = ["순이익", "공헌이익", "손익분기 광고 대비 매출", "목표 대비"]

export default function WireSales() {
  return (
    <OverviewPage
      width="full"
      header={{
        title: "통합 매출",
        description: "제목 줄 — W2 7/9 · 오른쪽 동작 4/6",
      }}
      secondaryActions={[
        { label: "내보내기(REQ-21)", href: "/design/wire" },
        { label: "질문하기(REQ-19 · 옆 서랍)", href: "/design/wire" },
      ]}
    >
      <Region
        name="기간 · 비교 기간 · 거르기 한 줄"
        basis="기간 7/8 · 비교 8/9(붙음 5/8) · 거르기 6/10 · 위치는 3 대 3으로 갈림(판정 W2-1) · 브랜드 · 묶음 단위(REQ-22) · 부가세(REQ-32)"
        lines={1}
      />
      <Region
        name="경고 띠"
        basis="4/8(경계) · 명세 「성공 + 경고」 · 끝내 실패 · 확인 필요 · 오래된 수집"
        lines={1}
      />
      <StatTiles
        label="지표 칸 줄 1 — W2 9/9 · 한 줄 4칸 최다 4/9 · 증감 배지 8/9"
        tiles={ROW1.map((l) => ({
          id: l,
          label: l,
          value: "000,000,000원",
          hint: "▲ 0.0% 비교 기간 대비",
        }))}
      />
      <StatTiles
        label="지표 칸 줄 2 — 판정 D-014(REQ-18 · REQ-31 · REQ-32) · 칸 고르기(REQ-24)"
        tiles={ROW2.map((l) => ({
          id: l,
          label: l,
          value: "000,000,000원",
          hint: "▲ 0.0%",
        }))}
      />
      <Split>
        <Region
          name="추이 그래프(비교 기간 겹침)"
          basis="지표 칸 아래 6/8 · 칸 나눔 큰 쪽 4/8(57-74%) · REQ-17 겹쳐 그림"
          lines={6}
        />
        <Region
          name="수집 상태 · 반영 기준 날짜"
          basis="데이터 반영 시각 4/9 · 명세 수집 상태 요약 · REQ-30"
          lines={4}
        />
      </Split>
      <Region
        name="채널별 표"
        basis="나눠 본 칸 8/9 · 표 꼴 5/8 · 반영 기준 날짜 칸(REQ-30)"
        lines={4}
      />
      <Region
        name="매체별 표"
        basis="나눠 본 칸 8/9 · 매체 보고 광고 대비 매출 칸(REQ-29)"
        lines={2}
      />
      <Region name="상품별 표" basis="나눠 본 칸(상품) · REQ-20" lines={4} />
      <Region
        name="일 · 주 · 월 표"
        basis="명세 일별 표 · REQ-22 · 표는 전체 폭(3-C 측정 — 두 칸이면 열이 가려짐)"
        lines={4}
      />
      <Region
        name="기준 각주"
        basis="명세(바꿀 수 없는 기준 · 취소 반영 REQ-26 · 지표 정의 REQ-32)"
        lines={2}
      />
    </OverviewPage>
  )
}
