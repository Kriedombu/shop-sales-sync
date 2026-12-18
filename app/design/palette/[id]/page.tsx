import { SIANS } from "../../sian/config"
import { viewStateOf, type SearchParams } from "../../sian/states"
import SalesScreen from "../../sian/screens/sales"
import { paletteBase } from "../config"

export default async function PaletteSales({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: SearchParams
}) {
  const id = (await params).id
  const state = viewStateOf((await searchParams).state)
  return (
    <SalesScreen base={paletteBase(id)} table={SIANS.b.table} state={state} />
  )
}
