import { SIANS } from "../../../sian/config"
import { viewStateOf, type SearchParams } from "../../../sian/states"
import { ConnectionsScreen } from "../../../sian/screens/connections"
import { paletteBase } from "../../config"

export default async function PaletteConnections({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: SearchParams
}) {
  const id = (await params).id
  const state = viewStateOf((await searchParams).state)
  return (
    <ConnectionsScreen
      base={paletteBase(id)}
      table={SIANS.b.table}
      state={state}
    />
  )
}
