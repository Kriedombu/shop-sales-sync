// 연결 쪽 쓰기(SC-6 — 먼저 순서 8 · 결정 8-3 · 8-6 ①): 멈춤 · 다시 켜기 · 저절로 멈춤 기준 · 시험 연결 · 다시 연결 ·
// 파일로 넣는 곳 더하기. 시험 연결은 트랜잭션 밖에서 모의 서버를 한 번 부르고, 저장은 그 뒤 한 트랜잭션(E38)
import { REQUEST_TIMEOUT_MS } from "../collect/config.mjs"
import { probe, PROBE_SOURCES } from "../collect/probe.mjs"
import type { FieldError } from "../settings/rules"
import {
  conflict,
  invalid,
  isUuid,
  jobEvent,
  logAction,
  notFound,
  ok,
  type OpsResult,
  type Who,
} from "./common"

/** 저절로 멈춤 기준의 범위(data-model CHECK와 같음) */
export const AUTO_PAUSE_MIN = 1
export const AUTO_PAUSE_MAX = 10
/** 파일 곳 이름 길이 */
export const FILE_NAME_MAX = 30

/** 시험 연결의 HTTP 틀(주소는 서버 환경 변수 — 화면 입력으로 바꾸지 못함) */
export function probeHttp() {
  const baseUrl = process.env.MOCK_BASE_URL
  if (!baseUrl) throw new Error("MOCK_BASE_URL이 없음")
  return {
    baseUrl,
    timeoutMs: REQUEST_TIMEOUT_MS,
    remainingMs: () => 30_000,
    sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  }
}

type AccountRow = {
  id: string
  source_code: string
  transport: string
  paused_at: Date | null
}

async function lockAccount(
  tx: Parameters<Parameters<Who["db"]["$transaction"]>[0]>[0],
  accountId: string,
): Promise<AccountRow | undefined> {
  const rows: AccountRow[] = await tx.$queryRaw`
    SELECT a.id::text, a.source_code, s.transport::text AS transport, a.paused_at
    FROM source_account a JOIN source s ON s.code = a.source_code
    WHERE a.id = ${accountId}::uuid FOR UPDATE OF a`
  return rows[0]
}

const accountIdOf = (input: unknown) =>
  (input as { accountId?: unknown } | null)?.accountId

/** 멈추기(REQ-34 · T-66): 이미 멈췄으면 그 시각(기록 0줄) */
export async function pauseSource(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ pausedAt: string }>> {
  const accountId = accountIdOf(input)
  if (!isUuid(accountId)) return notFound()
  return who.db.$transaction(async (tx) => {
    const a = await lockAccount(tx, accountId)
    if (!a) return notFound()
    if (a.paused_at) return ok({ pausedAt: a.paused_at.toISOString() })
    const r: { at: Date }[] = await tx.$queryRaw`
      UPDATE source_account SET paused_at = clock_timestamp(), paused_by = ${who.operatorId}, pause_reason = 'manual'
      WHERE id = ${accountId}::uuid RETURNING paused_at AS at`
    await logAction(tx, who, requestId, "source.pause", { accountId })
    return ok({ pausedAt: r[0].at.toISOString() })
  })
}

/** 다시 켜기: 연속 실패 0 · 커서 · 워터마크는 그대로라 멈춘 곳부터 이어 받음(T-66) */
export async function resumeSource(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ ok: true }>> {
  const accountId = accountIdOf(input)
  if (!isUuid(accountId)) return notFound()
  return who.db.$transaction(async (tx) => {
    const a = await lockAccount(tx, accountId)
    if (!a) return notFound()
    if (!a.paused_at) return ok({ ok: true as const })
    await tx.$executeRaw`
      UPDATE source_account SET paused_at = NULL, paused_by = NULL, pause_reason = NULL, consecutive_failures = 0
      WHERE id = ${accountId}::uuid`
    await logAction(tx, who, requestId, "source.resume", { accountId })
    return ok({ ok: true as const })
  })
}

/** 저절로 멈춤 기준(1-10) */
export async function setAutoPause(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ ok: true }>> {
  const i = (input ?? {}) as { accountId?: unknown; threshold?: unknown }
  if (
    typeof i.threshold !== "number" ||
    !Number.isInteger(i.threshold) ||
    i.threshold < AUTO_PAUSE_MIN ||
    i.threshold > AUTO_PAUSE_MAX
  )
    return invalid([{ field: "threshold", code: "range" }])
  if (!isUuid(i.accountId)) return notFound()
  const accountId = i.accountId
  const threshold = i.threshold
  return who.db.$transaction(async (tx) => {
    const a = await lockAccount(tx, accountId)
    if (!a || a.transport !== "api") return notFound()
    await tx.$executeRaw`
      UPDATE source_account SET auto_pause_threshold = ${threshold} WHERE id = ${accountId}::uuid`
    await logAction(tx, who, requestId, "source.threshold", {
      accountId,
      threshold,
    })
    return ok({ ok: true as const })
  })
}

type CredInput = { clientId: string; secret: string }

function credErrors(i: Record<string, unknown>): FieldError[] {
  const errors: FieldError[] = []
  for (const f of ["clientId", "secret"] as const) {
    const v = i[f]
    if (typeof v !== "string" || v.trim() === "")
      errors.push({ field: f, code: "required" })
    else if (v.length > 200) errors.push({ field: f, code: "range" })
  }
  return errors
}

