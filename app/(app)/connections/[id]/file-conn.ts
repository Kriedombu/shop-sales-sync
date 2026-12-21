// 파일 올리기 · 손 입력 화면이 함께 읽는 연결 한 줄(서버) — 없는 ID · 다른 고객사 ID는 null · 못 읽으면 { error }
import type { Session } from "@/lib/auth/session-core"
import { connName, getConnection } from "@/lib/data/connections"

export type FileConn = {
  id: string
  name: string
  kind: "sales" | "ad"
  /** 파일로 넣는 곳인지(API 곳은 올리기 · 손 입력이 없음) */
  file: boolean
}

export async function fileConnOf(
  s: Pick<Session, "db">,
  id: string,
): Promise<FileConn | null | { error: true }> {
  try {
    const d = await getConnection(s, id)
    return (
      d && {
        id: d.id,
        name: connName(d),
        // 파일 곳은 매출 · 광고비 둘뿐(정산서 · 은행은 API 곳 — file이 거짓)
        kind: d.kind === "ad" ? "ad" : "sales",
        file: d.transport === "file",
      }
    )
  } catch (e) {
    const code =
      (e as { code?: string; name?: string })?.code ??
      (e as { name?: string })?.name ??
      "unknown"
    console.error(`file connection 읽기 실패 ${code}`)
    return { error: true }
  }
}
