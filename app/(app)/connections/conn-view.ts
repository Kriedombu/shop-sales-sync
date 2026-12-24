// 연결 한 줄 → 화면 글(서버에서 — 브라우저 시간대와 무관). 목록 · 상세 머리 · 탭이 같이 쓴다
import { dateText, dateTimeText } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import {
  connName,
  type ConnectionDetail,
  type ConnectionRow,
  type ConnState,
  type DayBar,
  type HistoryRow,
} from "@/lib/data/connections"
import { tookText } from "../collect/job-view"

export type ConnView = {
  id: string
  name: string
  kind: string
  every: string
  last: string
  reflected: string
  next: string
  state: ConnState
  /** 저절로 멈춤(배지 글이 「저절로 멈춤」) */
  auto: boolean
}

const C = COPY.screens.connections
const D = C.detail
const J = COPY.screens.job

/** 서버에서 화면 글로(브라우저 시간대와 무관) */
export function connViewOf(r: ConnectionRow): ConnView {
  return {
    id: r.id,
    name: connName(r),
    kind: r.transport === "file" ? C.kind.file : C.kind[r.kind],
    every: C.every[r.transport],
    last: r.lastSuccessAt ? dateTimeText(r.lastSuccessAt) : C.dash,
    reflected: r.reflected ? C.reflected(r.reflected) : C.dash,
    next: r.nextAt ? dateTimeText(r.nextAt) : C.dash,
    state: r.state,
    auto: r.pauseReason === "auto",
  }
}

export type ConnFix = {
  title: string
  help: string
  /** 인증 거절 · 토큰 끝 → 「다시 연결」 */
  reconnect: boolean
}

/** 상세 머리 · 탭 — 서버에서 화면 글로 */
export type DetailView = ConnView & {
  source: string
  brand: string | null
  sourceName: string
  brandName: string
  fileName: string | null
  file: boolean
  meta: string
  /** 멈춘 시각 글(사람 · 저절로) */
  pausedAt: string | null
  autoPaused: { failures: number; at: string } | null
  failures: number
  threshold: number
  fix: ConnFix | null
  credential: { clientId: string; secret: string } | null
  hasFileRows: boolean
}

export function detailViewOf(d: ConnectionDetail, tenant: string): DetailView {
  const v = connViewOf(d)
  const fixed =
    d.lastError && (d.state === "failed" || d.pauseReason === "auto")
      ? (J.fix[d.lastError] ?? J.fix.other)
      : null
  return {
    ...v,
    source: d.source,
    brand: d.brand,
    sourceName: d.sourceName,
    brandName: d.brandName,
    fileName: d.fileName,
    file: d.transport === "file",
    meta: D.meta(d.sourceName, COPY.frame.tenant(tenant), v.every),
    pausedAt: d.pausedAt ? dateTimeText(d.pausedAt) : null,
    autoPaused: d.autoPaused
      ? { failures: d.autoPaused.failures, at: dateTimeText(d.autoPaused.at) }
      : null,
    failures: d.failures,
    threshold: d.threshold,
    fix: fixed
      ? {
          title: fixed.title,
          help: fixed.help,
          reconnect:
            d.lastError === "auth_invalid" || d.lastError === "auth_expired",
        }
      : null,
    credential: d.credential
      ? {
          clientId: d.credential.clientId,
          secret: D.settings.secretValue(
            d.credential.secretTail,
            dateText(d.credential.updatedAt, { style: "monthDay" }),
          ),
        }
      : null,
    hasFileRows: d.hasFileRows,
  }
}

export type HistoryView = {
  id: string
  at: string
  status: string
  statusLabel: string
  trigger: string
  took: string
  fetched: number
  inserted: number
  deduped: number
  /** 끝내 실패면 까닭 한 줄 */
  error: string | null
  /** 다시 돌리기 전에 끝내 실패한 횟수가 있으면 「앞서 끝내 실패 n번」(R-350) */
  past: string | null
}

const T = COPY.screens.collect.table

export function historyViewOf(r: HistoryRow): HistoryView {
  const status = r.status === "queued" ? "running" : r.status
  const name =
    T.triggerFilter[r.trigger as keyof typeof T.triggerFilter] ?? r.trigger
  const running = status === "running" || status === "retry_wait"
  return {
    id: r.jobId,
    at: dateTimeText(r.at),
    status,
    statusLabel: J.status[status as keyof typeof J.status] ?? status,
    trigger: r.who ? T.by(name, r.who) : name,
    took: running ? T.runningTook(tookText(r.tookMs)) : tookText(r.tookMs),
    fetched: r.fetched,
    inserted: r.inserted,
    deduped: r.deduped,
    error: r.errorType ? (J.fix[r.errorType] ?? J.fix.other).title : null,
    past: r.pastFinal > 0 ? T.pastFinal(r.pastFinal) : null,
  }
}

export type DayView = { label: string; jobs: number; tone: DayBar["tone"] }

/** 개요 막대 — 날짜 글 「12.18」 */
export const dayViewOf = (b: DayBar, today: string): DayView => ({
  label: dateText(b.day, { style: "short", today }),
  jobs: b.jobs,
  tone: b.tone,
})