/**
 * 시험 연결(REQ-37 · T-69): 저장 0. accountId가 있으면 그 계정의 곳 · (매체 G) 저장된 갱신 토큰을 쓴다
 */
export async function testConnection(
  who: Who,
  input: unknown,
  http = probeHttp(),
): Promise<
  OpsResult<{ ok: boolean; error?: "auth" | "unreachable" }> & {
    source?: string
  }
> {
  const i = (input ?? {}) as Record<string, unknown>
  const errors = credErrors(i)
  let source = typeof i.source === "string" ? i.source : ""
  let refresh: string | null = null
  if (i.accountId !== undefined && i.accountId !== null) {
    if (!isUuid(i.accountId)) return notFound()
    const r: { source_code: string; refresh_token: string | null }[] = await who
      .db.$queryRaw`
        SELECT a.source_code, c.refresh_token FROM source_account a
        LEFT JOIN source_credential c ON c.account_id = a.id WHERE a.id = ${i.accountId}::uuid`
    if (!r[0]) return notFound()
    source = r[0].source_code
    refresh = r[0].refresh_token
  }
  if (!PROBE_SOURCES.includes(source))
    errors.push({ field: "source", code: "unknown" })
  if (errors.length) return invalid(errors)
  const c = i as unknown as CredInput
  const r = await probe(http, source, {
    clientId: c.clientId.trim(),
    secret: c.secret.trim(),
    refreshToken: refresh,
  })
  return ok(r.ok ? { ok: true } : { ok: false, error: r.error })
}

/**
 * 다시 연결(REQ-37 · T-69 · E38): 시험 연결이 맞을 때만 저장 · 토큰 비움 ·
 * auth_invalid로 끝내 실패한 그 계정의 작업은 다시 대기로(재시도 0 · 커서 그대로)
 */
export async function reconnectSource(
  who: Who,
  requestId: string,
  input: unknown,
  http = probeHttp(),
): Promise<OpsResult<{ ok: true; requeued: number }>> {
  const i = (input ?? {}) as Record<string, unknown>
  if (!isUuid(i.accountId)) return notFound()
  const t = await testConnection(
    who,
    { accountId: i.accountId, clientId: i.clientId, secret: i.secret },
    http,
  )
  if (!t.ok) return t
  if (!t.data.ok) return invalid([], t.data.error)
  const accountId = i.accountId
  const c = i as unknown as CredInput
  return who.db.$transaction(async (tx) => {
    const a = await lockAccount(tx, accountId)
    if (!a || a.transport !== "api") return notFound()
    await tx.$executeRaw`
      UPDATE source_credential SET client_id = ${c.clientId.trim()}, secret = ${c.secret.trim()},
        access_token = NULL, access_expires_at = NULL, updated_at = clock_timestamp()
      WHERE account_id = ${accountId}::uuid`
    const jobs: { id: string; lease_no: number; attempts: number }[] =
      await tx.$queryRaw`
        UPDATE collect_job SET status = 'queued', attempts = 0, next_run_at = clock_timestamp(),
          finished_at = NULL, lease_until = NULL, leased_by = NULL
        WHERE account_id = ${accountId}::uuid AND status = 'failed_final' AND last_error_type = 'auth_invalid'
        RETURNING id::text, lease_no, 0 AS attempts`
    for (const j of jobs)
      await jobEvent(tx, who, requestId, j, "rerun", {
        by: who.operatorId,
        reason: "reconnect",
      })
    // 비밀은 기록에 남기지 않는다
    await logAction(tx, who, requestId, "source.reconnect", {
      accountId,
      requeued: jobs.length,
    })
    return ok({ ok: true as const, requeued: jobs.length })
  })
}

/** 파일로 넣는 곳 더하기(결정 8-6 ①): 브랜드 × 종류마다 하나 */
export async function addFileSource(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ accountId: string }>> {
  const i = (input ?? {}) as Record<string, unknown>
  const errors: FieldError[] = []
  const name = typeof i.name === "string" ? i.name.trim() : ""
  if (name === "") errors.push({ field: "name", code: "required" })
  else if ([...name].length > FILE_NAME_MAX)
    errors.push({ field: "name", code: "range" })
  if (i.kind !== "sales" && i.kind !== "ad")
    errors.push({ field: "kind", code: "unknown" })
  if (typeof i.brand !== "string")
    errors.push({ field: "brand", code: "required" })
  else {
    const b: { n: number }[] = await who.db
      .$queryRaw`SELECT count(*)::int AS n FROM brand WHERE id = ${i.brand}`
    if (b[0].n === 0) errors.push({ field: "brand", code: "unknown" })
  }
  if (errors.length) return invalid(errors)
  const code = i.kind === "sales" ? "file-sales" : "file-ad"
  const brand = i.brand as string
  return who.db.$transaction(async (tx) => {
    const r: { id: string }[] = await tx.$queryRaw`
      INSERT INTO source_account (brand_id, source_code, display_name)
      VALUES (${brand}, ${code}, ${name})
      ON CONFLICT (brand_id, source_code) DO NOTHING RETURNING id::text`
    if (!r[0]) return conflict("file_source_exists")
    await logAction(tx, who, requestId, "source.connect", {
      accountId: r[0].id,
      brand,
      source: code,
      name,
    })
    return ok({ accountId: r[0].id })
  })
}
