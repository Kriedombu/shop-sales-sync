import type { ReactNode } from "react"
import { notFound } from "next/navigation"
import { viewOf } from "../config"
import PaletteShell from "../shell"

export default async function PaletteIdLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ id: string }>
}) {
  const view = viewOf((await params).id)
  if (!view) notFound()
  return <PaletteShell view={view}>{children}</PaletteShell>
}
