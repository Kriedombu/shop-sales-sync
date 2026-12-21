"use client"

// 와이어프레임 SC-11.2 처리(W13c · 19장 · 11제품) — 따로 뜨는 창 없이 그 건의 자리에서 닫는 제자리 꼴(9/12 · 7/9곳 · 1차 6/8 · 한국 2/2)
// → 한 건 서랍(SC-11.1)의 「처리」를 누르면 서랍 안에서 펼쳐지는 처리 덩이(06 Odoo 탭 · 16 ONESOURCE 패널 꼴 → 판정 W13-13 「가운데 창」)
// 덩이 차례(05 Odoo): 머리(동작 이름 6/8) → 대상 금액(11/11) · 차액(5/11 — 요구) → 까닭 드롭다운(7/12 · 라디오 · 칩 0) → 메모 한 줄(8/12 · 까닭 아래)
// → [취소 · 처리함](취소 짝 8/10 · 채움 7/10 · 빨강 0 · 덩이 아래 7/10 · 확인 오른쪽 4 대 4 갈림 → 판정 W13-14)
import { useState } from "react"
import { Drawer, Stack } from "kriedombu-ui"
import { FlatRegion } from "../../box"
import { WireReconView } from "../page"

export default function WireReconResolve() {
  const [isOpen, setOpen] = useState(true)
  return (
    <>
      <WireReconView />
      <Drawer
        title="모의몰 P · 브랜드 A1 · 12-01 ~ 12-15"
        placement="right"
        size="panel"
        isOpen={isOpen}
        onOpenChange={setOpen}
        closeLabel="닫기"
      >
        <Stack>
          <FlatRegion
            name="머리 요약 · 정산서 · 이어진 입금 · 차이(SC-11.1 그대로 — 덩이 위로 밀림)"
            basis="제자리 처리 — 대상 줄 · 금액을 잃지 않음(9/12)"
            lines={3}
          />
          <FlatRegion
            name="처리 덩이 머리 「안 맞는 건 처리」 — 대상 금액 · 차액(검정 글 · 부호 −)"
            basis="제목 = 동작 이름 6/8 · 대상 금액 11/11 · 차액 5/11(과반 아님 — 요구 · 05 「Payment Difference」 꼴 · 색 0/5)"
            lines={2}
          />
          <FlatRegion
            name="까닭 * — 드롭다운(수수료 조정 · 환불 차감 · 보류금 · 은행 수수료 · 기타)"
            basis="고르는 칸 7/12(1차 6/8) · 드롭다운 · 콤보 4/7(추정 포함 6/7) · 라벨 왼쪽 · 칸 오른쪽(02 · 05 · 21) · 목록 펼친 그림 1(20) — 까닭 다섯은 요구 SC-11.2"
            lines={1}
          />
          <FlatRegion
            name="메모 * — 한 줄 칸(1 – 200자) · 글자 수 「0 / 200」"
            basis="메모 8/12(1차 4/8 갈림) · 한 줄 6/8 · 까닭 바로 아래(05 · 21) · 필수 표시 0 · 글자 수 0 — 명세가 필수(1 – 200자)라 넣음(빈도와 다름)"
            lines={1}
          />
          <FlatRegion
            name="[취소 · 처리함] — 처리하면 덩이를 닫고 상태 배지 「처리함」 · 목록에서 빠져 「처리함」 탭으로"
            basis="취소 짝 8/10 · 채움 7/10 · 빨강 0 · 문구 동작 이름 6/10(한국 「저장」 2/2 → 판정 W13-15) · 처리 뒤 목록에서 빠짐 5/7 · 끝 탭 3/3 · 처리 뒤 확인 창 1/12(넣지 않음)"
            lines={1}
          />
        </Stack>
      </Drawer>
    </>
  )
}
