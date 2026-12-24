// SC-6 연결 — 화면(클라이언트)과 서버가 함께 쓰는 순수 값 · 주소 거르기(DB · Prisma를 가져오지 않음)
// DB 읽기는 lib/data/connections.ts(이 파일을 다시 내보냄)
import { addDays, isDay } from "../collect/time.mjs"

/** 저절로 멈춤 기준(REQ-40) — 쓰기 층 lib/ops/sources.ts가 다시 내보냄 */
export const AUTO_PAUSE_MIN = 1
export const AUTO_PAUSE_MAX = 10

export const CONNECTIONS_PAGE_SIZE = 20
export const HISTORY_PAGE_SIZE = 20
/** 개요 탭 기간 — 직접 고르기 한도(기간 다시 수집과 같은 31일) */
export const OVERVIEW_MAX_DAYS = 31
/** 개요 탭 미리 고르기 — 오늘까지(「최근 N일」 · R-357) */
export const overviewPresets = (today: string) => ({
  d7: { from: addDays(today, -6), to: today },
  d30: { from: addDays(today, -29), to: today },
})

export const CONN_STATES = [
  "paused",
  "failed",
  "retry",
  "running",
  "late",
  "ok",
  "never",
] as const
export type ConnState = (typeof CONN_STATES)[number]

/** 곳 종류 — 정산서 · 은행 통장은 뒤 순서 13(입금 대조 · 결정 D-047) */
export type SourceKind = "sales" | "ad" | "settlement" | "bank"

export type ConnectionRow = {
  id: string
  source: string
  sourceName: string
  kind: SourceKind
  transport: "api" | "file"
  /** 은행 계정은 고객사에 하나라 브랜드가 없음(null · 이름은 「고객사 전체」) */
  brand: string | null
  brandName: string
  /** 파일 곳은 넣은 사람이 정한 이름 · API 곳은 null */
  fileName: string | null
  state: ConnState
  /** 멈춤이면 까닭(사람 · 저절로) */
  pauseReason: "manual" | "auto" | null
  pausedAt: string | null
  failures: number
  threshold: number
  lastSuccessAt: string | null
  /** 반영 기준 날짜(YYYY-MM-DD) · 받은 적 없으면 null */
  reflected: string | null
  /** 다음 예정(ISO) — 멈춤 · 파일 곳은 null */
  nextAt: string | null
  /** 가장 최근 작업 */
  jobId: string | null
  lastError: string | null
}

export type ConnFilter = {
  page: number
  kind: (typeof CONN_KINDS)[number]
  state: ConnState | "all"
  /** 곳 · 브랜드 · 이름 일부 */
  q: string
}

export const CONN_KINDS = [
  "all",
  "sales",
  "ad",
  "settlement",
  "bank",
  "file",
] as const
const KINDS = CONN_KINDS

/** 주소 → 거르기(모르는 값은 기본) */
export function connFilterOf(
  sp: Record<string, string | undefined>,
): ConnFilter {
  const page = Number(sp.page)
  return {
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    kind: (KINDS as readonly string[]).includes(sp.kind ?? "")
      ? (sp.kind as ConnFilter["kind"])
      : "all",
    state: (CONN_STATES as readonly string[]).includes(sp.state ?? "")
      ? (sp.state as ConnState)
      : "all",
    q: (sp.q ?? "").trim().slice(0, 50),
  }
}

/** 거르기 → 주소 뒤(기본값은 뺌) */
export function connSearch(f: ConnFilter, over: Partial<ConnFilter> = {}) {
  const g = { ...f, ...over }
  const p = new URLSearchParams()
  if (g.q) p.set("q", g.q)
  if (g.kind !== "all") p.set("kind", g.kind)
  if (g.state !== "all") p.set("state", g.state)
  if (g.page > 1) p.set("page", String(g.page))
  const s = p.toString()
  return s ? `?${s}` : ""
}

export type OverviewPeriod = {
  from: string
  to: string
  /** 주소의 기간을 읽지 못해 기본(지난 7일)으로 돌아갔으면 그 까닭 */
  error: "range" | "order" | "too_long" | "future" | null
}

/** 개요 탭 기간(?from=&to=) — 기본은 오늘까지 지난 7일 · 31일까지 · 오늘까지(SC-2 기간과 같은 까닭 이름) */
export function overviewPeriodOf(
  sp: Record<string, string | undefined>,
  today: string,
): OverviewPeriod {
  const d7 = { from: addDays(today, -6), to: today }
  const fail = (error: OverviewPeriod["error"]) => ({ ...d7, error })
  if (sp.from === undefined && sp.to === undefined) return fail(null)
  if (!isDay(sp.from) || !isDay(sp.to)) return fail("range")
  const from = sp.from as string
  const to = sp.to as string
  if (from > to) return fail("order")
  if (to > today) return fail("future")
  if (addDays(from, OVERVIEW_MAX_DAYS - 1) < to) return fail("too_long")
  return { from, to, error: null }
}

export const HISTORY_STATUSES = [
  "running",
  "retry_wait",
  "failed_final",
  "done",
  "cancelled",
] as const
export const HISTORY_TRIGGERS = [
  "cron",
  "manual",
  "recollect",
  "resync",
  "file",
] as const

export type HistoryFilter = {
  page: number
  status: (typeof HISTORY_STATUSES)[number] | "all"
  trigger: (typeof HISTORY_TRIGGERS)[number] | "all"
}

export function historyFilterOf(
  sp: Record<string, string | undefined>,
): HistoryFilter {
  const page = Number(sp.page)
  return {
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    status: (HISTORY_STATUSES as readonly string[]).includes(sp.status ?? "")
      ? (sp.status as HistoryFilter["status"])
      : "all",
    trigger: (HISTORY_TRIGGERS as readonly string[]).includes(sp.trigger ?? "")
      ? (sp.trigger as HistoryFilter["trigger"])
      : "all",
  }
}

/** 연결 상세 탭(?tab=) — 시안 SC-6.2 탭 셋 */
export const DETAIL_TABS = ["overview", "history", "settings"] as const
export type DetailTab = (typeof DETAIL_TABS)[number]
export const detailTabOf = (v: string | undefined): DetailTab =>
  (DETAIL_TABS as readonly string[]).includes(v ?? "")
    ? (v as DetailTab)
    : "overview"

/** 파일로 넣는 곳의 칸(종류마다 — 쓰기 층 lib/ops/files.ts FILE_HEADERS의 키) */
export const FILE_FIELDS = {
  sales: ["day", "key", "amount", "orders"],
  ad: ["day", "key", "amount", "impressions", "clicks"],
} as const
export type FileField = (typeof FILE_FIELDS)["ad" | "sales"][number]
/** 손 입력 한 번의 줄 수 상한(쓰기 층 MANUAL_ROWS_MAX와 같음) */
export const MANUAL_ROWS_LIMIT = 200
