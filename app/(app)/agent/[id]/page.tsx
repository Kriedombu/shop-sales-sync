// SC-10.1 주소 /agent/<실행 ID> — 목록 위 서랍(/agent?run=)으로 넘긴다(판정 W12-6 · SC-4 /collect?job=과 같은 꼴)
// 로그인 확인은 위 layout.tsx. 있는지는 서랍이 읽는다(다른 고객사 · 없는 ID는 같은 「찾을 수 없습니다」 — T-88)
import { redirect } from "next/navigation"

export default async function AgentRunPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  redirect(`/agent?run=${encodeURIComponent(id)}`)
}
