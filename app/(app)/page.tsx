// SC-2 통합 매출(docs/spec/screens.md). 본문은 먼저 순서 7에서 채운다 — 그때까지 「준비 중」
import { EmptyState, OverviewPage } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { requireSession } from "@/lib/auth/guard"

export default async function SalesPage() {
  await requireSession("/")
  return (
    <OverviewPage header={{ title: COPY.screens.sales.title }}>
      <EmptyState title={COPY.screens.sales.preparing} level={2} />
    </OverviewPage>
  )
}
