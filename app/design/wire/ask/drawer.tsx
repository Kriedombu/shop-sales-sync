"use client"

// SC-2.1 서랍 — 머리: 제목 6/7 · × 7/7 · 새 대화 5/7 / 몸통: 질문 오른쪽 말풍선 6/10 · 답 본문 폭 15/15 / 맨 아래 고정 입력 9/9
import { useState } from "react"
import { Drawer, Stack } from "kriedombu-ui"
import { FlatRegion } from "../box"

export default function AskDrawer() {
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
          name="「새 대화」(× 왼쪽)"
          basis="5/7 · 피드백 · 기록은 판정 W8-3"
          lines={1}
        />
        <FlatRegion name="질문(오른쪽 말풍선)" basis="6/10 · 5/9" lines={1} />
        <FlatRegion
          name="답 — 지표 이름 · 숫자 글머리표 · 기간을 밝힘 · 비교가 둘 이상이면 작은 표"
          basis="지표 15/15 · 숫자 10/15 · 기간 11/15 · 표 3/15 · REQ-19"
          lines={5}
        />
        <FlatRegion
          name="쓴 지표 · 기간 · 조건(접힌 목록)"
          basis="과정 표시 8/13 · 쓴 조건 6/15 · 요구 REQ-19"
          lines={1}
        />
        <FlatRegion
          name="빈: 제안 질문 카드"
          basis="1(얇음) · 명세 빈 상태"
          lines={2}
        />
        <FlatRegion
          name="맨 아래 고정 입력 칸 + 보내기"
          basis="9/9 · 보내기 5/9"
          lines={1}
        />
      </Stack>
    </Drawer>
  )
}
