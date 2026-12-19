// SC-6.2-6.4 연결 상세 상태 견본(먼저 순서 8 · 8-G) — LAYOUT_PREVIEW=1일 때만. 실제 부품(ConnectionDetailView · loading)에 견본 데이터
// 주소 /layout-preview/connections/detail?state= 기본(정상) · failed(끝내 실패 + 해결 안내 · 다시 연결) · auto(저절로 멈춤 띠)
// · paused(사람이 멈춤) · file(파일 곳) · file-empty(파일 곳 · 넣은 줄 없음) · long(긴 이름 · 긴 안내) · success(지금 수집 시작 알림)
// · added(연결 추가 뒤) · reconnected(다시 연결 뒤) · notfound(거절 — 없는 ID · 다른 고객사) · error · loading · forbidden(조회자)
// · period(주소 기간을 읽지 못해 지난 7일로) · chart-error
// &tab= overview(기본) · history · settings — 기록 탭은 &state=history-empty · history-many · history-error도
import ConnLoading from "@/app/(app)/connections/[id]/loading"
import {
  ConnectionDetailView,
  type DetailProps,
} from "@/app/(app)/connections/[id]/detail-view"
import { COPY } from "@/app/copy"
import { detailTabOf } from "@/lib/data/connections-query"
import { daysSample, detailSample, historySample, TODAY } from "../samples"

const C = COPY.screens.connections
const D = C.detail

export default async function DetailPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; tab?: string }>
}) {
  const sp = await searchParams
  const state = sp.state
  if (state === "loading") return <ConnLoading />
  const tab = detailTabOf(state?.startsWith("history-") ? "history" : sp.tab)
  const viewer = state === "forbidden"
  if (state === "notfound")
    return <ConnectionDetailView tab={tab} viewer={false} conn={null} />
  if (state === "error")
    return (
      <ConnectionDetailView tab={tab} viewer={false} conn={{ error: true }} />
    )
  const done: DetailProps["done"] =
    state === "success"
      ? { tone: "success", title: D.started, description: D.startedHelp }
      : state === "added"
        ? {
            tone: "success",
            title: C.addFlow.added,
            description: C.addFlow.addedHelp,
          }
        : state === "reconnected"
          ? {
              tone: "success",
              title: C.reconnect.done,
              description: C.reconnect.doneHelp(2),
            }
          : undefined
  const props: DetailProps = {
    tab,
    viewer,
    conn: detailSample(state === "added" ? "file-empty" : state),
    done,
  }
  if (tab === "overview")
    props.overview = {
      period: {
        from: "2026-12-12",
        to: TODAY,
        error: state === "period" ? "too_long" : null,
      },
      today: TODAY,
      days: state === "chart-error" ? { error: true } : daysSample(),
    }
  if (tab === "history")
    props.history = {
      filter: { page: 1, status: "all", trigger: "all" },
      page: historySample(state),
    }
  return <ConnectionDetailView {...props} />
}
