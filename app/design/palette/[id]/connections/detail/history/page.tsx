// W8 시안 SC-6.3 연결 상세 — 수집 기록 탭 — 탭마다 따로 찍는 주소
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
      tab="history"
      done={{
        title: "다시 연결했습니다",
        description:
          "모의몰 P가 새 자격을 받아들였습니다. 다음 수집부터 씁니다.",
      }}
    />
  )
}
