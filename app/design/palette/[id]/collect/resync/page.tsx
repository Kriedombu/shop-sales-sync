// W8 시안 SC-3.2 처음부터 다시 받기 창 — 시안 B · 팔레트 2(구조는 와이어프레임 W8)
import { SIANS } from "@/app/design/sian/config"
import { viewStateOf, type SearchParams } from "@/app/design/sian/states"
import { ResyncSian } from "@/app/design/sian/screens/w8-overlays"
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
    <ResyncSian base={paletteBase(id)} table={SIANS.b.table} state={state} />
  )
}
