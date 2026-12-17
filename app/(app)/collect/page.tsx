// SC-3 수집 로그(docs/spec/screens.md). 본문은 먼저 순서 8에서 채운다 — 그때까지 「준비 중」
import { EmptyState, OverviewPage } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { requireSession } from "@/lib/auth/guard"

export default async function CollectPage() {
  await requireSession("/collect")
  return (
    <OverviewPage header={{ title: COPY.screens.collect.title }}>
      <EmptyState title={COPY.screens.collect.preparing} level={2} />
    </OverviewPage>
  )
}
