// W8 시안 SC-1.1 초대 받기 — 앱 셸 밖
import { viewStateOf, type SearchParams } from "@/app/design/sian/states"
import { InviteSian } from "@/app/design/sian/screens/w8-bare"

export default async function Page({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  return <InviteSian state={viewStateOf((await searchParams).state)} />
}
