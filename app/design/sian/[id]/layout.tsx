import type { ReactNode } from "react"
import { notFound } from "next/navigation"
import { isSianId } from "../config"
import SianShell from "../shell"

export default async function SianIdLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  if (!isSianId(id)) notFound()
  return <SianShell id={id}>{children}</SianShell>
}
