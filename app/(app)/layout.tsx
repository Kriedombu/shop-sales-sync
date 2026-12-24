// 로그인 뒤 화면(SC-2 - SC-9)의 틀 · 옆 메뉴 「알림 N」의 안 읽은 수(읽지 못하면 0 — 메뉴만 「알림」) — AdminFrame. 켜진 사고 스위치가 있으면 모든 화면 위 띠(SC-5 — 모의 서버에 닿지 못하면 띠 없이). 세션이 없으면 틀 없이 두고, 각 화면의 requireSession이
// 돌아올 주소를 붙여 로그인으로 보낸다(레이아웃은 주소를 모름)
import type { ReactNode } from "react"
import { COPY } from "@/app/copy"
import { readSession } from "@/lib/auth/guard"
import { unreadCount } from "@/lib/data/notifications"
import { faultsForBand } from "@/lib/ops/faults"
import AppShell from "./shell"

export default async function AppLayout({ children }: { children: ReactNode }) {
  const s = await readSession()
  if (!s) return children
  return (
    <AppShell
      sessionKey={`${s.tenant}:${s.operatorId}`}
      operatorName={s.operatorName}
      tenantLabel={`${COPY.frame.tenant(s.tenant)} · ${COPY.demoBadge}`}
      isViewer={s.role !== "admin"}
      faultsOn={(await faultsForBand(s.tenant)).map((f) => f.until)}
      unread={await unreadCount(s).catch(() => 0)}
      now={new Date().toISOString()}
    >
      {children}
    </AppShell>
  )
}
