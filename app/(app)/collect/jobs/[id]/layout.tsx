// 로그인 확인을 loading.tsx 경계 바깥에서 한다(app/(app)/collect/layout.tsx와 같은 까닭 — 스트리밍이 시작되면 307이 200이 됨)
// · loading.tsx가 있는 보호 화면은 이 꼴을 지킨다(test/unit/client-boundary.test.mjs)
import type { ReactNode } from "react"
import { requireSession } from "@/lib/auth/guard"

export default async function JobEventsLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  await requireSession(`/collect/jobs/${encodeURIComponent(id)}`)
  return children
}
