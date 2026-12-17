// SC-5 사고 스위치(docs/spec/screens.md). 본문은 먼저 순서 8(수집 로그 화면 · 사고 주입 스위치)에서 채운다 — 그때까지 「준비 중」
import { EmptyState, OverviewPage } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { requireSession } from "@/lib/auth/guard"

export default async function FaultsPage() {
  await requireSession("/collect/faults")
  return (
    <OverviewPage header={{ title: COPY.screens.faults.title }}>
      <EmptyState title={COPY.screens.faults.preparing} level={2} />
    </OverviewPage>
  )
}
