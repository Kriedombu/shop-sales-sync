// SC-8 알림 읽기(docs/spec/screens.md SC-8 · REQ-23 · REQ-28 · REQ-33 · REQ-40 · 결정 8-4 ①)
// - 알림함: 최근 50개(NOTES_KEEP) · 읽음은 사람마다(notification_read) · 종류 갈래로 거름 · 누르면 가는 곳은 주제(subject)로
// - 설정: 알림 규칙 다섯 · 웹훅 받는 곳 하나 · 보내지 못한 웹훅 수(대기 · 버림)
import type { Session } from "../auth/session-core"
import {
  NOTES_KEEP,
  noteBody,
  noteGroup,
  noteHref,
  type NoteKind,
  type NoteRow,
  type NoteState,
  type NotesQuery,
  type NotifySettings,
} from "./notifications-query"

export * from "./notifications-query"

type Raw = {
  id: string
  kind: NoteKind
  title: string
  body: string
  subject: unknown
  created_at: Date
  unread: boolean
} & NoteState

export type NotesPage = {
  rows: NoteRow[]
  /** 거른 결과 수(최근 50개 안) */
  total: number
  /** 보관한 전체 수 · 그중 안 읽은 수(최근 50개 안) */
  all: number
  unread: number
}

/** 알림함 — 최근 50개 중 거른 것 · 앞에서 shown개 */
export async function listNotes(
  s: Pick<Session, "db" | "operatorId">,
  q: NotesQuery,
): Promise<NotesPage> {
  const raw = await s.db.$queryRaw<Raw[]>`
    SELECT n.id::text, n.kind::text AS kind, n.title, n.body, n.subject, n.created_at,
      NOT EXISTS (SELECT 1 FROM notification_read r WHERE r.notification_id = n.id AND r.operator_id = ${s.operatorId}) AS unread,
      -- 지금 상태(R-347 — 저장한 안내 글은 그 뒤 다시 돌림 · 다시 켬 · 처리를 따르지 않음)
      CASE WHEN n.kind = 'job_failed_final' THEN
        (SELECT CASE WHEN j.status = 'failed_final' AND j.acked_at IS NOT NULL THEN 'acked' ELSE j.status::text END
         FROM collect_job j WHERE j.id::text = n.subject->>'job') END AS job_state,
      CASE WHEN n.kind = 'source_auto_paused' THEN
        (SELECT a.paused_at IS NOT NULL FROM source_account a WHERE a.id::text = n.subject->>'account') END AS paused,
      CASE WHEN n.kind = 'recon_mismatch' AND jsonb_typeof(n.subject->'caseIds') = 'array' THEN
        (SELECT count(*)::int FROM recon_case c
         WHERE c.id::text IN (SELECT jsonb_array_elements_text(n.subject->'caseIds'))
           AND c.resolved_at IS NULL
           AND c.status IN ('missing', 'amount_diff', 'duplicate', 'ambiguous', 'no_statement')) END AS open_cases
    FROM notification n ORDER BY n.created_at DESC, n.id DESC LIMIT ${NOTES_KEEP}`
  const [{ n }] = await s.db.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM notification`
  const hit = raw.filter((r) =>
    q.filter === "all"
      ? true
      : q.filter === "unread"
        ? r.unread
        : noteGroup(r.kind) === q.filter,
  )
  return {
    rows: hit.slice(0, q.shown).map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      body: noteBody(r.kind, r.body, r.subject, r),
      href: noteHref(r.kind, r.subject),
      createdAt: r.created_at.toISOString(),
      unread: r.unread,
    })),
    total: hit.length,
    all: n,
    unread: raw.filter((r) => r.unread).length,
  }
}

/** 셸 메뉴 「알림 N」 — 최근 50개 중 안 읽은 수 */
export async function unreadCount(
  s: Pick<Session, "db" | "operatorId">,
): Promise<number> {
  const [{ n }] = await s.db.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM (
      SELECT n.id FROM notification n ORDER BY n.created_at DESC, n.id DESC LIMIT ${NOTES_KEEP}
    ) x WHERE NOT EXISTS (
      SELECT 1 FROM notification_read r WHERE r.notification_id = x.id AND r.operator_id = ${s.operatorId})`
  return n
}

const METRICS = ["sales", "ad_cost", "roas"] as const
const hourOf = (p: unknown, d: number) => {
  const h = (p as { hour?: unknown } | null)?.hour
  return typeof h === "number" && Number.isInteger(h) && h >= 0 && h <= 23
    ? h
    : d
}

/** 알림 · 보고 설정 */
export async function notifySettings(
  s: Pick<Session, "db">,
): Promise<NotifySettings> {
  const rules = await s.db.$queryRaw<
    { kind: NoteKind; enabled: boolean; params: unknown }[]
  >`SELECT kind::text AS kind, enabled, params FROM notification_rule`
  const rule = (k: NoteKind) => rules.find((r) => r.kind === k)
  const a = (rule("anomaly")?.params ?? {}) as {
    metric?: unknown
    pct?: unknown
  }
  const [hook] = await s.db.$queryRaw<{ url: string; enabled: boolean }[]>`
    SELECT url, enabled FROM webhook_endpoint LIMIT 1`
  const [d] = await s.db.$queryRaw<{ pending: number; failed: number }[]>`
    SELECT count(*) FILTER (WHERE d.status = 'pending')::int AS pending,
      count(*) FILTER (WHERE d.status = 'failed')::int AS failed
    FROM webhook_delivery d JOIN webhook_endpoint e ON e.id = d.endpoint_id WHERE e.enabled`
  return {
    failure: rule("job_failed_final")?.enabled ?? true,
    autoPaused: rule("source_auto_paused")?.enabled ?? true,
    recon: rule("recon_mismatch")?.enabled ?? true,
    anomaly: {
      enabled: rule("anomaly")?.enabled ?? false,
      metric: (METRICS as readonly unknown[]).includes(a.metric)
        ? (a.metric as NotifySettings["anomaly"]["metric"])
        : "sales",
      pct: typeof a.pct === "number" ? a.pct : 30,
    },
    daily: {
      enabled: rule("report_daily")?.enabled ?? false,
      hour: hourOf(rule("report_daily")?.params, 7),
    },
    weekly: {
      enabled: rule("report_weekly")?.enabled ?? false,
      hour: hourOf(rule("report_weekly")?.params, 7),
    },
    webhook: hook ? { url: hook.url, enabled: hook.enabled } : null,
    pending: d?.pending ?? 0,
    failed: d?.failed ?? 0,
  }
}
