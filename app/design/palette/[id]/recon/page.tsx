// W13 시안 SC-11 입금 대조 목록 — 시안 B · 팔레트 2(구조는 와이어프레임 W13 · W14)
import { SIANS } from "@/app/design/sian/config"
import { viewStateOf, type SearchParams } from "@/app/design/sian/states"
import { ReconListSian } from "@/app/design/sian/screens/w13-recon"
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
    <ReconListSian base={paletteBase(id)} table={SIANS.b.table} state={state} />
  )
}
