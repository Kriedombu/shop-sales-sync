// SC-4 — 수집 로그 위에 겹치는 서랍(판정 W4-1)
import { SIANS } from "../../../../sian/config"
import { viewStateOf, type SearchParams } from "../../../../sian/states"
import CollectScreen from "../../../../sian/screens/collect"
import JobDrawer from "../../../../sian/screens/job-drawer"
import { paletteBase } from "../../../config"

export default async function PaletteJob({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: SearchParams
}) {
  const id = (await params).id
  const state = viewStateOf((await searchParams).state)
  return (
    <>
      {/* 서랍 뒤 수집 로그는 기본 상태 — 상태 8종은 서랍이 그린다 */}
      <CollectScreen
        base={paletteBase(id)}
        table={SIANS.b.table}
        state="base"
      />
      <JobDrawer base={paletteBase(id)} state={state} />
    </>
  )
}
