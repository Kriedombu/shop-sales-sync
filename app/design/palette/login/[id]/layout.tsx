// W7 시안 SC-1 로그인 — 앱 셸 밖(PlainFrame)이라 팔레트 셸 대신 Scope만 건다. 밀도 · 모서리는 시안 B
import type { ReactNode } from "react"
import { notFound } from "next/navigation"
import { Scope } from "kriedombu-ui"
import { SIANS } from "../../../sian/config"
import { viewOf } from "../../config"

export default async function PaletteLoginLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ id: string }>
}) {
  const view = viewOf((await params).id)
  if (!view) notFound()
  return (
    <Scope
      theme={`pal-${view.id}`}
      density={SIANS.b.density}
      radius={SIANS.b.radius}
      mode={view.mode}
    >
      {children}
    </Scope>
  )
}
