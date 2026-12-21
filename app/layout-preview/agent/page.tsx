// SC-10 에이전트 기록 · SC-10.1 한 건의 상태 견본(뒤 순서 12-E · 그림 판정 · 상태 대조 T-45) — LAYOUT_PREVIEW=1일 때만 열린다.
// 실제 화면(app/(app)/agent)과 같은 부품(HistoryView · RunDrawer · loading.tsx)에 견본 데이터(./samples.ts)를 넣는다
// 주소 /layout-preview/agent?state= 기본(없음 — 결과 모름 띠) · empty · loading · error · many(137건 · 쪽 넘김) · long · forbidden(조회자)
// 한 건 서랍은 &run= executed · unknown(결과 확인) · failed · rejected · pending(여기서도 승인 · 거절) · empty(제안 없음) · failedrun(시간 넘김)
// · live(실제 모드 · 토큰) · long · missing(찾을 수 없음 — 다른 고객사 · 없는 ID) · error
import { HistoryView } from "@/app/(app)/agent/history-view"
import Loading from "@/app/(app)/agent/loading"
import { historySample, runSample } from "./samples"

export default async function AgentPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; run?: string }>
}) {
  const { state, run } = await searchParams
  if (state === "loading") return <Loading />
  return (
    <HistoryView
      history={state === "error" ? { error: true } : historySample(state)}
      query={{
        status: "all",
        days: 7,
        asker: null,
        page: 1,
        run: run ?? null,
      }}
      role={state === "forbidden" ? "viewer" : "admin"}
      run={runSample(run)}
    />
  )
}
