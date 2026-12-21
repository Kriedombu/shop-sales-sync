"use client"

// SC-10.1 서랍 — 머리: 무엇(제목) 18/18 · 상태 배지(제목 옆 5) · × 맨 오른쪽 11/16
// 몸통: 세로 시간줄(위에서 아래 시간 순서 14/15 · 07 Customer.io 꼴) — 단계마다 이름 16/16 · 종류 아이콘 14/16 · 상태 11/16 ·
// 한 줄 결과 글(1차 3/5) · ▾ 제자리 펼침(1차 4/5) 안에 입력 → 출력(JSON 7/13 · 복사 8/13) · 오류는 그 단계 자리(5/6)
import { useState } from "react"
import { Drawer, Stack } from "kriedombu-ui"
import { FlatRegion } from "../../box"

export default function RunDrawer() {
  const [isOpen, setOpen] = useState(true)
  return (
    <Drawer
      title="광고비가 급증한 캠페인이 있나요?"
      placement="right"
      size="panel"
      isOpen={isOpen}
      onOpenChange={setOpen}
      closeLabel="닫기"
    >
      <Stack>
        <FlatRegion
          name="머리 요약 — 상태 배지 · 물은 사람 · 물은 시각 · 모드(모의 · 실제)"
          basis="제목 18/18 · 상태는 제목 옆 배지(5 — 과반 아님 · 요구) · 시각 16/20 · 모드 표시(명세 데모 상태)"
          lines={2}
        />
        <FlatRegion
          name="시간줄 ① 질문"
          basis="위에서 아래 시간 순서 14/15 · 단계 이름 16/16 · 종류 아이콘 14/16 · 상태 ✓ 원 5"
          lines={1}
        />
        <FlatRegion
          name="시간줄 ② 도구 — 지표 읽기 · 급증 찾기(▾ 펼침: 입력 표 → 출력 JSON + 복사)"
          basis="한 줄 결과 글 1차 3/5 · 제자리 펼침 1차 4/5 · 입력 보임 8/13 · JSON 7/13 · 복사 8/13 · 위아래 차례 3(32 Zapier 꼴)"
          lines={3}
        />
        <FlatRegion
          name="시간줄 ③ 제안 — 캠페인 · 지금 예산 → 제안 예산 · 근거 숫자 · 기간"
          basis="한 건 상세 안 전후 0/20(근거 없음) — 꼴은 SC-2.4 카드(W12a)와 같게"
          lines={2}
        />
        <FlatRegion
          name="시간줄 ④ 결정 — 「승인 — 이름 · 시각」(또는 거절 · 만료)"
          basis="사람 결정 0/20(근거 없음) · 가장 가까운 꼴 「… by 이름」(06 · 24 HubSpot) + 시각"
          lines={1}
        />
        <FlatRegion
          name="시간줄 ⑤ 실행 — 결과(바꿈 · 매체 오류 · 그사이 바뀜 · 결과 모름) · 매체 요청 ID + 복사"
          basis="오류는 그 단계 자리에 빨강 + 글 5/6 · 외부 요청 ID 3/20(얇음 — 요구) · 결과 모름이면 「결과 확인」(명세)"
          lines={2}
        />
      </Stack>
    </Drawer>
  )
}
