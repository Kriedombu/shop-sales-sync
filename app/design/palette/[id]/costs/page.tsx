// W7 시안 SC-7 비용 · 목표 — 판매 수수료 탭(목표 탭은 costs/targets)
import { viewStateOf, type SearchParams } from "../../../sian/states"
import { CostsScreen } from "../../../sian/screens/costs"

export default async function PaletteCosts({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  return <CostsScreen state={viewStateOf((await searchParams).state)} />
}
