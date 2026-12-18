import { SIANS } from "../../../../sian/config"
import { viewStateOf, type SearchParams } from "../../../../sian/states"
import { ConnectionDetailScreen } from "../../../../sian/screens/connections"
import { paletteBase } from "../../../config"

export default async function PaletteConnection({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: SearchParams
}) {
  const id = (await params).id
  const state = viewStateOf((await searchParams).state)
  return (
    <ConnectionDetailScreen
      base={paletteBase(id)}
      table={SIANS.b.table}
      state={state}
    />
  )
}
