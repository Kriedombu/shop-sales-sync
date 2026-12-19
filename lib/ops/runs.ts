// 실행 쪽 쓰기(SC-3 · SC-4 — 먼저 순서 8 · 결정 8-1 · 8-2 · 8-3 ①): 지금 수집 · 기간 다시 수집 · 처음부터 다시 받기 ·
// 다시 돌리기 · 실행 취소 · 확인함. 작업을 넣는 것은 큐의 enqueue 한 트랜잭션(행동 기록 · 멈춘 곳 거절도 그 안)
import { enqueue } from "../collect/queue.mjs"
import { AllPaused, AlreadyRunning } from "../collect/errors.mjs"
import { addDays, isDay, kstDay, kstStart } from "../collect/time.mjs"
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

/** 기간 다시 수집이 한 번에 덮는 가장 긴 날 수(E21) */
export const RECOLLECT_MAX_DAYS = 31

type Skipped = { account_id: string; reason: "paused" }
type Enqueued = {
  triggerId: string
  jobIds: string[]
  skipped: Skipped[]
}

/** 곳 · 브랜드 고르기 → 계정 ID(API 곳만). 모르는 곳 · 파일 곳 · 모르는 브랜드는 칸 오류 */
async function pickAccounts(
  who: Who,
  sources: unknown,
  brand: unknown,
): Promise<{ ids: string[] } | { errors: FieldError[] }> {
  const errors: FieldError[] = []
  const known: { code: string; transport: string }[] = await who.db
    .$queryRaw`SELECT code, transport::text AS transport FROM source ORDER BY code`
  const api = known.filter((s) => s.transport === "api").map((s) => s.code)
  let codes: string[] = []
  if (sources === "all") codes = api
  else if (
    Array.isArray(sources) &&
    sources.length > 0 &&
    sources.every((x) => typeof x === "string")
  ) {
    if (new Set(sources).size !== sources.length)
      errors.push({ field: "sources", code: "duplicate" })
    else if (!sources.every((x) => api.includes(x)))
      errors.push({ field: "sources", code: "unknown" })
    else codes = sources
  } else errors.push({ field: "sources", code: "required" })
  if (brand !== undefined && brand !== null) {
    const b: { n: number }[] = await who.db
      .$queryRaw`SELECT count(*)::int AS n FROM brand WHERE id = ${String(brand)}`
    if (typeof brand !== "string" || b[0].n === 0)
      errors.push({ field: "brand", code: "unknown" })
  }
  if (errors.length) return { errors }
  const rows: { id: string }[] = await who.db.$queryRaw`
    SELECT id::text FROM source_account
    WHERE source_code = ANY(${codes}) AND (${(brand as string | null) ?? null}::text IS NULL OR brand_id = ${(brand as string | null) ?? null})
    ORDER BY brand_id, source_code`
  return { ids: rows.map((r) => r.id) }
}

/** 큐에 넣기 — 모두 멈춤(E33) · 이미 돌고 있음(E40)은 거절로 바꿈 */
async function put(
  who: Who,
  requestId: string,
  o: Parameters<typeof enqueue>[1],
): Promise<OpsResult<Enqueued>> {
  try {
    const r = await enqueue(who.db, {
      ...o,
      requestId,
      operatorId: who.operatorId,
      rejectAllPaused: true,
    })
    return ok({ triggerId: r.triggerId, jobIds: r.jobIds, skipped: r.skipped })
  } catch (e) {
    if (e instanceof AllPaused) return conflict("all_paused")
    if (e instanceof AlreadyRunning) return conflict("already_running")
    throw e
  }
}

/**
 * 기간 다시 수집(REQ-09 · T-40 · SC-3.1): from-to(한국 날짜 · 31일까지 · 오늘까지) · 곳 · 브랜드
 */
