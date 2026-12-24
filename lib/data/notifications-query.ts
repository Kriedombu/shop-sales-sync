// SC-8 알림 — 화면(클라이언트)과 서버가 함께 쓰는 순수 값 · 주소 거르기(DB · Prisma를 가져오지 않음)
// DB 읽기는 lib/data/notifications.ts(이 파일을 다시 내보냄)
import { COPY } from "../../app/copy"

/** 알림함에 보이는 최근 알림 수(명세 SC-8.1 「최근 50개까지」) */
export const NOTES_KEEP = 50
/** 한 번에 보이는 수 · 「더 보기」마다 더함 */
export const NOTES_STEP = 15
/** 셸 메뉴 · 머리 배지의 안 읽은 수 상한(넘으면 「9+」) */
export const UNREAD_CAP = 9

export const NOTE_FILTERS = [
  "all",
  "unread",
  "fail",
  "anomaly",
  "report",
] as const
export type NoteFilter = (typeof NOTE_FILTERS)[number]

export type NotesQuery = { filter: NoteFilter; shown: number }

/** 주소(?filter=&shown=) → 거르기(모르는 값은 기본) */
export function notesQueryOf(
  sp: Record<string, string | undefined>,
): NotesQuery {
  const filter = (NOTE_FILTERS as readonly string[]).includes(sp.filter ?? "")
    ? (sp.filter as NoteFilter)
    : "all"
  const n = Number(sp.shown)
  const shown =
    Number.isInteger(n) && n >= NOTES_STEP
      ? Math.min(NOTES_KEEP, Math.ceil(n / NOTES_STEP) * NOTES_STEP)
      : NOTES_STEP
  return { filter, shown }
}

/** 거르기 → 주소 뒤(기본값은 뺌) */
export function notesSearch(q: NotesQuery, over: Partial<NotesQuery> = {}) {
  const g = { ...q, ...over }
  const p = new URLSearchParams()
  if (g.filter !== "all") p.set("filter", g.filter)
  if (g.shown > NOTES_STEP) p.set("shown", String(g.shown))
  const s = p.toString()
  return s ? `?${s}` : ""
}

/** 안 읽은 수 글(0이면 null · 9 넘으면 「9+」) */
export const unreadText = (n: number) =>
  n <= 0 ? null : n > UNREAD_CAP ? `${UNREAD_CAP}+` : String(n)

export type NoteKind =
  | "job_failed_final"
  | "source_auto_paused"
  | "anomaly"
  | "report_daily"
  | "report_weekly"
  | "recon_mismatch"

export type NoteRow = {
  id: string
  kind: NoteKind
  title: string
  body: string
  /** 누르면 가는 곳(작업 서랍 · 연결 · 통합 매출 기간) */
  href: string
  createdAt: string
  unread: boolean
}

/** 읽을 때 본 그 알림 대상의 지금 상태(종류에 맞는 칸만 값 · 대상이 없으면 null) */
export type NoteState = {
  /** 끝내 실패 알림의 작업: job_status · 끝내 실패에 확인함이 있으면 acked */
  job_state: string | null
  /** 자동 멈춤 알림의 연결이 아직 멈춰 있나 */
  paused: boolean | null
  /** 입금 불일치 알림의 건 가운데 아직 맞지 않는 수 */
  open_cases: number | null
}

/** 저장한 본문의 첫 문장(사실 — 「오류 유형 … · 시도 N번」 등) */
const factOf = (body: string) => {
  const i = body.indexOf(". ")
  return i < 0 ? body.replace(/\.?$/, ".") : body.slice(0, i + 1)
}

/**
 * 화면의 알림 본문 = 저장한 사실 + 지금 상태로 고른 안내(app/copy.ts · R-347).
 * 저장한 본문은 웹훅으로 보낸 글이라 그대로 두고, 안내(「…하십시오」)만 읽을 때 다시 고른다 —
 * 그 뒤 다시 돌려 끝난 작업 · 다시 켠 연결 · 처리한 입금 건에 지난 안내가 남지 않고, 안내 글을 고치면 옛 줄도 따른다
 */
export function noteBody(
  kind: NoteKind,
  body: string,
  subject: unknown,
  st: NoteState,
): string {
  const N = COPY.screens.notes.now
  const fact = factOf(body)
  if (kind === "job_failed_final") {
    const s = st.job_state
    const tail =
      s === null
        ? N.jobGone
        : s === "done"
          ? N.jobDone
          : s === "acked"
            ? N.jobAcked
            : s === "cancelled"
              ? N.jobCancelled
              : s === "failed_final"
                ? N.jobOpen
                : N.jobRunning
    return `${fact} ${tail}`
  }
  if (kind === "source_auto_paused")
    return `${fact} ${st.paused === false ? N.pausedResumed : st.paused === null ? N.pausedGone : N.pausedOpen}`
  if (kind === "recon_mismatch") {
    const x = (subject ?? {}) as { caseIds?: unknown }
    const n = Array.isArray(x.caseIds) ? x.caseIds.length : 0
    const left = st.open_cases ?? 0
    return `${fact} ${left === 0 ? N.reconDone : N.reconOpen(left, n)}`
  }
  return body
}

/** 알림 종류 → 거르기 갈래 */
export const noteGroup = (
  k: NoteKind,
): Exclude<NoteFilter, "all" | "unread"> =>
  k === "anomaly" || k === "recon_mismatch"
    ? "anomaly"
    : k === "report_daily" || k === "report_weekly"
      ? "report"
      : "fail"

const DAY = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const BRAND = /^[a-z0-9]{1,16}$/

/** 알림 주제(subject) → 누르면 가는 곳. 모르는 꼴이면 알림함 그대로 */
export function noteHref(kind: NoteKind, subject: unknown): string {
  const x = (subject ?? {}) as Record<string, unknown>
  const s = (k: string) => (typeof x[k] === "string" ? (x[k] as string) : "")
  if (kind === "job_failed_final" && UUID.test(s("job")))
    return `/collect?job=${s("job")}`
  if (kind === "source_auto_paused" && UUID.test(s("account")))
    return `/connections/${s("account")}`
  if (kind === "anomaly" && DAY.test(s("day"))) {
    const brand = BRAND.test(s("brand")) ? `&brand=${s("brand")}` : ""
    return `/?from=${s("day")}&to=${s("day")}${brand}`
  }
  if (
    (kind === "report_daily" || kind === "report_weekly") &&
    DAY.test(s("from")) &&
    DAY.test(s("to"))
  )
    return `/?from=${s("from")}&to=${s("to")}`
  // 입금 안 맞음(뒤 순서 13) — 건이 하나면 그 건 서랍 · 여럿이면 안 맞음 탭
  if (kind === "recon_mismatch") {
    const ids = Array.isArray(x.caseIds) ? x.caseIds : []
    return ids.length === 1 && typeof ids[0] === "string" && UUID.test(ids[0])
      ? `/recon?case=${ids[0]}`
      : "/recon"
  }
  return "/notifications"
}

/** 알림 설정 화면이 읽는 것 */
export type NotifySettings = {
  failure: boolean
  autoPaused: boolean
  /** 입금 안 맞음(뒤 순서 13 · D-047 13-8) */
  recon: boolean
  anomaly: {
    enabled: boolean
    metric: "sales" | "ad_cost" | "roas"
    pct: number
  }
  daily: { enabled: boolean; hour: number }
  weekly: { enabled: boolean; hour: number }
  webhook: { url: string; enabled: boolean } | null
  /** 보내지 못한 웹훅(대기 · 다시 보낼 것) · 버린 것(5번 실패) */
  pending: number
  failed: number
}
