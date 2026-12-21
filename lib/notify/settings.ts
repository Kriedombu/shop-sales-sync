// SC-8 알림 · 보고의 쓰기(먼저 순서 8 · 결정 8-4 ① · REQ-23 · REQ-28 · REQ-33): 알림 설정 · 웹훅 받는 곳 · 모의 수신함 만들기 ·
// 읽음 표시. 웹훅 주소는 모의 수신함 꼴만(E35 — 다른 서버로 요청을 보내게 만들지 않음 · 서버 쪽 요청 위조 막기)
import type { FieldError } from "../settings/rules"
import {
  invalid,
  logAction,
  ok,
  sameJson,
  type OpsResult,
  type Who,
} from "../ops/common"
import { NOTIFICATION_KINDS, type NotificationKind } from "./notify.mjs"

export const ANOMALY_METRICS = ["sales", "ad_cost", "roas"] as const
export const ANOMALY_PCT = { min: 5, max: 500 } as const
export const READ_IDS_MAX = 200

const INBOX_PATH = /^\/mock\/inbox\/([a-z][a-z0-9]{0,15})-([A-Za-z0-9_-]{22})$/

/** 웹훅 주소 → 모의 수신함 키(꼴이 아니거나 다른 고객사 키면 null) */
export function inboxKeyOf(url: string, tenant: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  const allowed = [process.env.APP_ORIGIN, process.env.MOCK_BASE_URL]
    .filter((x): x is string => Boolean(x))
    .map((x) => new URL(x).origin)
  if (!allowed.includes(u.origin) || u.search || u.hash) return null
  const m = INBOX_PATH.exec(u.pathname)
  if (!m || m[1] !== tenant) return null
  return `${m[1]}-${m[2]}`
}

const isInt = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max

/** 알림 설정 한 줄(종류 · 켜고 끄기 · 매개변수) */
export async function setNotifyRule(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ ok: true }>> {
  const i = (input ?? {}) as Record<string, unknown>
  const errors: FieldError[] = []
  const kind = i.kind as NotificationKind
  if (!NOTIFICATION_KINDS.includes(kind))
    errors.push({ field: "kind", code: "unknown" })
  if (typeof i.enabled !== "boolean")
    errors.push({ field: "enabled", code: "required" })
  let params: Record<string, unknown> | null = null
  if (kind === "anomaly") {
    const p = (i.params ?? {}) as Record<string, unknown>
    if (!ANOMALY_METRICS.includes(p.metric as (typeof ANOMALY_METRICS)[number]))
      errors.push({ field: "metric", code: "unknown" })
    if (!isInt(p.pct, ANOMALY_PCT.min, ANOMALY_PCT.max))
      errors.push({ field: "pct", code: "range" })
    params = { metric: p.metric, pct: p.pct }
  } else if (kind === "report_daily" || kind === "report_weekly") {
    const p = (i.params ?? {}) as Record<string, unknown>
    if (!isInt(p.hour, 0, 23)) errors.push({ field: "hour", code: "range" })
    params = { hour: p.hour }
  } else if (i.params !== undefined && i.params !== null)
    errors.push({ field: "params", code: "unknown" })
  if (errors.length) return invalid(errors)
  return who.db.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO notification_rule (kind, enabled, params, updated_by, updated_at)
      VALUES (${kind}::notification_kind, ${i.enabled as boolean}, ${JSON.stringify(params ?? {})}::jsonb,
        ${who.operatorId}, clock_timestamp())
      ON CONFLICT (kind) DO UPDATE SET enabled = excluded.enabled,
        params = CASE WHEN ${params === null} THEN notification_rule.params ELSE excluded.params END,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    await logAction(tx, who, requestId, "notify.rule", {
      kind,
      enabled: i.enabled,
      ...(params ? { params } : {}),
    })
    return ok({ ok: true as const })
  })
}

