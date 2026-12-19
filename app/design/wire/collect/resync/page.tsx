// 와이어프레임 SC-3.2 처음부터 다시 받기 창(W8g ② · 2장 1제품 — 얇음)
// 가운데 창 2/2 · 질문형 제목 + 대상 2/2 · 무엇이 일어나는지 문단 2/2 · 아래 오른쪽 · 실행 문구는 동작 이름 2/2 · 색은 판정 W8-6
import { Stack } from "kriedombu-ui"
import { FlatRegion } from "../../box"
import { WireDialog } from "../../dialog"
import WireCollect from "../page"

export default function WireResync() {
  return (
    <>
      <WireCollect />
      <WireDialog title="처음부터 다시 받을까요?" submitLabel="다시 받기">
        <Stack>
          <FlatRegion
            name="곳 · 브랜드 고르기"
            basis="연 자리가 대상을 정함(3/3) · 수집 로그에서 열면 고름(REQ-42)"
            lines={1}
          />
          <FlatRegion
            name="무엇이 일어나는지 한 문단"
            basis="2/2 — 60일 전체를 다시 받음 · 넣은 데이터는 그대로 · 시간이 걸림 · 이미 받는 중이면 거절(E40)"
            lines={3}
          />
        </Stack>
      </WireDialog>
    </>
  )
}
