// 제안 승인 · 거절 · 결과 확인(docs/spec/api.md 「Server Actions」 승인 순서 · data-model.md 「상태 전이」)
// ① 한 트랜잭션에서 제안 행을 잠그고(FOR UPDATE) 상태 · 만료 · 역할(세션 담당자 행)을 봄 → approved · 결정한 사람 · 시각 ·
//    행동 기록 agent.approve — 두 승인이 겹치면 잠금으로 하나만 approved(T-82)
// ② 트랜잭션 밖에서 매체 예산 바꾸기(멱등 키 = 제안 ID · expected = 제안 때 예산)
// ③ 조건 쓰기(WHERE status = 'approved')로 executed 또는 failed · 매체 응답(요청 ID · 전후)을 남김
// - ②에서 답이 없으면 approved로 둔다(결과 모름 · error_type media_unreachable) → recheck가 같은 키로 다시 보냄(E48)
// - 거절 · 만료는 매체를 부르지 않는다. 만료는 승인 · 읽기 때 expires_at으로 판정해 expired로 적는다(E46)
// - 역할 확인은 공용 문지기도 하지만(E45), 잠금 트랜잭션 안에서 담당자 행을 다시 읽는다(명세 ①)
import type { HttpCtx } from "../collect/http.mjs"
import { isUuid, logAction, type Tx, type Who } from "../ops/common"
import { NOTE_MAX } from "./config.mjs"
import { changeBudget, type ChangeOutcome } from "./media.mjs"

export type DecideFail = {
  ok: false
  code: "INVALID" | "NOT_FOUND" | "CONFLICT" | "FORBIDDEN"
  reason?: "already" | "expired" | "known"
}
export type DecideResult<T> = { ok: true; data: T } | DecideFail

export type ApproveData = {
  status: "executed" | "failed" | "unknown"
  before: number
  after: number
  mediaRequestId?: string | null
  error?: string
}

type Locked = {
  id: string
  account_id: string
  campaign_id: string
  current_won: bigint
  proposed_won: bigint
  status: string
  expired: boolean
}

const fail = (
  code: DecideFail["code"],
  reason?: DecideFail["reason"],
): DecideFail => ({ ok: false, code, ...(reason ? { reason } : {}) })

/** 제안 행 잠금 + 역할 · 만료 판정(만료면 expired로 적고 CONFLICT) */
async function lockPending(
  tx: Tx,
  who: Who,
  id: string,
): Promise<{ ok: true; row: Locked } | DecideFail> {
  const [row] = await tx.$queryRaw<Locked[]>`
    SELECT id::text AS id, account_id::text AS account_id, campaign_id, current_won, proposed_won,
      status::text AS status, expires_at <= clock_timestamp() AS expired
    FROM agent_proposal WHERE id = ${id}::uuid FOR UPDATE`
  if (!row) return fail("NOT_FOUND")
  const [op] = await tx.$queryRaw<{ role: string }[]>`
    SELECT role::text AS role FROM operator WHERE id = ${who.operatorId} AND removed_at IS NULL FOR SHARE`
  if (op?.role !== "admin") return fail("FORBIDDEN")
  if (row.status === "pending" && row.expired) {
    await tx.$executeRaw`UPDATE agent_proposal SET status = 'expired' WHERE id = ${id}::uuid`
    return fail("CONFLICT", "expired")
  }
  if (row.status !== "pending")
    return fail("CONFLICT", row.status === "expired" ? "expired" : "already")
  return { ok: true, row }
}

/** ③ 매체 답을 조건 쓰기로 남긴다 → 화면 결과 */
async function record(
  who: Who,
  row: Pick<Locked, "id" | "current_won" | "proposed_won">,
  out: ChangeOutcome,
): Promise<ApproveData> {
  const cur = Number(row.current_won)
  if (out.kind === "done") {
    const n = await who.db.$executeRaw`
      UPDATE agent_proposal SET status = 'executed', executed_at = clock_timestamp(), error_type = NULL,
        result = ${JSON.stringify({ before: out.before, after: out.after, mediaRequestId: out.mediaRequestId })}::jsonb
      WHERE id = ${row.id}::uuid AND status = 'approved'`
    if (n === 0) return settled(who, row.id, cur)
    return {
      status: "executed",
      before: out.before,
      after: out.after,
      mediaRequestId: out.mediaRequestId,
    }
  }
  if (out.kind === "failed") {
    const n = await who.db.$executeRaw`
      UPDATE agent_proposal SET status = 'failed', executed_at = clock_timestamp(), error_type = ${out.errorType},
        result = ${JSON.stringify({ error: out.error, status: out.status })}::jsonb
      WHERE id = ${row.id}::uuid AND status = 'approved'`
    if (n === 0) return settled(who, row.id, cur)
    return { status: "failed", before: cur, after: cur, error: out.errorType }
  }
  await who.db.$executeRaw`
    UPDATE agent_proposal SET error_type = 'media_unreachable',
      result = ${JSON.stringify({ error: out.error })}::jsonb
    WHERE id = ${row.id}::uuid AND status = 'approved'`
  return settled(who, row.id, cur)
}

