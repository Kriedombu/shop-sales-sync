// SC-3 수집 로그(docs/spec/screens.md). 머리(「지금 수집」 · 진행)는 먼저 순서 5 · 「확인 필요」는 먼저 순서 6
// · 실행 목록 · 상세 본문은 먼저 순서 8
import { dateTimeText } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { requireSession } from "@/lib/auth/guard"
import { checksPageOf, listChecks, type ChecksPage } from "@/lib/data/checks"
import { latestRun } from "@/lib/data/jobs"
import { CollectView } from "./collect-view"

export const dynamic = "force-dynamic"
// 「지금 수집」 Server Action이 이 경로에서 돈다 — after() 처리도 같은 함수 한도(300초) 안
export const maxDuration = 300

export default async function CollectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const s = await requireSession("/collect")
  const page = checksPageOf((await searchParams).checks)
  const [{ last, active }, checks] = await Promise.all([
    latestRun(s),
    // 「확인 필요」를 못 읽어도 머리는 보인다(이 칸만 다시 시도)
    listChecks(s, page).catch((e: unknown): { error: true } => {
      console.error("확인 필요 읽기 실패", e)
      return { error: true }
    }) as Promise<ChecksPage | { error: true }>,
  ])
  return (
    <CollectView
      active={active}
      checks={checks}
      last={
        last && {
          trigger: COPY.screens.collect.trigger[last.kind],
          at: dateTimeText(last.receivedAt),
          jobs: last.jobs,
          done: last.done,
          waiting: last.waiting,
          failed: last.failed,
        }
      }
    />
  )
}
