// 와이어프레임 SC-7 비용 · 목표(원형 W7 — 비용 9장 · 목표 10장)
// 위에서 아래: 제목 줄(비용 8/8) → 조회자 문구(요구 · 0/9) → 손익분기(요구 REQ-32 · 근거 없음)
// → 종류마다 탭(종류마다 따로 화면 5/6 · 제품 4/5 — 한 주소 안에서 탭으로 · 판정 W7-1)
// → 비용 탭: 거르기 · 검색 한 줄(5/7 · 오른쪽 끝 일괄 가져오기 4/7) → 표(7/9 · 대상 첫 열 6/6 · 값 맨 오른쪽 4/7 · 단위는 값 칸 안)
//   → 그 자리에서 고침(5/6) · 추가 단추 없음(7/9) → 바뀐 내역(요구 · 1/9) → 아래 고정 띠 저장 일괄(5/6 · 자리 갈림)
// → 목표 탭: 넣은 목표 표(요구 · 3/10) → 한 목표 양식(6/10 · 제목 → 대상 → 기간 → 값 → 진도 → 저장 아래)
import { OverviewPage, Tabs } from "kriedombu-ui"
import { Region } from "../box"

export type CostsTab = "commission" | "cogs" | "shipping" | "targets"

function CostTab({ kind, target }: { kind: string; target: string }) {
  return (
    <>
      <Region
        name="거르기 · 검색 한 줄"
        basis={`검색 5/7(왼쪽 4/5) · 거르기 5/7(한 줄 4/5) — ${target}로 거름 · 오른쪽 끝 일괄 가져오기 4/7(판정 W7-2)`}
        lines={1}
      />
      <Region
        name={`${kind} 표 — 그 자리에서 고침`}
        basis={`표 7/9 · 열: ${target}(첫 열 6/6) · 적용 시작일(요구 REQ-18 · 2/9 · 자리 갈림) · 지금 값(맨 오른쪽 4/7 · 단위는 칸 안 — ₩ 앞 7/8 · % 뒤 3/3 · 단위 열 0) · 고침은 창 없이 칸에서 5/6 · 추가 단추 없음 — 줄은 ${target}에서 미리 깔림 7/9`}
        lines={4}
      />
      <Region
        name="바뀐 내역(최근 것부터 20줄씩)"
        basis="요구(SC-7 상태 「많음」) · 같은 대상의 날짜별 줄 1/9 — 꼴 판정 W7-3 · 열: 적용 시작일 · 값 · 바꾼 사람 · 바꾼 시각"
        lines={3}
      />
      <Region
        name="아래 고정 띠 — 저장(오른쪽 · 바꾼 것이 없으면 비활성)"
        basis="쪽 하나에 저장 하나로 일괄 5/6 · 자리 갈림(아래 고정 띠 오른쪽 2 · 제목 줄 1 · 표 위 1 · 표 아래 1) · 비활성 4/6 · 성공 「저장했습니다. YYYY-MM-DD부터 적용합니다.」(요구)"
        lines={1}
      />
    </>
  )
}

/** 목표 탭이 열린 그림은 costs/targets(같은 화면 · 첫 탭만 다름) */
export function WireCostsView({ tab = "commission" }: { tab?: CostsTab }) {
  return (
    <OverviewPage
      width="full"
      header={{
        title: "비용 · 목표",
        description:
          "제목 줄 — 비용 8/8 · 쪽 설명 글 2/8(과반 아님 · 넣지 않음)",
      }}
    >
      <Region
        name="조회자 문구 — 「관리자만 할 수 있습니다」 · 입력 · 저장 비활성"
        basis="요구(SC-7 상태 「권한 없음」) · 조회자 보기 전용 0/9(근거 없음)"
        lines={1}
      />
      <Region
        name="손익분기 광고 대비 매출 — 브랜드마다"
        basis="요구 REQ-32(넣은 원가율 · 수수료율로 계산) · 빈도 근거 없음"
        lines={1}
      />
      <Tabs
        label="비용 · 목표 종류"
        variant="underline"
        defaultSelectedKey={tab}
        items={[
          {
            id: "commission",
            label: "판매 수수료",
            content: <CostTab kind="판매 수수료율" target="판매 곳" />,
          },
          {
            id: "cogs",
            label: "원가",
            content: <CostTab kind="원가율" target="브랜드" />,
          },
          {
            id: "shipping",
            label: "배송비",
            content: <CostTab kind="주문당 배송비" target="브랜드" />,
          },
          {
            id: "targets",
            label: "목표",
            content: (
              <>
                <Region
                  name="넣은 목표 표 — 브랜드 × 달 · 매출 · 광고비 · 광고 대비 매출 · 진도"
                  basis="요구 REQ-31(SC-7 상태 「목표 표」) · 목표 목록 · 기간 줄 표 3/10 · 격자(기간 × 지표) 0/10 — 꼴 판정 W7-4"
                  lines={4}
                />
                <Region
                  name="목표 넣기 양식 — 브랜드 → 달 → 매출 · 광고비 · 광고 대비 매출 → 진도 → 저장(아래)"
                  basis="한 목표 양식 6/10(배경 틀 둘을 빼면 4/8) · 양식 제목 6/7 · 기간 5/7 · 값 6/7 · 진도 함께 6/10(실적 / 목표 숫자 5/10) · 저장 아래 5/6 · 대상 칸 3/7 · 지표 여럿 한 양식 0/7(요구로 넣음) · 이름 칸 4/7(넣지 않음 — 판정 W7-4) · 담는 곳 판정 W7-5"
                  lines={5}
                />
              </>
            ),
          },
        ]}
      />
    </OverviewPage>
  )
}
