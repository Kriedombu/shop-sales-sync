// SC-9 멤버 · 역할(docs/spec/screens.md SC-9). 로그인 확인은 Suspense 경계 바깥에서(SC-2 page.tsx 머리말과 같은 까닭)
// 조회자도 본다(보기만 — 초대 · 바꾸기 · 빼기 비활성 · 서버도 거절 E26)
import { Suspense } from "react"
import { COPY } from "@/app/copy"
import type { Session } from "@/lib/auth/session-core"
import { requireSession } from "@/lib/auth/guard"
import type { Params } from "@/lib/sales/query"
import { loadMembers } from "@/lib/settings/view"
import { MembersLoading, MembersView } from "./members-view"

export const dynamic = "force-dynamic"

async function MembersBody({ s, params }: { s: Session; params: Params }) {
  return (
    <MembersView
      data={await loadMembers(s, params)}
      tenantName={COPY.frame.tenant(s.tenant)}
    />
  )
}

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<Params>
}) {
  const params = await searchParams
  const s = await requireSession("/settings/members")
  return (
    <Suspense fallback={<MembersLoading />}>
      <MembersBody s={s} params={params} />
    </Suspense>
  )
}
