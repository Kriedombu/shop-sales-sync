// SC-4.1 사건 줄 상태 견본(먼저 순서 8 · 8-E) — LAYOUT_PREVIEW=1일 때만. 실제 부품(EventsView)에 견본 데이터
// 주소 /layout-preview/collect/events?state= 기본 · empty · loading · notfound(거절) · error · many · long · forbidden(조회자)
import { EventsView } from "@/app/(app)/collect/jobs/[id]/events-view"
import Loading from "@/app/(app)/collect/jobs/[id]/loading"
import { eventsSample } from "../job-samples"

export default async function EventsPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state } = await searchParams
  if (state === "loading") return <Loading />
  const { job, events } = eventsSample(state)
  return (
    <EventsView
      viewer={state === "forbidden"}
      job={job}
      events={events}
      filter={{ page: 1, group: "all", error: "", q: "" }}
    />
  )
}
