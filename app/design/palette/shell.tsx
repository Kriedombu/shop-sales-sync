"use client"

// 팔레트 셸 — 시안 셸(DesignShell)에 시안 B의 밀도 · 모서리를 걸고 테마만 팔레트 후보로 바꾼다.
// 메뉴 「팔레트 견주기」는 같은 화면 · 같은 상태의 다른 팔레트 · 모드로 건너간다(판정용)
import type { ReactNode } from "react"
import { DesignShell } from "../sian/shell"
import { SIANS } from "../sian/config"
import {
  PALETTE_IDS,
  paletteBase,
  viewKey,
  viewName,
  PALETTES,
  type PaletteView,
} from "./config"

export default function PaletteShell({
  view,
  children,
}: {
  view: PaletteView
  children: ReactNode
}) {
  const b = SIANS.b
  const key = viewKey(view)
  const others = PALETTE_IDS.flatMap((id) =>
    (["light", "dark"] as const).map((mode) => ({ id, mode })),
  ).filter((v) => viewKey(v) !== key)
  return (
    <DesignShell
      base={paletteBase(key)}
      theme={`pal-${view.id}`}
      density={b.density}
      radius={b.radius}
      mode={view.mode}
      brand={`매출 모음 — ${viewName(view)}`}
      compare={{
        title: "팔레트 견주기",
        items: others.map((v) => ({
          base: paletteBase(viewKey(v)),
          label: `${viewName(v)} — ${PALETTES[v.id].look}`,
        })),
      }}
    >
      {children}
    </DesignShell>
  )
}
