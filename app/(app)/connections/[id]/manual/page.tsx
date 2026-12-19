// SC-6.6 손 입력(docs/spec/screens.md SC-6 「파일 올리기 · 손 입력」 · W8 시안 ManualSian · REQ-27 · T-59 · E36 · E37)
// 파일로 넣는 곳만 — API 곳 · 없는 ID · 다른 고객사 ID는 그 까닭을 보이고 넣지 않음
import { requireSession } from "@/lib/auth/guard"
import { kstToday } from "@/lib/sales/query"
import { fileConnOf } from "../file-conn"
import { ManualView } from "./manual-view"

export const dynamic = "force-dynamic"

export default async function ManualPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const s = await requireSession(
    `/connections/${encodeURIComponent(id)}/manual`,
  )
  const conn = await fileConnOf(s, id)
  return (
    <ManualView viewer={s.role !== "admin"} conn={conn} today={kstToday()} />
  )
}
