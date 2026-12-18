// W7 시안 SC-7 비용 · 목표 — 목표 탭이 열린 같은 화면
import { viewStateOf, type SearchParams } from "../../../../sian/states"
import { CostsScreen } from "../../../../sian/screens/costs"

export default async function PaletteCostsTargets({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  return (
    <CostsScreen
      state={viewStateOf((await searchParams).state)}
      tab="targets"
    />
  )
}
