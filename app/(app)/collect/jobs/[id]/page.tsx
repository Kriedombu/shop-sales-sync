// SC-4.1 사건 줄 전체 페이지(docs/spec/screens.md SC-4 · 와이어프레임 W8e · W8 시안 screens/w8-pages.tsx EventsSian)
// 추적 칸 아홉(발생 시각 · 요청 ID · 고객사 ID · 작업 ID · 임대 번호 · 사건 · 오류 유형 · 재시도 · 복구 시각) — 오래된 것이 위 · 한 쪽 50줄
// 거르기: 요청 ID · 종류 · 오류 유형(주소에 남음). 다른 고객사의 작업 ID는 「찾을 수 없음」(E14 — 있는지 알리지 않음)
import { requireSession } from "@/lib/auth/guard"
import { eventFilterOf, getJobDetail, listEvents } from "@/lib/data/job"
import { jobViewOf, secondsText } from "../../job-view"
import { EventsView } from "./events-view"

export const dynamic = "force-dynamic"
export const maxDuration = 300

export default async function JobEventsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  const s = await requireSession(`/collect/jobs/${encodeURIComponent(id)}`)
  const filter = eventFilterOf(await searchParams)
  const detail = await getJobDetail(s, id).catch((e: unknown) => {
    console.error("작업 읽기 실패", e)
    return "error" as const
  })
  if (detail === null)
    return (
      <EventsView
        viewer={s.role === "viewer"}
        job={null}
        events={null}
        filter={filter}
      />
    )
  if (detail === "error")
    return (
      <EventsView
        viewer={s.role === "viewer"}
        job={{ loadError: true }}
        events={null}
        filter={filter}
      />
    )
  const events = await listEvents(s, detail.id, filter).catch(
    (e: unknown): { error: true } => {
      console.error("사건 줄 읽기 실패", e)
      return { error: true }
    },
  )
  return (
    <EventsView
      viewer={s.role === "viewer"}
      job={jobViewOf(detail)}
      filter={filter}
      events={
        "error" in events
          ? events
          : {
              ...events,
              rows: events.rows.map((r) => ({
                ...r,
                at: secondsText(r.at),
                recoveredAt: r.recoveredAt ? secondsText(r.recoveredAt) : null,
              })),
            }
      }
    />
  )
}
