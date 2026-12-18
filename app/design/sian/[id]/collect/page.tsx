import { SIANS, sianBase, type SianId } from "../../config"
import { viewStateOf, type SearchParams } from "../../states"
import CollectScreen from "../../screens/collect"

export default async function SianCollect({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: SearchParams
}) {
  const id = (await params).id as SianId
  const state = viewStateOf((await searchParams).state)
  return (
    <CollectScreen base={sianBase(id)} table={SIANS[id].table} state={state} />
  )
}
