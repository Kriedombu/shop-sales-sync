// 와이어프레임 SC-10.1 에이전트 기록 한 건(W12d · 20장 · 13제품) — 목록 위 오른쪽 서랍(갈림 4:4:4 · 권고 24 HubSpot 꼴)
import WireAgent from "../page"
import RunDrawer from "./drawer"

export default function WireAgentRun() {
  return (
    <>
      <WireAgent />
      <RunDrawer />
    </>
  )
}
