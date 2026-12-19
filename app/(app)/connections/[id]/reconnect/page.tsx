// SC-6 다시 연결(docs/spec/screens.md SC-6 「다시 연결」 · W8 시안 CredentialsSian · REQ-37 · T-69 · E38 · 협업 J-26)
// 자격 증명 넣기 → 시험 연결(맞아야 저장 단추가 켜짐) → 저장 → 연결 상세(?done=reconnected). 파일 곳은 다시 연결이 없음
import { requireSession } from "@/lib/auth/guard"
import { connName, getConnection } from "@/lib/data/connections"
import { ReconnectView } from "./reconnect-view"

export const dynamic = "force-dynamic"
// 저장하면 인증 거절로 멈춘 작업을 같은 함수 안에서 처리한다(after — 300초 안)
export const maxDuration = 300

export default async function ReconnectPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const s = await requireSession(
    `/connections/${encodeURIComponent(id)}/reconnect`,
  )
  const viewer = s.role !== "admin"
  let conn: Parameters<typeof ReconnectView>[0]["conn"]
  try {
    const d = await getConnection(s, id)
    conn = d && {
      id: d.id,
      name: connName(d),
      sourceName: d.sourceName,
      file: d.transport === "file",
      clientId: d.credential?.clientId ?? "",
    }
  } catch (e) {
    const code =
      (e as { code?: string; name?: string })?.code ??
      (e as { name?: string })?.name ??
      "unknown"
    console.error(`reconnect 읽기 실패 ${code}`)
    conn = { error: true }
  }
  return <ReconnectView viewer={viewer} conn={conn} />
}
