// SC-8.1 알림함(docs/spec/screens.md SC-8 「머리말 알림함」 · W8 시안 AlertsSian · 협업 K-5 — 머리말 종 대신 옆 메뉴 「알림 N」)
// 최근 50개 · 종류로 거름(?filter=) · 15개씩 더 보기(?shown=) · 조회자도 봄
import { dateTimeText } from "kriedombu-ui"
import { requireSession } from "@/lib/auth/guard"
import { listNotes, notesQueryOf } from "@/lib/data/notifications"
import { NotesView, type NotesData } from "./notes-view"

export const dynamic = "force-dynamic"

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const s = await requireSession("/notifications")
  const query = notesQueryOf(await searchParams)
  let data: NotesData
  try {
    const p = await listNotes(s, query)
    data = {
      ...p,
      rows: p.rows.map((r) => ({ ...r, at: dateTimeText(r.createdAt) })),
    }
  } catch (e) {
    const code =
      (e as { code?: string; name?: string })?.code ??
      (e as { name?: string })?.name ??
      "unknown"
    console.error(`notifications 읽기 실패 ${code}`)
    data = { error: true }
  }
  return <NotesView data={data} query={query} viewer={s.role !== "admin"} />
}
