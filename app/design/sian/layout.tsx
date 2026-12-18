// 디자인 게이트 ④ 시안 — 와이어프레임 구조 위에 시안 대장에서 고른 모양 3벌(결정 D-016).
// LAYOUT_PREVIEW=1일 때만 열린다(와이어프레임 · 배치 견본과 같은 조건 · DB를 쓰지 않음)
import type { ReactNode } from "react"
import { notFound } from "next/navigation"
import "./themes.css"

export const dynamic = "force-dynamic"

export default function SianLayout({ children }: { children: ReactNode }) {
  if (process.env.LAYOUT_PREVIEW !== "1") notFound()
  return children
}
