// W13 시안 SC-6.7 연결 목록의 통장 줄 — 시안 B · 팔레트 2(구조는 와이어프레임 W13 · W14)
import { SIANS } from "@/app/design/sian/config"
import { viewStateOf, type SearchParams } from "@/app/design/sian/states"
import { BankListSian } from "@/app/design/sian/screens/w13-bank"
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
    <BankListSian base={paletteBase(id)} table={SIANS.b.table} state={state} />
  )
}
