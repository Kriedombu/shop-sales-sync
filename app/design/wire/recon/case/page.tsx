// 와이어프레임 SC-11.1 대조 한 건(W13b · 15장 · 10제품) — 목록(SC-11) 위 오른쪽 서랍 · 주소 /recon?case=<건 ID>
import { WireReconView } from "../page"
import CaseDrawer from "./drawer"

export default function WireReconCase() {
  return (
    <>
      <WireReconView />
      <CaseDrawer />
    </>
  )
}
