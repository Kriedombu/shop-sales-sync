// W13 시안 SC-6.7 은행 계정 상세 — 시안 B · 팔레트 2(구조는 와이어프레임 W13 · W14)
import { SIANS } from "@/app/design/sian/config"
import { viewStateOf, type SearchParams } from "@/app/design/sian/states"
import { BankAccountSian } from "@/app/design/sian/screens/w13-bank"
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
    <BankAccountSian
      base={paletteBase(id)}
      table={SIANS.b.table}
      state={state}
    />
  )
}
