// 에이전트 실행 만들기 · 읽기(docs/spec/api.md 「Server Actions」 askAgent · readAgentRun · 기록 화면)
// - 세션의 DB만 쓴다(고객사 인자 없음 — 다른 고객사 실행은 이 DB에 없어 「찾을 수 없습니다」 · T-88)
// - 1분에 5번(E49): 담당자마다 권고 잠금 뒤 (operator_id, started_at)로 센다 — 겹친 요청도 다섯을 넘지 못함
// - 읽을 때 판정: 60초 + 여유 30초가 지나도 running인 실행 → timeout(after()가 끝내지 못하고 함수가 멈춘 경우) ·
//   만료 시각이 지난 대기 제안 → expired(data-model.md 「상태 전이」)
import { Prisma, type PrismaClient } from "@prisma/client"
import {
  conflict,
  invalid,
  isUuid,
  notFound,
  ok,
  type OpsResult,
  type Who,
} from "../ops/common"
import { ASKS_PER_MINUTE, QUESTION_MAX, RUN_LIMIT_MS } from "./config.mjs"
import type { Evidence } from "./tools"

const STALE_SEC = Math.round(RUN_LIMIT_MS / 1000) + 30

/** 질문을 받아 실행 한 줄을 만든다(고리는 부른 쪽이 after()로 돈다) */
export async function startRun(
  who: Who,
  requestId: string,
  input: unknown,
  mode: "mock" | "live",
  model: string | null,
): Promise<OpsResult<{ runId: string; conversationId: string }>> {
  const x = (input ?? {}) as Record<string, unknown>
  const question = typeof x.question === "string" ? x.question.trim() : ""
  if (question.length === 0)
    return invalid([{ field: "question", code: "required" }])
  if ([...question].length > QUESTION_MAX)
    return invalid([{ field: "question", code: "range" }], "too_long")
  const conv = x.conversationId
  if (conv !== undefined && conv !== null && !isUuid(conv))
    return invalid([{ field: "conversationId", code: "format" }])
  return who.db.$transaction(async (tx) => {
    // void를 돌려주는 함수는 $executeRaw로(R-080)
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`agent-ask|${who.operatorId}`}))`
    if (conv) {
      const seen = await tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM agent_run WHERE conversation_id = ${conv}::uuid`
      if (seen[0].n === 0) return notFound()
    }
    const [{ n }] = await tx.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM agent_run
      WHERE operator_id = ${who.operatorId} AND started_at > clock_timestamp() - interval '1 minute'`
    if (n >= ASKS_PER_MINUTE) return conflict("too_many")
    const [r] = await tx.$queryRaw<{ id: string; conversation_id: string }[]>`
      INSERT INTO agent_run (conversation_id, operator_id, mode, model, question, request_id, started_at)
      VALUES (${conv ? Prisma.sql`${conv}::uuid` : Prisma.sql`gen_random_uuid()`}, ${who.operatorId},
        ${mode}::agent_mode, ${model}, ${question}, ${requestId}, clock_timestamp())
      RETURNING id::text AS id, conversation_id::text AS conversation_id`
    return ok({ runId: r.id, conversationId: r.conversation_id })
  })
}

export type StepView = {
  seq: number
  kind: "model" | "tool"
  tool: string | null
  input: unknown
  output: unknown
  isError: boolean
  startedAt: string
  durationMs: number
}

export type ProposalView = {
  id: string
  runId: string
  source: string
  sourceName: string
  brand: string
  brandName: string
  campaign: string
  campaignName: string
  currentWon: number
  proposedWon: number
  evidence: {
    day: string
    spendWon: number
    avg7Won: number
    ratio: number | null
    from: string
    to: string
  }
  reason: string
  status:
    "pending" | "approved" | "executed" | "failed" | "rejected" | "expired"
  createdAt: string
  expiresAt: string
  decidedBy: string | null
  decidedAt: string | null
  decisionNote: string | null
  executedAt: string | null
  result: {
    before?: number
    after?: number
    mediaRequestId?: string | null
    error?: string
    /** 배포 뒤 확인이 실행한 뒤 모의 예산을 처음 값으로 되돌린 시각(scripts/deploy/agent-check.mjs · R-348) */
    restored?: { at: string; by: string }
    /** 같은 캠페인의 새 급증 날이 근거 날보다 뒤라 만료(제안 도구 · R-360) — 그 새 급증 날 */
    superseded?: string
    /** 근거 날로 만료로 적은 시각(R-366) — 그 전에 만료된 줄에는 없음(서랍 결정 칸 시각 「—」) */
    supersededAt?: string
  } | null
  errorType: "budget_changed" | "media_error" | "media_unreachable" | null
}

export type RunView = {
  id: string
  conversationId: string
  question: string
  status: "running" | "done" | "failed"
  errorType: string | null
  answer: string | null
  evidence: Evidence[]
  unverified: string[]
  mode: "mock" | "live"
  model: string | null
  operatorName: string
  inputTokens: number
  outputTokens: number
  startedAt: string
  finishedAt: string | null
  steps: StepView[]
  proposals: ProposalView[]
}

const iso = (d: Date | null) => (d ? d.toISOString() : null)

/** 오래 멈춘 실행 · 만료된 제안을 판정해 적는다(읽을 때) */
async function settle(db: PrismaClient, runId?: string) {
  const one = runId ? Prisma.sql`AND id = ${runId}::uuid` : Prisma.empty
  await db.$executeRaw`
    UPDATE agent_run SET status = 'failed', error_type = 'timeout', finished_at = clock_timestamp()
    WHERE status = 'running' AND started_at < clock_timestamp() - make_interval(secs => ${STALE_SEC}::float8) ${one}`
  // 제안 만료는 실행 하나로 좁히지 않는다 — 서랍이 다시 보인 다른 실행의 제안도 함께 보이므로(목록 · 서랍이 같은 상태)
  await db.$executeRaw`
    UPDATE agent_proposal SET status = 'expired'
    WHERE status = 'pending' AND expires_at <= clock_timestamp()`
}

type ProposalRow = {
  id: string
  run_id: string
  source: string
  source_name: string
  brand: string
  brand_name: string
  campaign_id: string
  campaign_name: string | null
  current_won: bigint
  proposed_won: bigint
  evidence: ProposalView["evidence"]
  reason: string
  status: ProposalView["status"]
  created_at: Date
  expires_at: Date
  decided_by: string | null
  decided_at: Date | null
  decision_note: string | null
  executed_at: Date | null
  result: ProposalView["result"]
  error_type: ProposalView["errorType"]
}

/** 제안 줄(곳 · 브랜드 · 캠페인 이름 · 결정한 사람 이름을 붙임) */
export async function proposalsWhere(db: PrismaClient, where: Prisma.Sql) {
  const rows = await db.$queryRaw<ProposalRow[]>`
    SELECT p.id::text AS id, p.run_id::text AS run_id, a.source_code AS source, s.display_name AS source_name,
      a.brand_id AS brand, b.name AS brand_name, p.campaign_id,
      (SELECT g.group_name FROM daily_group_total g
        WHERE g.account_id = p.account_id AND g.group_kind = 'campaign' AND g.group_key = p.campaign_id
        ORDER BY g.business_day DESC LIMIT 1) AS campaign_name,
      p.current_won, p.proposed_won, p.evidence, p.reason, p.status::text AS status, p.created_at, p.expires_at,
      o.display_name AS decided_by, p.decided_at, p.decision_note, p.executed_at, p.result, p.error_type
    FROM agent_proposal p JOIN source_account a ON a.id = p.account_id JOIN source s ON s.code = a.source_code
      JOIN brand b ON b.id = a.brand_id LEFT JOIN operator o ON o.id = p.decided_by
    WHERE ${where} ORDER BY p.created_at, p.id`
  return rows.map((r): ProposalView => ({
    id: r.id,
    runId: r.run_id,
    source: r.source,
    sourceName: r.source_name,
    brand: r.brand,
    brandName: r.brand_name,
    campaign: r.campaign_id,
    campaignName: r.campaign_name ?? r.campaign_id,
    currentWon: Number(r.current_won),
    proposedWon: Number(r.proposed_won),
    evidence: r.evidence,
    reason: r.reason,
    status: r.status,
    createdAt: r.created_at.toISOString(),
    expiresAt: r.expires_at.toISOString(),
    decidedBy: r.decided_by,
    decidedAt: iso(r.decided_at),
    decisionNote: r.decision_note,
    executedAt: iso(r.executed_at),
    result: r.result,
    errorType: r.error_type,
  }))
}

/** 실행 한 건(질문 → 단계 → 제안 → 결정 → 실행) */
export async function readRun(
  db: PrismaClient,
  runId: unknown,
): Promise<OpsResult<RunView>> {
  if (!isUuid(runId)) return notFound()
  await settle(db, runId)
  const [r] = await db.$queryRaw<
    {
      id: string
      conversation_id: string
      question: string
      status: RunView["status"]
      error_type: string | null
      answer: string | null
      evidence: Evidence[] | null
      unverified: string[] | null
      mode: RunView["mode"]
      model: string | null
      operator_name: string
      input_tokens: number
      output_tokens: number
      started_at: Date
      finished_at: Date | null
    }[]
  >`
    SELECT r.id::text AS id, r.conversation_id::text AS conversation_id, r.question, r.status::text AS status,
      r.error_type, r.answer, r.evidence, r.unverified, r.mode::text AS mode, r.model,
      o.display_name AS operator_name, r.input_tokens, r.output_tokens, r.started_at, r.finished_at
    FROM agent_run r JOIN operator o ON o.id = r.operator_id WHERE r.id = ${runId}::uuid`
  if (!r) return notFound()
  const steps = await db.$queryRaw<
    {
      seq: number
      kind: StepView["kind"]
      tool: string | null
      input: unknown
      output: unknown
      is_error: boolean
      started_at: Date
      duration_ms: number
    }[]
  >`
    SELECT seq, kind::text AS kind, tool, input, output, is_error, started_at, duration_ms
    FROM agent_step WHERE run_id = ${runId}::uuid ORDER BY seq`
  // 이 실행이 만든 제안 + 같은 캠페인에 이미 대기 중이라 새로 만들지 않고 다시 보인 제안(도구 결과 existing — SC-2.4)
  const proposals = await proposalsWhere(
    db,
    Prisma.sql`(p.run_id = ${runId}::uuid OR p.id IN (
      SELECT (st.output->>'proposalId')::uuid FROM agent_step st
      WHERE st.run_id = ${runId}::uuid AND st.tool = 'propose_budget_change' AND NOT st.is_error
        AND st.output ? 'proposalId'))`,
  )
  return ok({
    id: r.id,
    conversationId: r.conversation_id,
    question: r.question,
    status: r.status,
    errorType: r.error_type,
    answer: r.answer,
    evidence: r.evidence ?? [],
    unverified: r.unverified ?? [],
    mode: r.mode,
    model: r.model,
    operatorName: r.operator_name,
    inputTokens: r.input_tokens,
    outputTokens: r.output_tokens,
    startedAt: r.started_at.toISOString(),
    finishedAt: iso(r.finished_at),
    steps: steps.map((s) => ({
      seq: s.seq,
      kind: s.kind,
      tool: s.tool,
      input: s.input,
      output: s.output,
      isError: s.is_error,
      startedAt: s.started_at.toISOString(),
      durationMs: s.duration_ms,
    })),
    proposals,
  })
}

export { settle as settleAgent }
