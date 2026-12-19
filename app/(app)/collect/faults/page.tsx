// SC-5 사고 스위치(docs/spec/screens.md SC-5 · 와이어프레임 W8h · 결정 L1 곳 × 사고 표 · W8-8 ① 「모두 끄기」 표 위 왼쪽)
// 켜진 스위치는 모의 서버 관리 주소에서 읽는다(M15) — 닿지 못하면 「불러오지 못했습니다」 + 다시 시도
// 조회자는 화면 대신 「관리자만 볼 수 있습니다」(관리 주소를 부르지 않음)
import { requireSession } from "@/lib/auth/guard"
import { readFaults } from "@/lib/ops/faults"
import { FaultsView, type FaultsData } from "./faults-view"

export const dynamic = "force-dynamic"

async function load(tenant: string): Promise<FaultsData> {
  try {
    return { on: await readFaults(tenant), now: new Date().toISOString() }
  } catch (e) {
    const code =
      (e as { status?: number; name?: string })?.status ??
      (e as { name?: string })?.name ??
      "unknown"
    console.error(`faults 읽기 실패 ${code}`)
    return { error: true }
  }
}

export default async function FaultsPage() {
  const s = await requireSession("/collect/faults")
  if (s.role !== "admin") return <FaultsView data={{ viewer: true }} />
  return <FaultsView data={await load(s.tenant)} />
}
