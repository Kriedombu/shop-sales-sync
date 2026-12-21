// 입금 대조 사람 처리(뒤 순서 13 · docs/spec/api.md 「입금 대조」 · 결정 D-047 13-7) — 처리 · 되돌리기 · 이어 붙이기 · 떼기.
// - 역할(관리자만)은 공용 문지기 action()이 본다(E54). 세션의 DB만 쓴다(다른 고객사의 건은 없음 → 404 · E57)
// - 한 트랜잭션: 건 행을 잠그고(FOR UPDATE) 상태를 본 뒤 한 번만 바꿈(겹쳐 누르면 하나만 — E55) · 건 기록 · 사람 행동 기록
// - 이어 붙이기 · 떼기는 사람 짝(recon_link)을 바꾼 뒤 다시 셈(트랜잭션 밖 — 다시 셈은 대조 잠금으로 차례)
import {
  conflict,
  invalid,
  isUuid,
  logAction,
  notFound,
  ok,
  type OpsResult,
  type Tx,
  type Who,
} from "../ops/common"
import type { FieldError } from "../settings/rules"
import { recomputeRecon } from "./recompute.mjs"
import { LINK_MAX, OPEN_STATUSES, statementKey } from "./rules.mjs"

export const RESOLVE_REASONS = [
  "fee_adjust",
  "refund_deduct",
  "reserve_hold",
  "bank_fee",
  "other",
] as const
export type ResolveReason = (typeof RESOLVE_REASONS)[number]
export const NOTE_MAX = 200

type Ref = { accountId: string; settleId: string }
type Row = {
  id: string
  case_key: string
  status: string
  resolved_at: Date | null
}

const isOpen = (s: string) => (OPEN_STATUSES as readonly string[]).includes(s)

async function lockCase(tx: Tx, caseId: string) {
  const [row] = await tx.$queryRaw<Row[]>`
    SELECT id::text AS id, case_key, status, resolved_at FROM recon_case
    WHERE id = ${caseId}::uuid FOR UPDATE`
  return row ?? null
}

async function caseEvent(
  tx: Tx,
  who: Pick<Who, "operatorId">,
  caseKey: string,
  kind: string,
  detail: Record<string, unknown>,
) {
  await tx.$executeRaw`
    INSERT INTO recon_event (case_key, at, kind, operator_id, detail)
    VALUES (${caseKey}, clock_timestamp(), ${kind}, ${who.operatorId}, ${JSON.stringify(detail)}::jsonb)`
}

/** 처리함: 안 맞는 건 · 까닭 · 메모 1 – 200자 */
export async function resolveRecon(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ status: "resolved" }>> {
  const i = (input ?? {}) as Record<string, unknown>
  const errors: FieldError[] = []
  if (!isUuid(i.caseId)) errors.push({ field: "caseId", code: "required" })
  if (!RESOLVE_REASONS.includes(i.reason as ResolveReason))
    errors.push({ field: "reason", code: "required" })
  const note = typeof i.note === "string" ? i.note.trim() : ""
  if (note.length === 0) errors.push({ field: "note", code: "required" })
  else if (note.length > NOTE_MAX) errors.push({ field: "note", code: "range" })
  if (errors.length) return invalid(errors)
  return who.db.$transaction(async (tx) => {
    const row = await lockCase(tx, String(i.caseId))
    if (!row) return notFound()
    if (!isOpen(row.status)) return conflict("not_open")
    if (row.resolved_at) return conflict("already")
    await tx.$executeRaw`
      UPDATE recon_case SET resolved_at = clock_timestamp(), resolved_by = ${who.operatorId},
        resolve_reason = ${String(i.reason)}, resolve_note = ${note}
      WHERE id = ${row.id}::uuid`
    const detail = { caseKey: row.case_key, reason: i.reason, note }
    await caseEvent(tx, who, row.case_key, "resolved", detail)
    await logAction(tx, who, requestId, "recon.resolve", detail)
    return ok({ status: "resolved" as const })
  })
}

/** 처리를 되돌림 — 처리한 건만 */
export async function reopenRecon(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ status: "open" }>> {
  const i = (input ?? {}) as Record<string, unknown>
  if (!isUuid(i.caseId)) return invalid([{ field: "caseId", code: "required" }])
  return who.db.$transaction(async (tx) => {
    const row = await lockCase(tx, String(i.caseId))
    if (!row) return notFound()
    if (!row.resolved_at) return conflict("not_resolved")
    await tx.$executeRaw`
      UPDATE recon_case SET resolved_at = NULL, resolved_by = NULL, resolve_reason = NULL, resolve_note = NULL
      WHERE id = ${row.id}::uuid`
    const detail = { caseKey: row.case_key }
    await caseEvent(tx, who, row.case_key, "reopened", detail)
    await logAction(tx, who, requestId, "recon.reopen", detail)
    return ok({ status: "open" as const })
  })
}

