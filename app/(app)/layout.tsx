// 로그인 뒤 화면(SC-2 - SC-5)의 틀 — AdminFrame. 세션이 없으면 틀 없이 두고, 각 화면의 requireSession이
// 돌아올 주소를 붙여 로그인으로 보낸다(레이아웃은 주소를 모름)
import type { ReactNode } from "react"
import { COPY } from "@/app/copy"
import { readSession } from "@/lib/auth/guard"
import AppShell from "./shell"

export default async function AppLayout({ children }: { children: ReactNode }) {
  const s = await readSession()
  if (!s) return children
  return (
    <AppShell
      operatorName={s.operatorName}
      tenantLabel={`${COPY.frame.tenant(s.tenant)} · ${COPY.demoBadge}`}
    >
      {children}
    </AppShell>
  )
}
