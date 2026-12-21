// SC-2 통합 매출(docs/spec/screens.md SC-2). 로그인 확인은 Suspense 경계 **바깥**(이 함수 머리)에서 한다 — 스트리밍이 시작되기 전에
// 넘겨야 307이 되고(app/(app)/collect/layout.tsx 머리말과 같은 까닭), 돌아올 주소에 고른 조건(쿼리)을 그대로 붙일 수 있다(명세 거절 상태).
// loading.tsx를 두지 않고 칸 모양 자리(SalesLoading)를 조건마다 새 Suspense로 보인다(조건을 바꾸면 새 자리)
import { Suspense } from "react"
import type { Session } from "@/lib/auth/session-core"
import { requireSession } from "@/lib/auth/guard"
import { aiMode } from "@/lib/agent/model"
import type { Params } from "@/lib/sales/query"
import { loadingPeriodOf, loadSales } from "@/lib/sales/view"
import { SalesLoading, SalesView } from "./sales-view"

export const dynamic = "force-dynamic"
// AI 질문(askAgent)이 이 경로에서 돈다 — after()의 에이전트 고리(한 번 60초)도 같은 함수 한도 안
export const maxDuration = 300

/** 주소 쿼리 → 글(같은 조건이면 같은 글 — Suspense 열쇠 · 돌아올 주소) */
function searchOf(params: Params) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params))
    for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v])
      p.append(k, x)
  return p.toString()
}

async function SalesBody({ s, params }: { s: Session; params: Params }) {
  // 모드는 서버 환경 변수로만 정한다 — 키는 넘기지 않는다(T-86)
  return (
    <SalesView data={await loadSales(s, params)} ask={{ mode: aiMode() }} />
  )
}

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<Params>
}) {
  const params = await searchParams
  const search = searchOf(params)
  const s = await requireSession(search ? `/?${search}` : "/")
  return (
    <Suspense
      key={search}
      fallback={<SalesLoading period={loadingPeriodOf(params)} />}
    >
      <SalesBody s={s} params={params} />
    </Suspense>
  )
}
