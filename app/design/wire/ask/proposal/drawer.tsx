"use client"

// SC-2.4 — 질문 서랍(SC-2.1 · W8j) 답 아래 제안 카드 세로 쌓기. 카드 속 순서는 1차 Sellforte 21 꼴:
// 머리(매체 · 대상 이름 14/15) → 할 일 문장 → 지금 · 제안 두 줄(전후 6/9) + 차이 % → 근거 숫자(1차 7/8) · 기간 알약 · 기대 효과(1차 5/9)
// → 맨 아래 [승인(채움 · 왼쪽 7/8) │ 거절(테두리 · 빨강 0)] — 처리 뒤 단추 자리를 상태 배지로(17 Linear 꼴 · 얇음)
import { useState } from "react"
import { Drawer, Stack } from "kriedombu-ui"
import { FlatRegion } from "../../box"

export default function ProposalDrawer() {
  const [isOpen, setOpen] = useState(true)
  return (
    <Drawer
      title="질문하기"
      placement="right"
      size="panel"
      isOpen={isOpen}
      onOpenChange={setOpen}
      closeLabel="닫기"
    >
      <Stack>
        <FlatRegion
          name="모의 응답 띠 · 질문(오른쪽 말풍선) · 답 글 + 「제안 2건」"
          basis="SC-2.1(W8j) 그대로 · 대기 개수 1차 6/9 · 답 하나에 카드 셋까지(명세)"
          lines={2}
        />
        <FlatRegion
          name="카드 머리 — 매체 · 캠페인 이름(회색 ID) · 상태 배지"
          basis="대상 14/15 · 머리 맨 위(21 · 22) · 매체 1차 3/4 · 상태 배지 2/15(얇음 — 요구)"
          lines={1}
        />
        <FlatRegion
          name="할 일 문장 · 지금 일 예산 / 제안 일 예산 두 줄 + 차이 % 알약"
          basis="전후 6/9(1차 꾸밈 뺌 4/5) · 라벨 두 줄(21) · 차이 % 3/9 · 화살표 0(빈도와 다름 — 명세 「→」)"
          lines={2}
        />
        <FlatRegion
          name="근거 숫자 — 어제 광고비 · 앞 7일 평균 · 배수 · 「최근 7일 기준」 알약 · 기대 효과(초록)"
          basis="근거 10/14 · 1차 숫자 7/8 · 기간 3/14(요구) · 기대 효과 1차 5/9(요구 밖 — 협업 요청) · 자세히는 기록 상세(SC-10.1) 링크"
          lines={3}
        />
        <FlatRegion
          name="맨 아래 [승인 │ 거절] — 조회자는 단추 대신 「관리자만 할 수 있습니다」 · 처리 뒤 배지로"
          basis="그 자리 13/14 · 맨 아래 10/10 · 승인 왼쪽 7/8 · 채움 1차 5/7 · 거절 8/14(빨강 0) · 문구 Apply 5/13(요구대로 「승인」) · 권한 없음 0(요구)"
          lines={1}
        />
        <FlatRegion
          name="둘째 카드(세로 쌓기)"
          basis="여러 장 갈림 · 목록 꼴 4장 — 세로 쌓기"
          lines={2}
        />
        <FlatRegion
          name="맨 아래 고정 입력 칸 + 보내기"
          basis="SC-2.1(W8j 9/9)"
          lines={1}
        />
      </Stack>
    </Drawer>
  )
}
