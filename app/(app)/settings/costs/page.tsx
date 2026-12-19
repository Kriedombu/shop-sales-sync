// SC-7 비용 · 목표(docs/spec/screens.md SC-7). 로그인 확인은 Suspense 경계 바깥에서(SC-2 page.tsx 머리말과 같은 까닭)
// 조회자도 본다(보기만 — 입력 · 저장 비활성 · 서버도 거절 E26)
import { Suspense } from "react"
import type { Session } from "@/lib/auth/session-core"
import { requireSession } from "@/lib/auth/guard"
import type { Params } from "@/lib/sales/query"
import { loadCosts } from "@/lib/settings/view"
import { CostsLoading, CostsView } from "./costs-view"

export const dynamic = "force-dynamic"

async function CostsBody({ s, params }: { s: Session; params: Params }) {
  return <CostsView data={await loadCosts(s, params)} />
}

export default async function CostsPage({
  searchParams,
}: {
  searchParams: Promise<Params>
}) {
  const params = await searchParams
  const s = await requireSession("/settings/costs")
  return (
    <Suspense fallback={<CostsLoading />}>
      <CostsBody s={s} params={params} />
    </Suspense>
  )
}
