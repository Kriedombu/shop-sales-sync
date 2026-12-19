// SC-6.5 파일 올리기(docs/spec/screens.md SC-6 「파일 올리기 · 손 입력」 · W8 시안 UploadSian · REQ-27 · T-59 · E36 · E37)
// 파일로 넣는 곳만 — API 곳 · 없는 ID · 다른 고객사 ID는 그 까닭을 보이고 넣지 않음
import { requireSession } from "@/lib/auth/guard"
import { fileConnOf } from "../file-conn"
import { UploadView } from "./upload-view"

export const dynamic = "force-dynamic"

export default async function UploadPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const s = await requireSession(
    `/connections/${encodeURIComponent(id)}/upload`,
  )
  const conn = await fileConnOf(s, id)
  return <UploadView viewer={s.role !== "admin"} conn={conn} />
}