export async function recollectRange(
  who: Who,
  requestId: string,
  input: unknown,
  now = Date.now(),
): Promise<OpsResult<Enqueued>> {
  const i = (input ?? {}) as Record<string, unknown>
  const errors: FieldError[] = []
  const today = kstDay(now)
  if (!isDay(i.from)) errors.push({ field: "from", code: "format" })
  if (!isDay(i.to)) errors.push({ field: "to", code: "format" })
  if (!errors.length) {
    const from = i.from as string
    const to = i.to as string
    if (from > to) errors.push({ field: "to", code: "range" })
    else if (to > today) errors.push({ field: "to", code: "range" })
    else if (addDays(from, RECOLLECT_MAX_DAYS - 1) < to)
      errors.push({ field: "to", code: "range" })
  }
  const picked = await pickAccounts(who, i.sources, i.brand)
  if ("errors" in picked) errors.push(...picked.errors)
  if (errors.length) return invalid(errors)
  const ids = (picked as { ids: string[] }).ids
  if (ids.length === 0) return invalid([{ field: "sources", code: "unknown" }])
  const from = i.from as string
  const to = i.to as string
  return put(who, requestId, {
    kind: "recollect",
    requestId,
    accountIds: ids,
    window: {
      from: new Date(kstStart(from)),
      to: new Date(kstStart(addDays(to, 1))),
    },
    action: {
      kind: "collect.recollect",
      detail: { from, to, sources: i.sources, brand: i.brand ?? null },
    },
  })
}

