// SC-6 연결 목록 상태 견본(먼저 순서 8 · 8-G) — LAYOUT_PREVIEW=1일 때만. 실제 부품(ConnectionsView · loading)에 견본 데이터
// 주소 /layout-preview/connections?state= 기본(상태 일곱 · 파일 곳) · empty(연결 0) · none(거른 결과 0) · loading · error · many(20줄 · 쪽 넘김)
// · long(긴 이름) · forbidden(조회자)
import { ConnectionsView } from "@/app/(app)/connections/connections-view"
import Loading from "@/app/(app)/connections/loading"
import type { ConnFilter } from "@/lib/data/connections-query"
import { listSample } from "./samples"

export default async function ConnectionsPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state } = await searchParams
  if (state === "loading") return <Loading />
  const filter: ConnFilter = {
    page: state === "many" ? 2 : 1,
    kind: "all",
    state: state === "none" ? "failed" : "all",
    q: state === "none" ? "모의몰 Z" : "",
  }
  return (
    <ConnectionsView
      list={listSample(state)}
      filter={filter}
      viewer={state === "forbidden"}
    />
  )
}