/** 지금 적힌 결과(조건 쓰기가 다른 요청에 졌을 때 · 결과 모름) */
async function settled(
  who: Who,
  id: string,
  cur: number,
): Promise<ApproveData> {
  const [r] = await who.db.$queryRaw<
    {
      status: string
      result: {
        before?: number
        after?: number
        mediaRequestId?: string | null
        error?: string
      } | null
      error_type: string | null
    }[]
  >`SELECT status::text AS status, result, error_type FROM agent_proposal WHERE id = ${id}::uuid`
  if (r?.status === "executed")
    return {
      status: "executed",
      before: r.result?.before ?? cur,
      after: r.result?.after ?? cur,
      mediaRequestId: r.result?.mediaRequestId ?? null,
    }
  if (r?.status === "failed")
    return {
      status: "failed",
      before: cur,
      after: cur,
      error: r.error_type ?? "media_error",
    }
  return {
    status: "unknown",
    before: cur,
    after: cur,
    error: "media_unreachable",
  }
}

/** 승인 → 실행 */
export async function approveProposal(
  who: Who,
  requestId: string,
  input: unknown,
  http: HttpCtx,
): Promise<DecideResult<ApproveData>> {
  const id = (input as { proposalId?: unknown } | null)?.proposalId
  if (!isUuid(id)) return fail("NOT_FOUND")
  const locked = await who.db.$transaction(async (tx) => {
    const l = await lockPending(tx, who, id)
    if (!l.ok) return l
    await tx.$executeRaw`
      UPDATE agent_proposal SET status = 'approved', decided_by = ${who.operatorId}, decided_at = clock_timestamp()
      WHERE id = ${id}::uuid`
    await logAction(tx, who, requestId, "agent.approve", { proposalId: id })
    return l
  })
  if (!locked.ok) return locked
  const row = locked.row
  const out = await changeBudget(who.db, http, {
    accountId: row.account_id,
    campaign: row.campaign_id,
    key: row.id,
    expectedWon: Number(row.current_won),
    proposedWon: Number(row.proposed_won),
  })
  return { ok: true, data: await record(who, row, out) }
}

/** 결과 확인 — 결과 모름(approved)만 · 같은 멱등 키로 다시 보내 매체의 처음 답을 받음 */
export async function recheckProposal(
  who: Who,
  requestId: string,
  input: unknown,
  http: HttpCtx,
): Promise<DecideResult<ApproveData>> {
  const id = (input as { proposalId?: unknown } | null)?.proposalId
  if (!isUuid(id)) return fail("NOT_FOUND")
  const got = await who.db.$transaction(
    async (tx): Promise<{ ok: true; row: Locked } | DecideFail> => {
      const [row] = await tx.$queryRaw<Locked[]>`
        SELECT id::text AS id, account_id::text AS account_id, campaign_id, current_won, proposed_won,
          status::text AS status, false AS expired
        FROM agent_proposal WHERE id = ${id}::uuid FOR UPDATE`
      if (!row) return fail("NOT_FOUND")
      const [op] = await tx.$queryRaw<{ role: string }[]>`
        SELECT role::text AS role FROM operator WHERE id = ${who.operatorId} AND removed_at IS NULL FOR SHARE`
      if (op?.role !== "admin") return fail("FORBIDDEN")
      if (row.status !== "approved") return fail("CONFLICT", "known")
      await logAction(tx, who, requestId, "agent.recheck", { proposalId: id })
      return { ok: true, row }
    },
  )
  if (!got.ok) return got
  const row = got.row
  const out = await changeBudget(who.db, http, {
    accountId: row.account_id,
    campaign: row.campaign_id,
    key: row.id,
    expectedWon: Number(row.current_won),
    proposedWon: Number(row.proposed_won),
  })
  return { ok: true, data: await record(who, row, out) }
}

/** 거절(매체를 부르지 않음) */
export async function rejectProposal(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<DecideResult<{ status: "rejected" }>> {
  const x = (input ?? {}) as { proposalId?: unknown; note?: unknown }
  if (!isUuid(x.proposalId)) return fail("NOT_FOUND")
  const id = x.proposalId
  let note: string | null = null
  if (x.note !== undefined && x.note !== null && x.note !== "") {
    if (typeof x.note !== "string") return fail("INVALID")
    note = x.note.trim()
    if (note.length === 0) note = null
    else if ([...note].length > NOTE_MAX) return fail("INVALID")
  }
  return who.db.$transaction(async (tx) => {
    const l = await lockPending(tx, who, id)
    if (!l.ok) return l
    await tx.$executeRaw`
      UPDATE agent_proposal SET status = 'rejected', decided_by = ${who.operatorId}, decided_at = clock_timestamp(),
        decision_note = ${note}
      WHERE id = ${id}::uuid`
    await logAction(tx, who, requestId, "agent.reject", { proposalId: id })
    return { ok: true as const, data: { status: "rejected" as const } }
  })
}
