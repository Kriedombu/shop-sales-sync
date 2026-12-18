// SC-4 — 수집 로그 위에 겹치는 서랍(판정 W4-1)
import { SIANS, sianBase, type SianId } from "../../../config"
import { viewStateOf, type SearchParams } from "../../../states"
import CollectScreen from "../../../screens/collect"
import JobDrawer from "../../../screens/job-drawer"

export default async function SianJob({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: SearchParams
}) {
  const id = (await params).id as SianId
  const state = viewStateOf((await searchParams).state)
  return (
    <>
      {/* 서랍 뒤 수집 로그는 기본 상태 — 상태 8종은 서랍이 그린다 */}
      <CollectScreen base={sianBase(id)} table={SIANS[id].table} state="base" />
      <JobDrawer base={sianBase(id)} state={state} />
    </>
  )
}
