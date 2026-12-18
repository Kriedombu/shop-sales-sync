// W7 시안 SC-9 멤버 · 역할 — 초대 창이 열린 같은 화면
import { viewStateOf, type SearchParams } from "../../../../sian/states"
import { MembersScreen } from "../../../../sian/screens/members"

export default async function PaletteMembersInvite({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  return (
    <MembersScreen state={viewStateOf((await searchParams).state)} inviteOpen />
  )
}