/** 처음부터 다시 받기(SC-3.2 · SC-6.4): 그 곳의 60일 전체 · 겹쳐 누르면 거절(E40) */
export async function resyncSources(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<Enqueued>> {
  const i = (input ?? {}) as Record<string, unknown>
  const picked = await pickAccounts(who, i.sources, i.brand)
  if ("errors" in picked) return invalid(picked.errors)
  if (picked.ids.length === 0)
    return invalid([{ field: "sources", code: "unknown" }])
  return put(who, requestId, {
    kind: "resync",
    requestId,
    accountIds: picked.ids,
    rejectRunning: true,
    action: {
      kind: "collect.resync",
      detail: { sources: i.sources, brand: i.brand ?? null },
    },
  })
}

/**
 * 지금 수집(SC-3 머리 · SC-6.2 머리) — 돌고 있는 지금 수집이 있으면 그 작업을 돌려줌(E22).
 * input.account(계정 ID)를 주면 그 계정 하나만(연결 상세 — 먼저 순서 8-G). 파일 곳 · 모르는 계정은 칸 오류 ·
 * 다른 고객사 계정은 RLS로 보이지 않아 NOT_FOUND · 멈춘 계정이면 all_paused(E33)
 */
export async function collectNow(
  who: Who,
  requestId: string,
  input?: unknown,
): Promise<OpsResult<Enqueued & { runningIds: string[] }>> {
  let accountIds: string[] | null = null
  if (input !== undefined) {
    const i = (input ?? {}) as Record<string, unknown>
    if (!isUuid(i.account))
      return invalid([{ field: "account", code: "format" }])
    const rows: { transport: string }[] = await who.db.$queryRaw`
      SELECT s.transport::text AS transport FROM source_account sa
      JOIN source s ON s.code = sa.source_code WHERE sa.id = ${i.account}::uuid`
    if (rows.length === 0) return notFound()
    if (rows[0].transport !== "api")
      return invalid([{ field: "account", code: "unknown" }], "file_source")
    accountIds = [i.account]
  }
  try {
    const r = await enqueue(who.db, {
      kind: "manual",
      requestId,
      operatorId: who.operatorId,
      accountIds,
      rejectAllPaused: true,
      action: accountIds
        ? { kind: "collect.now", detail: { account: accountIds[0] } }
        : { kind: "collect.now" },
    })
    return ok({
      triggerId: r.triggerId,
      jobIds: r.jobIds,
      runningIds: r.runningIds,
      skipped: r.skipped,
    })
  } catch (e) {
    if (e instanceof AllPaused) return conflict("all_paused")
    throw e
  }
}

type JobRow = {
  id: string
  status: string
  lease_no: number
  attempts: number
  acked_at: Date | null
  acked_by: string | null
}

/** 다시 돌리기(SC-4): 끝내 실패한 작업을 대기로 — 재시도 0 · 커서 그대로(REQ-09 · T-42) */
export async function rerunJob(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ jobId: string }>> {
  const jobId = (input as { jobId?: unknown } | null)?.jobId
  if (!isUuid(jobId)) return notFound()
  return who.db.$transaction(async (tx) => {
    const rows: JobRow[] = await tx.$queryRaw`
      SELECT id::text, status::text, lease_no, attempts, acked_at, acked_by
      FROM collect_job WHERE id = ${jobId}::uuid FOR UPDATE`
    const j = rows[0]
    if (!j) return notFound()
    if (j.status !== "failed_final") return conflict("not_failed")
    await tx.$executeRaw`
      UPDATE collect_job SET status = 'queued', attempts = 0, next_run_at = clock_timestamp(), lease_until = NULL,
        leased_by = NULL, finished_at = NULL
      WHERE id = ${jobId}::uuid`
    await tx.$executeRaw`
      INSERT INTO trigger_log (request_id, kind, operator_id, enqueued)
      VALUES (${requestId}, 'rerun', ${who.operatorId}, 1)
      ON CONFLICT (request_id) DO NOTHING`
    await jobEvent(tx, who, requestId, { ...j, attempts: 0 }, "rerun", {
      by: who.operatorId,
    })
    await logAction(tx, who, requestId, "job.rerun", { jobId })
    return ok({ jobId })
  })
}

/**
 * 실행 취소(SC-3.3 · 결정 8-2 ①): 그 실행의 대기 작업은 행 잠금을 잡고 바로 cancelled ·
 * 돌고 있는 작업은 cancel_requested_at만(작업자가 다음 페이지 트랜잭션에서 멈춤)
 */
export async function cancelRun(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ cancelled: number; requested: number }>> {
  const triggerId = (input as { triggerId?: unknown } | null)?.triggerId
  if (!isUuid(triggerId)) return notFound()
  return who.db.$transaction(async (tx) => {
    const t: { id: string }[] =
      await tx.$queryRaw`SELECT id::text FROM trigger_log WHERE id = ${triggerId}::uuid`
    if (!t[0]) return notFound()
    const jobs: (JobRow & { cancel: boolean })[] = await tx.$queryRaw`
      SELECT id::text, status::text, lease_no, attempts, acked_at, acked_by,
        cancel_requested_at IS NOT NULL AS cancel
      FROM collect_job WHERE trigger_id = ${triggerId}::uuid ORDER BY id FOR UPDATE`
    let cancelled = 0
    let requested = 0
    for (const j of jobs) {
      if (j.status === "queued" || j.status === "retry_wait") {
        await tx.$executeRaw`
          UPDATE collect_job SET status = 'cancelled', finished_at = clock_timestamp(),
            cancel_requested_at = clock_timestamp(), cancel_requested_by = ${who.operatorId}
          WHERE id = ${j.id}::uuid`
        await jobEvent(tx, who, requestId, j, "cancelled", {
          by: who.operatorId,
        })
        cancelled++
      } else if (j.status === "running" && !j.cancel) {
        await tx.$executeRaw`
          UPDATE collect_job SET cancel_requested_at = clock_timestamp(), cancel_requested_by = ${who.operatorId}
          WHERE id = ${j.id}::uuid`
        await jobEvent(tx, who, requestId, j, "cancel_requested", {
          by: who.operatorId,
        })
        requested++
      }
    }
    if (cancelled + requested === 0) return conflict("nothing_to_cancel")
    await logAction(tx, who, requestId, "run.cancel", {
      triggerId,
      cancelled,
      requested,
    })
    return ok({ cancelled, requested })
  })
}

type Ack = { ackedAt: string; ackedBy: string; already: boolean }

/** 확인함 — 끝내 실패한 작업(결정 8-1 ① · E39): 조건 쓰기로 처음 한 번만 · 기록도 그때 한 줄 */
export async function ackJob(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<Ack>> {
  const jobId = (input as { jobId?: unknown } | null)?.jobId
  if (!isUuid(jobId)) return notFound()
  return who.db.$transaction(async (tx) => {
    const rows: JobRow[] = await tx.$queryRaw`
      SELECT id::text, status::text, lease_no, attempts, acked_at, acked_by
      FROM collect_job WHERE id = ${jobId}::uuid FOR UPDATE`
    const j = rows[0]
    if (!j) return notFound()
    if (j.status !== "failed_final") return conflict("not_failed")
    const set: { at: Date }[] = await tx.$queryRaw`
      UPDATE collect_job SET acked_at = clock_timestamp(), acked_by = ${who.operatorId}
      WHERE id = ${jobId}::uuid AND acked_at IS NULL RETURNING acked_at AS at`
    if (!set[0])
      return ok({
        ackedAt: (j.acked_at as Date).toISOString(),
        ackedBy: j.acked_by as string,
        already: true,
      })
    await jobEvent(tx, who, requestId, j, "acked", { by: who.operatorId })
    await logAction(tx, who, requestId, "job.ack", { jobId })
    return ok({
      ackedAt: set[0].at.toISOString(),
      ackedBy: who.operatorId,
      already: false,
    })
  })
}

/** 확인함 — 판 충돌 줄(결정 8-1 ①) */
export async function ackCheck(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<Ack>> {
  const conflictId = (input as { conflictId?: unknown } | null)?.conflictId
  if (!isUuid(conflictId)) return notFound()
  return who.db.$transaction(async (tx) => {
    const set: { at: Date }[] = await tx.$queryRaw`
      UPDATE version_conflict SET acked_at = clock_timestamp(), acked_by = ${who.operatorId}
      WHERE id = ${conflictId}::uuid AND acked_at IS NULL RETURNING acked_at AS at`
    if (set[0]) {
      await logAction(tx, who, requestId, "check.ack", { conflictId })
      return ok({
        ackedAt: set[0].at.toISOString(),
        ackedBy: who.operatorId,
        already: false,
      })
    }
    const cur: { acked_at: Date | null; acked_by: string | null }[] =
      await tx.$queryRaw`SELECT acked_at, acked_by FROM version_conflict WHERE id = ${conflictId}::uuid`
    if (!cur[0]) return notFound()
    return ok({
      ackedAt: (cur[0].acked_at as Date).toISOString(),
      ackedBy: cur[0].acked_by as string,
      already: true,
    })
  })
}

/**
 * 확인함 — 「빠졌을 수 있음」 줄(결정 8-1 ① · REQ-46): 그 사건의 작업에 확인 칸(collect_job.acked_at)을 쓴다.
 * 빠짐 사건은 끝난 작업에 붙으므로 끝내 실패의 확인(ackJob)과 같은 칸을 써도 겹치지 않는다
 */
export async function ackGap(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<Ack>> {
  const eventId = (input as { eventId?: unknown } | null)?.eventId
  if (typeof eventId !== "string" || !/^\d{1,18}$/.test(eventId))
    return notFound()
  return who.db.$transaction(async (tx) => {
    const ev: (JobRow & { job_id: string })[] = await tx.$queryRaw`
      SELECT j.id::text, j.id::text AS job_id, j.status::text, j.lease_no, j.attempts, j.acked_at, j.acked_by
      FROM job_event e JOIN collect_job j ON j.id = e.job_id
      WHERE e.id = ${BigInt(eventId)} AND e.type = 'possible_gap' FOR UPDATE OF j`
    const j = ev[0]
    if (!j) return notFound()
    const set: { at: Date }[] = await tx.$queryRaw`
      UPDATE collect_job SET acked_at = clock_timestamp(), acked_by = ${who.operatorId}
      WHERE id = ${j.job_id}::uuid AND acked_at IS NULL RETURNING acked_at AS at`
    if (!set[0])
      return ok({
        ackedAt: (j.acked_at as Date).toISOString(),
        ackedBy: j.acked_by as string,
        already: true,
      })
    await jobEvent(tx, who, requestId, j, "acked", { by: who.operatorId })
    await logAction(tx, who, requestId, "check.ack", { eventId })
    return ok({
      ackedAt: set[0].at.toISOString(),
      ackedBy: who.operatorId,
      already: false,
    })
  })
}
