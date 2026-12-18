// W7 시안 SC-9 멤버 · 역할
import { viewStateOf, type SearchParams } from "../../../sian/states"
import { MembersScreen } from "../../../sian/screens/members"

export default async function PaletteMembers({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  return <MembersScreen state={viewStateOf((await searchParams).state)} />
}
