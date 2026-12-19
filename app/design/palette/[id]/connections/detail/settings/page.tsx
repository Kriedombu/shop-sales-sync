// W8 시안 SC-6.4 연결 상세 — 설정 탭 — 탭마다 따로 찍는 주소
import { SIANS } from "@/app/design/sian/config"
import { viewStateOf, type SearchParams } from "@/app/design/sian/states"
import { ConnectionDetailScreen } from "@/app/design/sian/screens/connections"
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
    <ConnectionDetailScreen
      base={paletteBase(id)}
      table={SIANS.b.table}
      state={state}
      tab="settings"
      done={{
        title: "저장했습니다",
        description: "저절로 멈춤 기준을 연속 3번으로 저장했습니다.",
      }}
    />
  )
}
