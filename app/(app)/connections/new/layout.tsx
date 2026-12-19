// 로그인 확인을 loading.tsx 경계 바깥에서(app/(app)/collect/layout.tsx 머리말과 같은 까닭 — test/unit/client-boundary.test.mjs)
import type { ReactNode } from "react"
import { requireSession } from "@/lib/auth/guard"

export default async function NewConnectionLayout({
  children,
}: {
  children: ReactNode
}) {
  await requireSession("/connections/new")
  return children
}
