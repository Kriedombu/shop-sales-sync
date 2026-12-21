// 연결 쪽 쓰기(SC-6 — 먼저 순서 8 · 결정 8-3 · 8-6 ①): 멈춤 · 다시 켜기 · 저절로 멈춤 기준 · 시험 연결 · 다시 연결 ·
// 파일로 넣는 곳 더하기 · 비밀 다시 만들기(모의 곳). 시험 연결은 트랜잭션 밖에서 모의 서버를 한 번 부르고, 저장은 그 뒤 한 트랜잭션(E38)
import { REQUEST_TIMEOUT_MS } from "../collect/config.mjs"
import { bankAccountList, probe, PROBE_SOURCES } from "../collect/probe.mjs"
import { AllPaused } from "../collect/errors.mjs"
import { enqueue } from "../collect/queue.mjs"
import { addDays, isDay, kstDay, kstStart } from "../collect/time.mjs"
import { AUTO_PAUSE_MAX, AUTO_PAUSE_MIN } from "../data/connections-query"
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
import { adminCall, FaultAdminError, mockAdmin, type MockAdmin } from "./faults"

/** 저절로 멈춤 기준의 범위(data-model CHECK와 같음) */
export { AUTO_PAUSE_MAX, AUTO_PAUSE_MIN }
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
  pause_reason: string | null
}

