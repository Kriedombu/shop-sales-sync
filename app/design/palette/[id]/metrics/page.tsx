// W14 시안 SC-12 운영 지표 — 시안 B · 팔레트 2(구조는 와이어프레임 W13 · W14)
import { SIANS } from "@/app/design/sian/config"
import { viewStateOf, type SearchParams } from "@/app/design/sian/states"
import { MetricsSian } from "@/app/design/sian/screens/w14-metrics"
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
    <MetricsSian base={paletteBase(id)} table={SIANS.b.table} state={state} />
  )
}