/** 웹훅 받는 곳(고객사마다 하나) — null이면 끔 */
export async function setWebhook(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ ok: true }>> {
  const url = (input as { url?: unknown } | null)?.url
  if (url !== null && typeof url !== "string")
    return invalid([{ field: "url", code: "required" }])
  if (typeof url === "string" && !inboxKeyOf(url, who.tenant))
    return invalid([{ field: "url", code: "format" }])
  return who.db.$transaction(async (tx) => {
    if (url === null)
      await tx.$executeRaw`UPDATE webhook_endpoint SET enabled = false`
    else
      await tx.$executeRaw`
        INSERT INTO webhook_endpoint (url, enabled, created_by) VALUES (${url}, true, ${who.operatorId})
        ON CONFLICT ((true)) DO UPDATE SET url = excluded.url, enabled = true`
    await logAction(tx, who, requestId, "notify.webhook", {
      on: url !== null,
    })
    return ok({ ok: true as const })
  })
}

/**
 * 모의 수신함 만들기: 모의 서버 관리 주소로 키를 받고(트랜잭션 밖 · MOCK_ADMIN_KEY) 그 주소를 웹훅 받는 곳으로
 */
export async function createMockInbox(
  who: Who,
  requestId: string,
): Promise<OpsResult<{ url: string }>> {
  const base = process.env.MOCK_BASE_URL
  const adminKey = process.env.MOCK_ADMIN_KEY
  const origin = process.env.APP_ORIGIN ?? base
  if (!base || !adminKey || !origin) throw new Error("모의 서버 설정이 없음")
  const r = await fetch(`${base}/mock/_admin/inbox`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${adminKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tenant: who.tenant }),
    signal: AbortSignal.timeout(5000),
  })
  if (r.status !== 201) throw new Error(`모의 수신함을 만들지 못함 ${r.status}`)
  const { key } = (await r.json()) as { key: string }
  const url = `${new URL(origin).origin}/mock/inbox/${key}`
  const set = await setWebhook(who, requestId, { url })
  return set.ok ? ok({ url }) : set
}

/** 읽음 표시(조회자도 — 내 표시만). 이미 읽은 것은 다시 세지 않음 */
export async function readNotifications(
  who: Who,
  input: unknown,
): Promise<OpsResult<{ read: number }>> {
  const i = (input ?? {}) as { ids?: unknown; all?: unknown }
  if (i.all === true) {
    const n = await who.db.$executeRaw`
      INSERT INTO notification_read (operator_id, notification_id)
      SELECT ${who.operatorId}, id FROM notification
      ON CONFLICT DO NOTHING`
    return ok({ read: n })
  }
  if (
    !Array.isArray(i.ids) ||
    i.ids.length === 0 ||
    i.ids.length > READ_IDS_MAX ||
    !i.ids.every((x) => typeof x === "string" && /^\d{1,18}$/.test(x))
  )
    return invalid([{ field: "ids", code: "format" }])
  const n = await who.db.$executeRaw`
    INSERT INTO notification_read (operator_id, notification_id)
    SELECT ${who.operatorId}, id FROM notification WHERE id = ANY(${i.ids as string[]}::bigint[])
    ON CONFLICT DO NOTHING`
  return ok({ read: n })
}

type RuleIn = {
  kind: NotificationKind
  enabled: boolean
  params: Record<string, unknown> | null
}

/**
 * 알림 · 보고 설정 한꺼번에(SC-8 「저장」 하나) — 규칙 다섯 · 웹훅을 모두 검사한 뒤 한 트랜잭션에서 바꾼다.
 * 칸 이름은 화면 칸(`anomaly.pct` 등) · 바뀐 규칙 · 웹훅만 사람 행동 기록에 한 줄씩
 */
