// 로그인 확인을 loading.tsx 경계 **바깥**에서 한다(app/(app)/collect/layout.tsx 머리말과 같은 까닭 — 스트리밍이 시작되면
// 상태 코드가 바뀌지 않아 page 안의 넘김은 307이 아니라 200 + 스트림 안 넘김이 됨 · test/unit/client-boundary.test.mjs가 본다)
import type { ReactNode } from "react"
import { requireSession } from "@/lib/auth/guard"

export default async function ReconLayout({
  children,
}: {
  children: ReactNode
}) {
  await requireSession("/recon")
  return children
}
