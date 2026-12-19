// SC-8.2 모의 수신함 상태 견본(먼저 순서 8 · 8-H) — LAYOUT_PREVIEW=1일 때만 · 앱 셸 밖(실제 화면처럼 PlainFrame만 — 견본 셸이 틀을 두지 않음)
// 주소 /layout-preview/mock-inbox?state= 기본(목록 · 고르기 전) · picked(고른 웹훅 — 머리글 · 본문) · gone(고른 웹훅이 없음)
// · empty(받은 것 0) · empty-picked(받은 것 0인데 ?id= — 좁은 폭도 목록) · many(50개) · long(긴 제목 · 긴 키) · notfound(모르는 키) · error · loading
import Loading from "@/app/mock-inbox/[key]/loading"
import { InboxView, type InboxData } from "@/app/mock-inbox/[key]/inbox-view"
import {
  INBOX_KEY,
  INBOX_URL,
  LONG_TITLE,
  LONG_URL,
  inboxItem,
  inboxRows,
} from "../notifications/samples"

export default async function InboxPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state = "" } = await searchParams
  if (state === "loading") return <Loading />
  const rows = inboxRows(state === "many" ? 50 : 5)
  const data: InboxData =
    state === "notfound"
      ? { notFound: true }
      : state === "error"
        ? { error: true }
        : state === "empty"
          ? { rows: [], picked: null, item: null }
          : state === "empty-picked"
            ? { rows: [], picked: "1", item: null }
            : state === "picked"
              ? { rows, picked: rows[0]!.id, item: inboxItem }
              : state === "gone"
                ? { rows, picked: "1", item: null }
                : state === "long"
                  ? {
                      rows: [
                        { ...rows[0]!, title: LONG_TITLE },
                        ...rows.slice(1),
                      ],
                      picked: rows[0]!.id,
                      item: {
                        ...inboxItem,
                        idemKey: `${inboxItem.idemKey}:${"9f2c7e1b4d8a".repeat(4)}`,
                      },
                    }
                  : { rows, picked: null, item: null }
  return (
    <InboxView
      url={state === "long" ? LONG_URL : INBOX_URL}
      inboxKey={INBOX_KEY}
      data={data}
    />
  )
}
