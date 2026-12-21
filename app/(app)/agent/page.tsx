// SC-10 에이전트 기록(docs/spec/screens.md · 시안 W12 AgentListSian · 뒤 순서 12-E) — 관리자 · 조회자(보기만)
// 목록(거르기 · 30줄씩 · 결과 모름 경고 띠)과 ?run= 서랍(SC-10.1)을 따로 읽어 못 읽은 칸만 다시 시도
import { requireSession } from "@/lib/auth/guard"
import { historyQueryOf, listHistory } from "@/lib/agent/history"
import { readRun } from "@/lib/agent/runs"
import { HistoryView } from "./history-view"
import type { DrawerRun } from "./run-drawer"

export const dynamic = "force-dynamic"
// 서랍의 승인 · 결과 확인(approveProposal · recheckProposal — 매체를 부름)이 이 경로에서 돈다
export const maxDuration = 300

type Session = Awaited<ReturnType<typeof requireSession>>

/** 주소의 ?run= → 서랍 내용(없음 · 남의 실행은 같은 「찾을 수 없음」 — T-88 · 못 읽으면 서랍만 다시 시도) */
async function drawerRun(
  s: Session,
  id: string | null,
): Promise<DrawerRun | null> {
  if (!id) return null
  try {
    const r = await readRun(s.db, id)
    return r.ok ? r.data : { notFound: true }
  } catch (e) {
    console.error(
      "에이전트 기록 한 건 읽기 실패",
      (e as { name?: string })?.name,
    )
    return { loadError: true }
  }
}

export default async function AgentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const s = await requireSession("/agent")
  const query = historyQueryOf(await searchParams)
  const [history, run] = await Promise.all([
    listHistory(s.db, query).catch((e: unknown): { error: true } => {
      console.error("에이전트 기록 읽기 실패", (e as { name?: string })?.name)
      return { error: true }
    }),
    drawerRun(s, query.run),
  ])
  return <HistoryView history={history} query={query} role={s.role} run={run} />
}
