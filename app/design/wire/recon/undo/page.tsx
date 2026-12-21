// 와이어프레임 SC-11.2 되돌리기 확인(W13c) — 처리함 탭의 그 건 서랍 「되돌리기」 → 가운데 확인 창(11 Reckon 꼴 · 1차 확인 창 2/2)
// 대상 요약 · 결과 설명 · [취소 · 되돌리기] → 기록은 지우지 않고 「되돌림」 줄을 남김(22 Oracle 꼴 · 한 건 되돌리기 그림 1 — 얇음)
// 「되돌릴 수 없다」 경고(2/2)는 넣지 않음 — 우리 되돌리기는 다시 처리할 수 있어 뜻이 다름
import { FlatRegion } from "../../box"
import { WireDialog } from "../../dialog"
import { WireReconView } from "../page"

export default function WireReconUndo() {
  return (
    <>
      <WireReconView />
      <WireDialog title="처리를 되돌릴까요?" submitLabel="되돌리기">
        <FlatRegion
          name="대상 요약 — 판매 곳 · 브랜드 · 정산 기간 · 차액 · 처리한 까닭 · 처리한 사람"
          basis="확인 창의 대상 요약 2/2(07 · 11) · 동작 이름 실행 단추 2/2"
          lines={2}
        />
        <FlatRegion
          name="결과 설명 — 「다시 안 맞음 탭으로 돌아갑니다. 처리 기록은 남습니다.」"
          basis="되돌림 줄을 기록에 남김(22 Oracle · 넓힌 1장) · 「되돌릴 수 없다」 경고 대신 결과 설명(우리 뜻)"
          lines={1}
        />
      </WireDialog>
    </>
  )
}
