// 와이어프레임 SC-3.1 기간 다시 수집 창(W8g ① · 6장) — 수집 로그 위 가운데 창
// 창 5/6 · 제목 = 동작 이름 6/6 · 시작 + 끝 두 칸 3/5 · 취소 왼쪽 · 실행 오른쪽 5/5 · 아래 오른쪽 4/6 · 주색(빨강 0/6)
import { Stack } from "kriedombu-ui"
import { FlatRegion } from "../../box"
import { WireDialog } from "../../dialog"
import WireCollect from "../page"

export default function WireRecollect() {
  return (
    <>
      <WireCollect />
      <WireDialog title="기간 다시 수집" submitLabel="다시 수집">
        <Stack>
          <FlatRegion
            name="곳(전체 · 고름) · 브랜드"
            basis="창 안 곳 고르기 0/6 — 요구(명세 SC-3) · 기간 칸 위(판정 W8-5)"
            lines={1}
          />
          <FlatRegion
            name="시작일 · 끝일 두 칸 나란히"
            basis="시작 + 끝 5/6 · 두 칸 3/5 · 31일까지 · 오늘까지(E21) — 틀리면 칸 아래 글"
            lines={1}
          />
          <FlatRegion
            name="넣을 작업 수"
            basis="실행될 양 미리 보기 2/6(과반 아님 · 멈춘 곳은 건너뜀 안내 — 결정 8-3 ①)"
            lines={1}
          />
        </Stack>
      </WireDialog>
    </>
  )
}
