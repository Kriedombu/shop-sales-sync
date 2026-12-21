"use client"

// 와이어프레임 SC-11.3 이어 붙이기(W13d · 16장 · 9제품 · 한국 0) — 뜨는 꼴 가운데 서랍이 가장 많음(3/4 · 2/3곳) → 한 건 서랍 안에서 단계를 바꿈
// (28 Ramp: 상세 → 「← 이어 붙이기」 → 확인 뒤 상세로 · 따로 쪽 6/13 → 판정 W13-16)
// 판 안 위에서 아래(21 Reckon AH · 09 MYOB · 27 Ramp 같은 차례): 맞출 입금 요약(9/12) → 거르기(12/13 — 후보 바로 위) → 후보 표(10/13)
// → 고른 합계 · 남는 차액(아래 오른쪽 7/12 · 1차 7/8) → 단추(맨 아래 1차 5/8)
import { useState } from "react"
import { Drawer, Stack } from "kriedombu-ui"
import { FlatRegion } from "../../box"
import { WireReconView } from "../page"

export default function WireReconLink() {
  const [isOpen, setOpen] = useState(true)
  return (
    <>
      <WireReconView />
      <Drawer
        title="← 이어 붙이기"
        placement="right"
        size="panel"
        isOpen={isOpen}
        onOpenChange={setOpen}
        closeLabel="닫기"
      >
        <Stack>
          <FlatRegion
            name="맞출 입금 요약 상자 — 입금일 · 금액 · 입금자 표기(정산서에서 열면 정산서 요약)"
            basis="판 맨 위 9/12(1차 5/7) · 금액 9/9 · 날짜 7/9 · 표기 6/9 · 틀 있는 요약 한 줄(21 꼴)"
            lines={1}
          />
          <FlatRegion
            name="거르기 한 줄 — 검색(입금자 표기 · 금액 · 정산 기간) │ 날짜 범위 · 아래 회색 글 「같은 곳 · 지난 30일 · 짝 없는 정산서 · 금액 차 · 날짜 차 작은 차례」"
            basis="후보 바로 위 12/13 · 검색 제품 5/8 · 날짜 범위 3 · 금액 범위 0(넣지 않음) · 기본 범위 안내(01 · 28 꼴) · 범위 · 차례는 요구 SC-11.3"
            lines={1}
          />
          <FlatRegion
            name="후보 표 — 체크(머리 전체 고르기) · 지급 예정일 · 판매 곳 · 정산 기간 · 지급액(오른쪽) · 고른 줄 바탕색"
            basis="표 10/13(7/8곳) · 날짜 · 금액 · 참조 · 상대 10 · 10 · 8 · 6/10 · 금액 오른쪽 7/10 · 날짜 첫 열 1차 5/6 · 체크 9/13 · 바탕색 8/10 · 전체 고르기 8/13 · 여러 건 12/13"
            lines={6}
          />
          <FlatRegion
            name="합계 세 줄(아래 오른쪽) — 입금 금액 · 고른 합계(n건) · 남는 차액(굵게 · 0이면 ✓ 「금액이 맞습니다」)"
            basis="남는 차액 7/12(1차 7/8) · 고른 합계 5/12(제품 4/7 — 요구 · 21 세 줄 꼴) · 건수는 라벨 괄호(28) · 0 초록 3 · 검정 3(갈림 — ✓ + 글로 색에 기대지 않음) · 남았을 때 빨강 0"
            lines={3}
          />
          <FlatRegion
            name="차액이 남으면 단추 꺼짐 + 「남는 차액이 0이 되어야 이어 붙일 수 있습니다」 · 차액 옆 「+ 차이 처리」 → 처리 덩이(SC-11.2)"
            basis="막음: 그림 3장 갈림 · 출처 글 4곳 막음(→ 판정 W13-17) · 조정 입구 8/13(1차 7/8) → 새 조정 기능 대신 SC-11.2로 받음"
            lines={1}
          />
          <FlatRegion
            name="[취소 · 이어 붙이기] — 이어 붙이면 서랍이 한 건 상세로 돌아가 「이어진 입금」에 새 줄"
            basis="문구 Match 계열 9/13 · 채움 10/13 · 맨 아래 1차 5/8 · 확정 한 번(두 번 4/13 — 넣지 않음) · 처리 뒤 상세로(28)"
            lines={1}
          />
        </Stack>
      </Drawer>
    </>
  )
}
