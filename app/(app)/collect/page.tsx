// SC-3 수집 로그(docs/spec/screens.md). 머리(「지금 수집」 · 진행)는 먼저 순서 5 · 실행 목록 · 상세 본문은 먼저 순서 8
import { dateTimeText } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { requireSession } from "@/lib/auth/guard"
import { latestRun } from "@/lib/data/jobs"
import { CollectView } from "./collect-view"

export const dynamic = "force-dynamic"
// 「지금 수집」 Server Action이 이 경로에서 돈다 — after() 처리도 같은 함수 한도(300초) 안
export const maxDuration = 300

export default async function CollectPage() {
  const s = await requireSession("/collect")
  const { last, active } = await latestRun(s)
  return (
    <CollectView
      active={active}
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
