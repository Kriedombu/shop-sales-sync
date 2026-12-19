// SC-6.2-6.4 연결 상세(docs/spec/screens.md SC-6 · 시안 B ConnectionDetailScreen · W8 시안 ConnHistory · ConnSettings)
// 주소는 계정 ID(곳 코드만으로는 한 줄이 정해지지 않음 — 브랜드 × 곳 · 파일 곳은 브랜드 × 종류). 없는 ID · 다른 고객사 ID는 「찾을 수 없습니다」
// 탭(?tab=)마다 그 탭이 쓰는 것만 읽는다 — 개요: 기간의 날마다 막대 · 기록: 이 연결의 작업 20줄씩 · 설정: 머리와 같은 상세
import { COPY } from "@/app/copy"
import { requireSession } from "@/lib/auth/guard"
import {
  connectionDays,
  detailTabOf,
  getConnection,
  historyFilterOf,
  listHistory,
  overviewPeriodOf,
} from "@/lib/data/connections"
import { kstToday } from "@/lib/sales/query"
import { dayViewOf, detailViewOf, historyViewOf } from "../conn-view"
import { ConnectionDetailView, type DetailProps } from "./detail-view"

export const dynamic = "force-dynamic"
// 「지금 수집」 · 처음부터 다시 받기 Server Action이 이 경로에서 돈다 — after() 처리도 같은 함수 한도(300초) 안
export const maxDuration = 300

const C = COPY.screens.connections

/** 다른 화면에서 끝내고 온 결과(?done=) — 연결 추가의 만들기 · 다시 연결의 저장 */
function doneOf(sp: Record<string, string | undefined>): DetailProps["done"] {
  if (sp.done === "added")
    return {
      tone: "success",
      title: C.addFlow.added,
      description: C.addFlow.addedHelp,
    }
  if (sp.done === "reconnected") {
    const n = Number(sp.requeued)
    return {
      tone: "success",
      title: C.reconnect.done,
      description: C.reconnect.doneHelp(Number.isInteger(n) && n > 0 ? n : 0),
    }
  }
  return undefined
}

const codeOf = (e: unknown) =>
  (e as { code?: string; name?: string })?.code ??
  (e as { name?: string })?.name ??
  "unknown"

export default async function ConnectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const s = await requireSession(`/connections/${encodeURIComponent(id)}`)
  const sp = await searchParams
  const tab = detailTabOf(sp.tab)
  const viewer = s.role !== "admin"
  const base = { tab, viewer }
  let d: Awaited<ReturnType<typeof getConnection>>
  try {
    d = await getConnection(s, id)
  } catch (e) {
    console.error(`connection 읽기 실패 ${codeOf(e)}`)
    return <ConnectionDetailView {...base} conn={{ error: true }} />
  }
  if (!d) return <ConnectionDetailView {...base} conn={null} />
  const conn = detailViewOf(d, s.tenant)
  const props: DetailProps = { ...base, conn, done: doneOf(sp) }
  if (tab === "overview") {
    const today = kstToday()
    const period = overviewPeriodOf(sp, today)
    const days = await connectionDays(s, d.id, period.from, period.to).then(
      (b) => b.map((x) => dayViewOf(x, today)),
      (e: unknown): { error: true } => {
        console.error(`connection days 읽기 실패 ${codeOf(e)}`)
        return { error: true }
      },
    )
    props.overview = { period, today, days }
  }
  if (tab === "history") {
    const filter = historyFilterOf(sp)
    const page = await listHistory(s, d.id, filter).then(
      (p) => ({ ...p, rows: p.rows.map(historyViewOf) }),
      (e: unknown): { error: true } => {
        console.error(`connection history 읽기 실패 ${codeOf(e)}`)
        return { error: true }
      },
    )
    props.history = { filter, page }
  }
  return <ConnectionDetailView {...props} />
}