/** 정산서 · 입금이 지금 판에 있는지(입금은 은행 입금 · 양수만) */
async function exists(tx: Tx, txnId: string, refs: Ref[]) {
  const [t] = await tx.$queryRaw<{ amount: bigint }[]>`
    SELECT cv.amount_won AS amount FROM current_version cv
    JOIN source_account a ON a.id = cv.account_id JOIN source s ON s.code = a.source_code AND s.kind = 'bank'
    WHERE cv.external_id = ${txnId}`
  const [n] = await tx.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n
    FROM jsonb_to_recordset(${JSON.stringify(refs)}::jsonb) AS x("accountId" text, "settleId" text)
    JOIN current_version cv ON cv.account_id::text = x."accountId" AND cv.external_id = x."settleId"
    JOIN source_account a ON a.id = cv.account_id JOIN source s ON s.code = a.source_code AND s.kind = 'settlement'`
  return { txn: t ?? null, statements: n?.n ?? 0 }
}

/**
 * 이어 붙이기: 입금 하나 ↔ 정산서 1 – 10건(같은 고객사 = 세션 DB). 이미 사람 짝에 들었거나 맞은 건(맞음 · 늦음)에 든
 * 입금 · 정산서는 409 linked · 출금은 400
 */
export async function linkRecon(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ caseKey: string }>> {
  const i = (input ?? {}) as Record<string, unknown>
  const txnId = typeof i.txnId === "string" ? i.txnId : ""
  const raw = Array.isArray(i.statementIds) ? i.statementIds : []
  const refs: Ref[] = raw
    .filter(
      (r): r is Ref =>
        !!r &&
        typeof r === "object" &&
        isUuid((r as Ref).accountId) &&
        typeof (r as Ref).settleId === "string" &&
        (r as Ref).settleId.length > 0 &&
        (r as Ref).settleId.length <= 100,
    )
    .map((r) => ({ accountId: r.accountId, settleId: r.settleId }))
  const errors: FieldError[] = []
  if (!/^\d{1,18}$/.test(txnId))
    errors.push({ field: "txnId", code: "required" })
  if (
    refs.length === 0 ||
    refs.length !== raw.length ||
    refs.length > LINK_MAX ||
    new Set(refs.map(statementKey)).size !== refs.length
  )
    errors.push({ field: "statementIds", code: "range" })
  if (errors.length) return invalid(errors)
  const res = await who.db.$transaction(async (tx) => {
    // 사람 짝 쓰기를 차례로(같은 입금 · 정산서를 두 사람이 동시에 잇지 않게)
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('recon|link'))`
    const found = await exists(tx, txnId, refs)
    if (!found.txn || found.statements !== refs.length) return notFound()
    if (found.txn.amount <= 0n)
      return invalid([{ field: "txnId", code: "unknown" }], "not_deposit")
    const keys = refs.map(statementKey)
    const [busy] = await tx.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM (
        SELECT 1 FROM recon_link l WHERE l.txn_id = ${txnId}
          OR EXISTS (SELECT 1 FROM jsonb_array_elements(l.statement_refs) e
            WHERE ('S:' || (e->>'accountId') || ':' || (e->>'settleId')) = ANY(${keys}::text[]))
        UNION ALL
        SELECT 1 FROM recon_case c WHERE c.status IN ('matched', 'late')
          AND (c.txn_ids ? ${txnId} OR EXISTS (SELECT 1 FROM jsonb_array_elements(c.statement_refs) e
            WHERE ('S:' || (e->>'accountId') || ':' || (e->>'settleId')) = ANY(${keys}::text[])))
      ) x`
    if ((busy?.n ?? 0) > 0) return conflict("linked")
    await tx.$executeRaw`
      INSERT INTO recon_link (txn_id, statement_refs, linked_by, linked_at)
      VALUES (${txnId}, ${JSON.stringify(refs)}::jsonb, ${who.operatorId}, clock_timestamp())`
    const caseKey = [...keys].sort()[0]
    const detail = { txnId, statementRefs: refs }
    await caseEvent(tx, who, caseKey, "linked", detail)
    await logAction(tx, who, requestId, "recon.link", detail)
    return ok({ caseKey })
  })
  if (res.ok) await recomputeRecon(who.db)
  return res
}

/** 떼기: 사람 짝을 지우고 다시 셈 — 사람 짝이 없으면 409 not_linked */
export async function unlinkRecon(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<OpsResult<{ txnId: string }>> {
  const i = (input ?? {}) as Record<string, unknown>
  const txnId = typeof i.txnId === "string" ? i.txnId : ""
  if (!/^\d{1,18}$/.test(txnId))
    return invalid([{ field: "txnId", code: "required" }])
  const res = await who.db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('recon|link'))`
    const [link] = await tx.$queryRaw<{ statement_refs: Ref[] }[]>`
      DELETE FROM recon_link WHERE txn_id = ${txnId} RETURNING statement_refs`
    if (!link) return conflict("not_linked")
    const caseKey = link.statement_refs.map(statementKey).sort()[0]
    const detail = { txnId, statementRefs: link.statement_refs }
    await caseEvent(tx, who, caseKey, "unlinked", detail)
    await logAction(tx, who, requestId, "recon.unlink", detail)
    return ok({ txnId })
  })
  if (res.ok) await recomputeRecon(who.db)
  return res
}
