// 디자인 게이트 ② 와이어프레임 — 출시 화면 영역 빈도(docs/와이어프레임.md)로 정한 배치를 회색 상자로 그린다.
// LAYOUT_PREVIEW=1일 때만 열린다(배치 견본과 같은 조건 · DB를 쓰지 않음)
import type { ReactNode } from "react"
import { notFound } from "next/navigation"
import WireShell from "./shell"

export const dynamic = "force-dynamic"

export default function WireLayout({ children }: { children: ReactNode }) {
  if (process.env.LAYOUT_PREVIEW !== "1") notFound()
  return <WireShell>{children}</WireShell>
}
