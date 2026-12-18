import { SIANS } from "../../../sian/config"
import { viewStateOf, type SearchParams } from "../../../sian/states"
import CollectScreen from "../../../sian/screens/collect"
import { paletteBase } from "../../config"

export default async function PaletteCollect({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: SearchParams
}) {
  const id = (await params).id
  const state = viewStateOf((await searchParams).state)
  return (
    <CollectScreen base={paletteBase(id)} table={SIANS.b.table} state={state} />
  )
}
