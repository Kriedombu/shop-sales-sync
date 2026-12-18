// 디자인 게이트 ⑤ 팔레트 판정 — 시안 B 구조 위에 색 후보 3벌 × 밝음 · 어두움(결정 D-017 다음).
// LAYOUT_PREVIEW=1일 때만 열린다(시안 · 와이어프레임과 같은 조건 · DB를 쓰지 않음)
import type { ReactNode } from "react"
import { notFound } from "next/navigation"
import "./themes.css"

export const dynamic = "force-dynamic"

export default function PaletteLayout({ children }: { children: ReactNode }) {
  if (process.env.LAYOUT_PREVIEW !== "1") notFound()
  return children
}
