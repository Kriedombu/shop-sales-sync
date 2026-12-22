// SC-12 운영 지표(docs/spec/screens.md SC-12 · REQ-50 · 결정 D-049 · 시안 W14)
// 기간은 주소(?range=today|7d|30d · ?from=&to=)에서 — 틀리면 최근 7일로 되돌리고 띠(E59)
// 읽지 못하면 지표 칸 · 그래프 · 표 자리만 「다시 시도」(기간 줄은 그대로 · 서버 로그 한 줄 — E60)
// 조회자 · 관리자 모두 같은 화면(바꾸는 동작 없음)
import { requireSession } from "@/lib/auth/guard"
import { metricsRangeOf, readMetrics } from "@/lib/data/metrics"
import { kstToday } from "@/lib/sales/query"
import { MetricsView } from "./metrics-view"

export const dynamic = "force-dynamic"

export default async function MetricsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const s = await requireSession("/collect/metrics")
  const today = kstToday()
  const range = metricsRangeOf(await searchParams, today)
  const metrics = await readMetrics(s, range).catch((e: unknown) => {
    const code =
      (e as { code?: string })?.code ??
      (e as { name?: string })?.name ??
      "unknown"
    console.error(`운영 지표 읽기 실패 ${code}`)
    return { error: true as const }
  })
  return <MetricsView data={{ range, today, metrics }} />
}
