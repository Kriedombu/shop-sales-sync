// SC-6 연결 관리 목록(docs/spec/screens.md SC-6 · 시안 B ConnectionsScreen · 와이어프레임 W6) — 곳 × 브랜드 · 파일로 넣는 곳
// 상태(정상 · 데이터 늦음 · 받는 중 · 재시도 대기 · 끝내 실패 · 멈춤) · 마지막 수집 · 반영 기준(REQ-30) · 다음 수집(REQ-35)
// 조회자는 보기 · 거르기만(바꾸는 동작 비활성 + 「관리자만 할 수 있습니다」)
import { requireSession } from "@/lib/auth/guard"
import { connFilterOf, listConnections } from "@/lib/data/connections"
import { connViewOf } from "./conn-view"
import { ConnectionsView } from "./connections-view"

export const dynamic = "force-dynamic"

export default async function ConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const s = await requireSession("/connections")
  const filter = connFilterOf(await searchParams)
  let list: Parameters<typeof ConnectionsView>[0]["list"]
  try {
    const p = await listConnections(s, filter)
    list = { ...p, rows: p.rows.map(connViewOf) }
  } catch (e) {
    const code =
      (e as { code?: string; name?: string })?.code ??
      (e as { name?: string })?.name ??
      "unknown"
    console.error(`connections 읽기 실패 ${code}`)
    list = { error: true }
  }
  return (
    <ConnectionsView list={list} filter={filter} viewer={s.role !== "admin"} />
  )
}
