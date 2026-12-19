// W8 시안 SC-6.1 연결 추가 ② 자격 증명 · 시험 — 시안 B · 팔레트 2(구조는 와이어프레임 W8)
import { SIANS } from "@/app/design/sian/config"
import { viewStateOf, type SearchParams } from "@/app/design/sian/states"
import { CredentialsSian } from "@/app/design/sian/screens/w8-connections"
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
    <CredentialsSian
      base={paletteBase(id)}
      table={SIANS.b.table}
      state={state}
    />
  )
}
