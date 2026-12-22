// SC-12 운영 지표 상태 견본(뒤 순서 14-D · 상태 대조 T-45) — LAYOUT_PREVIEW=1일 때만 열린다.
// 실제 화면(app/(app)/collect/metrics)과 같은 부품(MetricsView · loading.tsx)에 견본 데이터(./samples.ts)를 넣는다
// 주소 /layout-preview/collect/metrics?state= 기본(끝나지 않은 작업 3 — 성공 + 경고) · loading · empty · error
// · rejected(90일 넘음 → 최근 7일) · many(90일 · 곳 열하나) · long(긴 곳 이름) · forbidden(조회자 — 같은 숫자)
import Loading from "@/app/(app)/collect/metrics/loading"
import { MetricsView } from "@/app/(app)/collect/metrics/metrics-view"
import { TODAY, metricsSample, rangeSample } from "./samples"

export default async function MetricsPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state } = await searchParams
  if (state === "loading") return <Loading />
  return (
    <MetricsView
      data={{
        range: rangeSample(state),
        today: TODAY,
        metrics: state === "error" ? { error: true } : metricsSample(state),
      }}
    />
  )
}
