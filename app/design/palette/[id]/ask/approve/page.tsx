// W12 시안 SC-2.5 승인 확인 창 — 시안 B · 팔레트 2(구조는 와이어프레임 W12)
import { SIANS } from "@/app/design/sian/config"
import { viewStateOf, type SearchParams } from "@/app/design/sian/states"
import { ApproveSian } from "@/app/design/sian/screens/w12-agent"
import { paletteBase } from "@/app/design/palette/config"

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: SearchParams
}) {
  const id = (await params).id
  const state = viewStateOf((await searchParams).state)
  return (
    <ApproveSian base={paletteBase(id)} table={SIANS.b.table} state={state} />
  )
}