export async function saveNotifySettings(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ changed: number }>> {
  const i = (input ?? {}) as Record<string, unknown>
  const o = (v: unknown) => (v ?? {}) as Record<string, unknown>
  const errors: FieldError[] = []
  const bool = (v: unknown, field: string) => {
    if (typeof v !== "boolean") errors.push({ field, code: "required" })
    return v === true
  }
  const a = o(i.anomaly)
  const d = o(i.daily)
  const w = o(i.weekly)
  const h = o(i.webhook)
  const rules: RuleIn[] = [
    {
      kind: "job_failed_final",
      enabled: bool(i.failure, "failure"),
      params: null,
    },
    {
      kind: "source_auto_paused",
      enabled: bool(i.autoPaused, "autoPaused"),
      params: null,
    },
    // 입금 안 맞음(뒤 순서 13) — 입력에 없으면 그대로 둠(이 칸이 없던 저장과 같은 결과)
    ...(i.recon === undefined
      ? []
      : [
          {
            kind: "recon_mismatch" as const,
            enabled: bool(i.recon, "recon"),
            params: null,
          },
        ]),
    {
      kind: "anomaly",
      enabled: bool(a.enabled, "anomaly.enabled"),
      params: { metric: a.metric, pct: a.pct },
    },
    {
      kind: "report_daily",
      enabled: bool(d.enabled, "daily.enabled"),
      params: { hour: d.hour },
    },
    {
      kind: "report_weekly",
      enabled: bool(w.enabled, "weekly.enabled"),
      params: { hour: w.hour },
    },
  ]
  if (!ANOMALY_METRICS.includes(a.metric as (typeof ANOMALY_METRICS)[number]))
    errors.push({ field: "anomaly.metric", code: "unknown" })
  if (!isInt(a.pct, ANOMALY_PCT.min, ANOMALY_PCT.max))
    errors.push({ field: "anomaly.pct", code: "range" })
  if (!isInt(d.hour, 0, 23)) errors.push({ field: "daily.hour", code: "range" })
  if (!isInt(w.hour, 0, 23))
    errors.push({ field: "weekly.hour", code: "range" })
  const hookOn = bool(h.enabled, "webhook.enabled")
  const url = typeof h.url === "string" ? h.url.trim() : ""
  if (hookOn && url === "")
    errors.push({ field: "webhook.url", code: "required" })
  else if (url !== "" && !inboxKeyOf(url, who.tenant))
    errors.push({ field: "webhook.url", code: "format" })
  if (errors.length) return invalid(errors)
  return who.db.$transaction(async (tx) => {
    const before = await tx.$queryRaw<
      { kind: NotificationKind; enabled: boolean; params: unknown }[]
    >`SELECT kind::text AS kind, enabled, params FROM notification_rule FOR UPDATE`
    let changed = 0
    for (const r of rules) {
      const was = before.find((b) => b.kind === r.kind)
      const params = r.params ?? (was?.params as Record<string, unknown>) ?? {}
      if (
        was &&
        was.enabled === r.enabled &&
        sameJson(was.params ?? {}, params)
      )
        continue
      await tx.$executeRaw`
        INSERT INTO notification_rule (kind, enabled, params, updated_by, updated_at)
        VALUES (${r.kind}::notification_kind, ${r.enabled}, ${JSON.stringify(params)}::jsonb,
          ${who.operatorId}, clock_timestamp())
        ON CONFLICT (kind) DO UPDATE SET enabled = excluded.enabled, params = excluded.params,
          updated_by = excluded.updated_by, updated_at = excluded.updated_at`
      await logAction(tx, who, requestId, "notify.rule", {
        kind: r.kind,
        enabled: r.enabled,
        ...(r.params ? { params } : {}),
      })
      changed++
    }
    const [hook] = await tx.$queryRaw<{ url: string; enabled: boolean }[]>`
      SELECT url, enabled FROM webhook_endpoint LIMIT 1 FOR UPDATE`
    const want = url === "" ? null : url
    const same = hook
      ? hook.enabled === hookOn && (want === null || hook.url === want)
      : !hookOn // 받는 곳이 없고 꺼 둠 — 적은 주소는 켤 때 씀
    if (!same) {
      if (want === null || !hookOn) {
        await tx.$executeRaw`UPDATE webhook_endpoint SET enabled = false`
        if (want !== null)
          await tx.$executeRaw`UPDATE webhook_endpoint SET url = ${want}`
      } else
        await tx.$executeRaw`
          INSERT INTO webhook_endpoint (url, enabled, created_by) VALUES (${want}, true, ${who.operatorId})
          ON CONFLICT ((true)) DO UPDATE SET url = excluded.url, enabled = true`
      await logAction(tx, who, requestId, "notify.webhook", { on: hookOn })
      changed++
    }
    return ok({ changed })
  })
}
