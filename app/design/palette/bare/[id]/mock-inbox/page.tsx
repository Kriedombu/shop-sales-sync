// W8 시안 SC-8.2 모의 수신함 — 앱 셸 밖
import { viewStateOf, type SearchParams } from "@/app/design/sian/states"
import { MockInboxSian } from "@/app/design/sian/screens/w8-bare"

export default async function Page({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  return <MockInboxSian state={viewStateOf((await searchParams).state)} />
}
