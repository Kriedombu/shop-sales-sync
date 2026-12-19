// SC-6 연결 관리(docs/spec/screens.md · /connections). 본문은 먼저 순서 8의 8-G에서 채운다 — 그때까지 「준비 중」
// (SC-3 멈춘 연결 띠의 「연결 관리로」 링크가 가리키는 자리 — test/unit/internal-links.test.mjs)
import { EmptyState, ListPage } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { requireSession } from "@/lib/auth/guard"

export default async function ConnectionsPage() {
  await requireSession("/connections")
  return (
    <ListPage width="full" header={{ title: COPY.screens.connections.title }}>
      <EmptyState title={COPY.screens.connections.preparing} level={2} />
    </ListPage>
  )
}