async function lockAccount(
  tx: Parameters<Parameters<Who["db"]["$transaction"]>[0]>[0],
  accountId: string,
): Promise<AccountRow | undefined> {
  const rows: AccountRow[] = await tx.$queryRaw`
    SELECT a.id::text, a.source_code, s.transport::text AS transport, a.paused_at, a.pause_reason::text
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
    // 잇단 끝내 실패로 저절로 멈춘 연결은 다시 연결이 그 원인을 고친 것 — 멈춤도 풀어 바로 이어 받음(J-32 ①).
    // 사람이 멈춘 것(manual)은 그대로 둔다
    const resumed = a.paused_at !== null && a.pause_reason === "auto"
    if (resumed)
      await tx.$executeRaw`
        UPDATE source_account SET paused_at = NULL, paused_by = NULL, pause_reason = NULL, consecutive_failures = 0
        WHERE id = ${accountId}::uuid`
    // 비밀은 기록에 남기지 않는다
    await logAction(tx, who, requestId, "source.reconnect", {
      accountId,
      requeued: jobs.length,
      resumed,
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

/**
 * 비밀 다시 만들기(먼저 순서 8-G · 협업 J-26): 모의 곳의 판매자 센터가 새 비밀을 한 번 준다 — 다시 연결 화면이 칸에 채움.
 * 우리 DB의 자격 증명은 바꾸지 않는다(다시 연결 · 시험 연결이 맞아야 저장). 앞 비밀은 모의 곳에서 바로 못 씀.
 * 파일 곳 · 자격 증명 없음은 칸 오류 · 없는 ID · 다른 고객사 ID는 NOT_FOUND · 모의 서버에 닿지 못하면 FaultAdminError
 * 기록 source.secret 한 줄(비밀은 남기지 않음)
 */
export async function issueSecret(
  who: Who,
  requestId: string,
  input: unknown,
  io: MockAdmin = mockAdmin(),
): Promise<OpsResult<{ clientId: string; secret: string }>> {
  const accountId = accountIdOf(input)
  if (!isUuid(accountId)) return notFound()
  const rows: { transport: string; client_id: string | null }[] = await who.db
    .$queryRaw`
      SELECT s.transport::text AS transport, c.client_id FROM source_account a
      JOIN source s ON s.code = a.source_code
      LEFT JOIN source_credential c ON c.account_id = a.id
      WHERE a.id = ${accountId}::uuid`
  if (!rows[0]) return notFound()
  const clientId = rows[0].client_id
  if (rows[0].transport !== "api" || !clientId)
    return invalid([{ field: "accountId", code: "unknown" }], "file_source")
  const r = await adminCall<{ clientId?: string; secret?: string }>(
    io,
    "POST",
    "/mock/_admin/credentials",
    { tenant: who.tenant, clientId },
  )
  if (r.status === 404) return notFound()
  if (r.status !== 200 || typeof r.body?.secret !== "string")
    throw new FaultAdminError(r.status)
  const secret = r.body.secret
  await who.db.$transaction((tx) =>
    logAction(tx, who, requestId, "source.secret", { accountId }),
  )
  return ok({ clientId, secret })
}

// ── 통장 연결(SC-6.7 · 뒤 순서 13 · 결정 D-048) ──

/** 거래 내역을 받을 시작일 — 오늘부터 이 날 수 전까지(시안 W13 BankAccountsSian 「최대 90일 전까지」) */
export const BANK_FROM_MAX_DAYS = 90
const BANK_CODE = "bank-k"

/** 고객사의 은행 계정(고객사에 하나 · 데모는 시드가 만든 모의은행 K 계정) */
async function bankAccountOf(who: Who) {
  const rows: { id: string; has_cred: boolean }[] = await who.db.$queryRaw`
    SELECT a.id::text, (c.account_id IS NOT NULL) AS has_cred FROM source_account a
    LEFT JOIN source_credential c ON c.account_id = a.id
    WHERE a.source_code = ${BANK_CODE} LIMIT 1`
  return rows[0] ?? null
}

/**
 * 통장 연결 ③ 인증: 빠른조회 자격 증명이 맞으면 그 계정에서 볼 수 있는 계좌 목록(저장 0 — 시험 연결과 같은 꼴).
 * 틀리면 INVALID(까닭 auth) · 은행에 닿지 못하면 INVALID(까닭 unreachable)
 */
export async function bankAccounts(
  who: Who,
  input: unknown,
  http = probeHttp(),
): Promise<
  OpsResult<{
    accountId: string
    items: { id: string; nickname: string; masked: string }[]
  }>
> {
  const i = (input ?? {}) as Record<string, unknown>
  const errors = credErrors(i)
  if (errors.length) return invalid(errors)
  const acc = await bankAccountOf(who)
  if (!acc) return notFound()
  const c = i as unknown as CredInput
  const r = await bankAccountList(http, {
    clientId: c.clientId.trim(),
    secret: c.secret.trim(),
  })
  if (!r.ok) return invalid([], r.error)
  return ok({ accountId: acc.id, items: r.items })
}

/**
 * 통장 연결 ④ 연결: 고른 계좌(1개 이상) · 시작일(오늘부터 90일 전까지) → 자격 증명 저장(다시 연결과 같은 꼴 — 토큰 비움 ·
 * 저절로 멈춤 풀기) → 시작일부터 오늘까지 받기(기간 다시 수집 작업 · 기록 source.connect). 자격이 틀리면 저장 0
 */
export async function connectBank(
  who: Who,
  requestId: string,
  input: unknown,
  http = probeHttp(),
  now = Date.now(),
): Promise<OpsResult<{ accountId: string; jobIds: string[] }>> {
  const i = (input ?? {}) as Record<string, unknown>
  const errors = credErrors(i)
  const today = kstDay(now)
  const picked = Array.isArray(i.accounts) ? i.accounts : []
  if (
    picked.length === 0 ||
    picked.length > 10 ||
    !picked.every((x) => typeof x === "string") ||
    new Set(picked).size !== picked.length
  )
    errors.push({ field: "accounts", code: "required" })
  if (!isDay(i.from)) errors.push({ field: "from", code: "format" })
  else {
    const from = i.from as string
    if (from > today || from < addDays(today, -(BANK_FROM_MAX_DAYS - 1)))
      errors.push({ field: "from", code: "range" })
  }
  if (errors.length) return invalid(errors)
  const acc = await bankAccountOf(who)
  if (!acc) return notFound()
  const c = i as unknown as CredInput
  const cred = { clientId: c.clientId.trim(), secret: c.secret.trim() }
  const list = await bankAccountList(http, cred)
  if (!list.ok) return invalid([], list.error)
  const chosen = list.items.filter((x) => picked.includes(x.id))
  if (chosen.length !== picked.length)
    return invalid([{ field: "accounts", code: "unknown" }])
  const accountId = acc.id
  const from = i.from as string
  await who.db.$transaction(async (tx) => {
    const a = await lockAccount(tx, accountId)
    if (!a) return
    if (acc.has_cred)
      await tx.$executeRaw`
        UPDATE source_credential SET client_id = ${cred.clientId}, secret = ${cred.secret},
          access_token = NULL, access_expires_at = NULL, updated_at = clock_timestamp()
        WHERE account_id = ${accountId}::uuid`
    else
      await tx.$executeRaw`
        INSERT INTO source_credential (account_id, client_id, secret, updated_at)
        VALUES (${accountId}::uuid, ${cred.clientId}, ${cred.secret}, clock_timestamp())`
    if (a.paused_at !== null && a.pause_reason === "auto")
      await tx.$executeRaw`
        UPDATE source_account SET paused_at = NULL, paused_by = NULL, pause_reason = NULL, consecutive_failures = 0
        WHERE id = ${accountId}::uuid`
  })
  try {
    const r = await enqueue(who.db, {
      kind: "recollect",
      requestId,
      operatorId: who.operatorId,
      accountIds: [accountId],
      window: {
        from: new Date(kstStart(from)),
        to: new Date(kstStart(addDays(today, 1))),
      },
      rejectAllPaused: true,
      // 비밀은 기록에 남기지 않는다 · 계좌는 가린 번호만
      action: {
        kind: "source.connect",
        detail: { accountId, accounts: chosen.map((x) => x.masked), from },
      },
      now,
    })
    return ok({ accountId, jobIds: r.jobIds })
  } catch (e) {
    if (e instanceof AllPaused) return conflict("all_paused")
    throw e
  }
}
