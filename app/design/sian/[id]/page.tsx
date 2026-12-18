import { SIANS, sianBase, type SianId } from "../config"
import { viewStateOf, type SearchParams } from "../states"
import SalesScreen from "../screens/sales"

export default async function SianSales({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: SearchParams
}) {
  const id = (await params).id as SianId
  const state = viewStateOf((await searchParams).state)
  return (
    <SalesScreen base={sianBase(id)} table={SIANS[id].table} state={state} />
  )
}
