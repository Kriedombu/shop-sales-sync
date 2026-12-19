// 와이어프레임 SC-3.3 실행 취소 확인(W8g ③ · 2제품) — 작은 창 2/2 · 본문 한 문장 2/2 · 빨강 실행 · 닫기 왼쪽 2/2
import { FlatRegion } from "../../box"
import { WireDialog } from "../../dialog"
import WireCollect from "../page"

export default function WireCancel() {
  return (
    <>
      <WireCollect />
      <WireDialog
        title="이 실행을 취소할까요?"
        submitLabel="실행 취소"
        cancel="계속 진행"
        tone="danger"
      >
        <FlatRegion
          name="결과 한 문장"
          basis="2/2 — 기다리던 작업은 바로 취소 · 돌고 있는 작업은 다음 페이지에서 · 넣은 데이터는 그대로(결정 8-2 ①)"
          lines={2}
        />
      </WireDialog>
    </>
  )
}
