// SC-8.1 알림함 상태 견본(먼저 순서 8 · 8-H) — LAYOUT_PREVIEW=1일 때만. 실제 부품(NotesView · loading)에 견본 데이터
// 주소 /layout-preview/notifications?state= 기본(안 읽음 2 · 다섯 종류) · read(모두 읽음 — 단추 꺼짐) · none(고른 종류 없음)
// · empty(알림 0) · many(50개 중 15개 · 더 보기) · long(긴 제목) · viewer(조회자) · done(모두 읽음 표시함) · failed(표시 실패)
// · error · loading
import Loading from "@/app/(app)/notifications/loading"
import { NotesView, type NotesData } from "@/app/(app)/notifications/notes-view"
import { COPY } from "@/app/copy"
import { NOTES_STEP, type NotesQuery } from "@/lib/data/notifications-query"
import { LONG_TITLE, notesSample } from "./samples"

const N = COPY.screens.notes

export default async function NotesPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state = "" } = await searchParams
  if (state === "loading") return <Loading />
  const query: NotesQuery = {
    filter: state === "none" ? "anomaly" : "all",
    shown: NOTES_STEP,
  }
  const five = notesSample(5)
  const data: NotesData =
    state === "error"
      ? { error: true }
      : state === "empty"
        ? { rows: [], total: 0, all: 0, unread: 0 }
        : state === "none"
          ? { rows: [], total: 0, all: 5, unread: 2 }
          : state === "many"
            ? {
                rows: notesSample(NOTES_STEP, 4),
                total: 50,
                all: 50,
                unread: 4,
              }
            : state === "read" || state === "done"
              ? { rows: notesSample(5, 0), total: 5, all: 5, unread: 0 }
              : state === "long"
                ? {
                    rows: [
                      { ...five[0]!, title: LONG_TITLE },
                      ...five.slice(1),
                    ],
                    total: 5,
                    all: 5,
                    unread: 2,
                  }
                : { rows: five, total: 5, all: 5, unread: 2 }
  return (
    <NotesView
      data={data}
      query={query}
      viewer={state === "viewer"}
      notice={
        state === "done"
          ? {
              tone: "success",
              title: N.readAllDone,
              description: N.readAllHelp,
            }
          : state === "failed"
            ? {
                tone: "danger",
                title: N.readAllError,
                description: COPY.error.invalid,
              }
            : null
      }
    />
  )
}
