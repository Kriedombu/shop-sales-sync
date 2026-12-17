// 화면 정리(먼저 순서 3-C)용 배치 견본 — LAYOUT_PREVIEW=1일 때만 열린다. DB를 쓰지 않고 견본 데이터만 그린다
import type { ReactNode } from "react"
import { notFound } from "next/navigation"
import PreviewShell from "./shell"

export const dynamic = "force-dynamic"

export default function PreviewLayout({ children }: { children: ReactNode }) {
  if (process.env.LAYOUT_PREVIEW !== "1") notFound()
  return <PreviewShell>{children}</PreviewShell>
}
