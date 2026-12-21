"use client"

// SC-11.1 대조 한 건 서랍(W13b · 15장 · 10제품) — 목록을 떠나지 않는 꼴(1차 6/9) 가운데 오른쪽 서랍(명세 · 낱꼴 1/11 → 판정 W13-9)
// 머리: 곳 · 브랜드 · 정산 기간(7/12) · 지급액(7/12) · 상태 배지(5/12 — 요구) · ×(9/13)
// 몸통(탭 없이 절을 세로로 — 정산 보고서 4/4 · 판정 W13-10): 정산서 요약(세로 라벨-값 · 17 · 12 꼴) → 이어진 입금 → 차이(맨 아래 4/7 · 0 초록 · ≠0 빨강)
// → 후보 입금(상세 안 8/14 · 표 5/6) → 정산서 줄 견줌(근거 0 — 요구) → 수수료 견줌(요구) → 건 기록(3/12 — 요구) → 아래 고정 단추 줄(아래 3/3 — 서랍 꼴)
import { useState } from "react"
import { Drawer, Stack } from "kriedombu-ui"
import { FlatRegion } from "../../box"

export function CaseBody({ actions = true }: { actions?: boolean }) {
  return (
    <Stack>
      <FlatRegion
        name="머리 요약 — 판매 곳(로고 + 이름) · 브랜드 · 정산 기간 「A ~ B」 · 지급액 · 상태 배지(제목 바로 옆)"
        basis="날짜 · 기간 7/12(1차 7/10) · 금액 7/12 · 상태 5/12(요구 · 알약 4/5 · 제목 옆 18 · 24 꼴) · 상대 5/12(요구 — 24 「로고 + 이름」)"
        lines={2}
      />
      <FlatRegion
        name="정산서 — 판매액 → − 수수료 → − 공제 → 지급액(굵게 · 맨 끝) → 지급 예정일 · 판(정정되면 n판)"
        basis="판매액 · 환불 · 지급액 각 3/4 · 수수료 · 공제 2/4(제품 과반) · 지급액 굵게 맨 끝 · 세로 라벨-값(17 한국 판매 채널 · 12 Adyen — 가로 칸 3/4와 갈림 → 판정 W13-11) · 빼는 값 「-」 부호 · 지급 예정일 2/4(얇음 — 요구)"
        lines={5}
      />
      <FlatRegion
        name="이어진 입금 — 줄마다 입금일 · 금액 · 입금자 표기 · 거래 ID · 사람 짝이면 줄 끝 「떼기」 · 없으면 「이어진 입금이 없습니다」"
        basis="따로 자리 5/12(갈림 — 요약 바로 아래 절 24 Synder · 10 Odoo 꼴) · 떼기 10 🗑(얇음 1장 — 요구) · 빈 상태 18 「No Entries」(넓힌 1장)"
        lines={2}
      />
      <FlatRegion
        name="차이 합계 줄 — 「차이」 금액(굵게 · 0 초록 · ≠0 빨강) · 그 아래 날짜 차 「지급 예정일보다 n영업일 늦음」"
        basis="차이 보임 7/13(1차 6/11 — 제품 반) · 맨 아래 4/7 · 라벨 왼쪽 값 오른쪽(08 · 31 · 19) · 0 초록 ≠0 빨강(08 · 31) · 날짜 차 0(근거 없음 — 요구)"
        lines={2}
      />
      <FlatRegion
        name="후보 입금(안 맞음 · 짝 없음일 때만) — 표 날짜 · 금액 · 표기 · 참조, 금액 차 · 날짜 차 작은 차례 위 3건 · 「이어 붙이기」 → SC-11.3"
        basis="상세 안 8/14(1차 7/11) · 표 5/6 · 날짜 · 금액 · 참조 각 5/6 · 추천 순서 3/6(31 「Suggestions」) · 거르기는 SC-11.3 몫(서랍 안 4/6 과반이나 → 판정 W13-12)"
        lines={3}
      />
      <FlatRegion
        name="정산서 줄 견줌 — 「다른 줄 n개」 머리 + 표(주문 ID · 정산서 금액 · 우리 금액 · 차이 — 숫자 오른쪽) · 기본은 다른 줄만"
        basis="주문 줄 표 · 다름 표시 0(근거 없음 — 요구 SC-11.1) · 꼴은 Adyen 펼친 칸 하위 표(12 · 13)"
        lines={3}
      />
      <FlatRegion
        name="수수료 견줌 — 정산서 수수료 · 넣은 수수료율로 셈한 값 · 차이"
        basis="근거 없음(요구 SC-11.1 · T-95) — 정산서 요약과 같은 라벨-값 꼴"
        lines={2}
      />
      <FlatRegion
        name="건 기록 — 시각 · 누가(사람 · 서버) · 무엇(맞음 · 처리함 · 되돌림 · 이어 붙임 · 뗌 · 정정으로 다시 열림)"
        basis="처리 기록 3/12(얇음 · 탭 10 · 링크 24 대신 절 — 판정 W13-10과 같은 까닭) · 시간줄 꼴 0 · 요구 recon_event"
        lines={3}
      />
      {actions ? (
        <FlatRegion
          name="아래 고정 단추 줄 — 상태마다 주 단추 하나(처리 · 되돌리기 · 이어 붙이기 · 떼기) + 닫기 · 조회자는 「관리자만 할 수 있습니다」"
          basis="단추 상세 안 9/14 · 서랍이면 아래 3/3 · 주 단추 채움 6/9 · 권한 없음 표시 0(요구 · 역할 규칙)"
          lines={1}
        />
      ) : null}
    </Stack>
  )
}

export default function CaseDrawer({
  children,
}: {
  children?: React.ReactNode
}) {
  const [isOpen, setOpen] = useState(true)
  return (
    <Drawer
      title="모의몰 P · 브랜드 A1 · 12-01 ~ 12-15"
      placement="right"
      size="panel"
      isOpen={isOpen}
      onOpenChange={setOpen}
      closeLabel="닫기"
    >
      {children ?? <CaseBody />}
    </Drawer>
  )
}
