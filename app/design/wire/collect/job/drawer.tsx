"use client"

// SC-4 서랍 — 처음부터 열린 채(와이어프레임). 닫으면 SC-3 목록이 남는다
import { useState } from "react"
import { Drawer, Stack, TextLink } from "kriedombu-ui"
import { FlatRegion } from "../../box"

export default function JobDrawer() {
  const [isOpen, setOpen] = useState(true)
  return (
    <Drawer
      title="모의몰 O · 브랜드 A1 — 작업 상세"
      placement="right"
      size="panel"
      isOpen={isOpen}
      onOpenChange={setOpen}
      closeLabel="닫기"
    >
      <Stack>
        <FlatRegion
          name="상태 · 머리 동작"
          basis="상태 9/10(머리 맨 앞) · 다시 돌리기 · 취소(4/9 · REQ-43) · ID 복사(REQ-41)"
          lines={1}
        />
        <FlatRegion
          name="머리 요약(정의 목록)"
          basis="6/10 · 시작 10/10 · 실행 ID 6/10 · 소요 6/10 · 종료 · 시도 · 다음 재시도 · 임대 번호(명세)"
          lines={4}
        />
        <FlatRegion
          name="오류 · 해결 안내"
          basis="오류 상자 2/2(근거 약함) · 해결 안내 0/2 · REQ-36"
          lines={2}
        />
        <FlatRegion
          name="단계별 진행"
          basis="4/9(넓힌 표본 3/3) · REQ-38 — 인증 → 가져오기 → 정리 · 집계"
          lines={2}
        />
        <FlatRegion
          name="재개 지점"
          basis="3/8 · 명세 「다음 실행은 여기서 시작합니다」"
          lines={1}
        />
        <FlatRegion
          name="페이지별 결과 표"
          basis="개체(표)별 결과 5/8 — 이름 · 성공 건수 · 실패 건수 · 시각"
          lines={3}
        />
        <TextLink href="/design/wire/collect">
          사건 줄 전체 보기(페이지 — 추적 칸 9개 · T-42)
        </TextLink>
      </Stack>
    </Drawer>
  )
}
