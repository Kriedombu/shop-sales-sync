import { SIANS, sianBase, type SianId } from "../../../config"
import { viewStateOf, type SearchParams } from "../../../states"
import { ConnectionDetailScreen } from "../../../screens/connections"

export default async function SianConnection({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: SearchParams
}) {
  const id = (await params).id as SianId
  const state = viewStateOf((await searchParams).state)
  return (
    <ConnectionDetailScreen
      base={sianBase(id)}
      table={SIANS[id].table}
      state={state}
    />
  )
}
