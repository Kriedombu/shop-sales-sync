// 에이전트 기록 목록(SC-10 · docs/spec/screens.md) — 실행 한 줄에 첫 제안(대상 · 전 → 후 · 결정 · 실행 결과)을 붙인다
// - 거르기: 상태(제안 대기 · 실행됨 · 실패와 결과 모름 · 거절과 만료 · 제안 없음) · 기간(최근 7일 기본 · 30일) · 물은 사람 · 30줄씩
// - 결과를 모르는 제안(approved로 멈춤)은 거르기와 상관없이 세어 목록 위 경고 띠에(그 실행으로 가는 링크)
// - 읽기 전에 멈춘 실행 · 만료를 판정한다(lib/agent/runs.ts settleAgent) · 세션의 DB만
import { Prisma, type PrismaClient } from "@prisma/client"
import { HISTORY_PAGE } from "./config.mjs"
import { settleAgent, type ProposalView } from "./runs"

export { HISTORY_PAGE }
export const HISTORY_STATUSES = [
  "all",
  "pending",
  "executed",
  "failed",
  "rejected",
  "none",
] as const
export type HistoryStatus = (typeof HISTORY_STATUSES)[number]
export const HISTORY_DAYS = [7, 30] as const

export type HistoryQuery = {
  status: HistoryStatus
  days: (typeof HISTORY_DAYS)[number]
  asker: string | null
  page: number
  /** 서랍으로 연 실행 */
  run: string | null
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** 주소 쿼리 → 거르기(모르는 값은 기본으로) */
export function historyQueryOf(
  p: Record<string, string | string[] | undefined>,
): HistoryQuery {
  const status = one(p.status)
  const days = Number(one(p.days))
  const page = Number(one(p.page))
  const asker = one(p.asker)
  const run = one(p.run)
  return {
    status: HISTORY_STATUSES.includes(status as HistoryStatus)
      ? (status as HistoryStatus)
      : "all",
    days: days === 30 ? 30 : 7,
    asker: asker && asker.length <= 64 ? asker : null,
    page: Number.isInteger(page) && page >= 1 && page <= 1000 ? page : 1,
    run: run && run.length <= 64 ? run : null,
  }
}

export type HistoryRow = {
  id: string
  startedAt: string
  asker: string
  question: string
  mode: "mock" | "live"
  status: "running" | "done" | "failed"
  errorType: string | null
  proposals: number
  first:
    | (Pick<
        ProposalView,
        | "campaign"
        | "campaignName"
        | "currentWon"
        | "proposedWon"
        | "status"
        | "decidedBy"
        | "decidedAt"
        | "errorType"
      > & {
        /** 결정 전에 이 제안을 다시 보인 다른 실행 가운데 가장 늦은 것(R-360 — 질문 시각과 결정 시각이 벌어져 보이던 것) */
        shownAgainIn: { runId: string; startedAt: string } | null
      })
    | null
}

export type History = {
  rows: HistoryRow[]
  total: number
  /** 결과를 모르는 제안 수 · 그 가운데 가장 최근 실행 */
  unknown: { count: number; runId: string | null }
  askers: { id: string; name: string }[]
}

const STATUS_WHERE: Record<Exclude<HistoryStatus, "all">, Prisma.Sql> = {
  pending: Prisma.sql`EXISTS (SELECT 1 FROM agent_proposal p WHERE p.run_id = r.id AND p.status = 'pending')`,
  executed: Prisma.sql`EXISTS (SELECT 1 FROM agent_proposal p WHERE p.run_id = r.id AND p.status = 'executed')`,
  failed: Prisma.sql`EXISTS (SELECT 1 FROM agent_proposal p WHERE p.run_id = r.id AND p.status IN ('failed', 'approved'))`,
  rejected: Prisma.sql`EXISTS (SELECT 1 FROM agent_proposal p WHERE p.run_id = r.id AND p.status IN ('rejected', 'expired'))`,
  none: Prisma.sql`NOT EXISTS (SELECT 1 FROM agent_proposal p WHERE p.run_id = r.id)`,
}

/** 기록 목록 */
export async function listHistory(
  db: PrismaClient,
  q: HistoryQuery,
): Promise<History> {
  await settleAgent(db)
  const where = Prisma.join(
    [
      Prisma.sql`r.started_at >= clock_timestamp() - make_interval(days => ${q.days}::int)`,
      ...(q.asker ? [Prisma.sql`r.operator_id = ${q.asker}`] : []),
      ...(q.status === "all" ? [] : [STATUS_WHERE[q.status]]),
    ],
    " AND ",
  )
  const [rows, [{ n }], unknown, askers] = await Promise.all([
    db.$queryRaw<
      {
        id: string
        started_at: Date
        asker: string
        question: string
        mode: HistoryRow["mode"]
        status: HistoryRow["status"]
        error_type: string | null
        proposals: number
        campaign_id: string | null
        campaign_name: string | null
        current_won: bigint | null
        proposed_won: bigint | null
        p_status: ProposalView["status"] | null
        decided_by: string | null
        decided_at: Date | null
        p_error: ProposalView["errorType"]
        shown_again_in: { id: string; at: string } | null
      }[]
    >`
      SELECT r.id::text AS id, r.started_at, o.display_name AS asker, r.question, r.mode::text AS mode,
        r.status::text AS status, r.error_type,
        (SELECT count(*)::int FROM agent_proposal x WHERE x.run_id = r.id) AS proposals,
        f.campaign_id, f.campaign_name, f.current_won, f.proposed_won, f.status AS p_status,
        f.decided_by, f.decided_at, f.error_type AS p_error, f.shown_again_in
      FROM agent_run r JOIN operator o ON o.id = r.operator_id
      LEFT JOIN LATERAL (
        SELECT p.campaign_id, p.current_won, p.proposed_won, p.status::text AS status, d.display_name AS decided_by,
          p.decided_at, p.error_type,
          -- 결정 전에 이 제안을 다시 보인(같은 캠페인 대기 — E44) 다른 실행 가운데 가장 늦은 것(R-360 — 승인은 어느 실행 화면에서 눌렀는지 남지 않음)
          (SELECT jsonb_build_object('id', st.run_id::text, 'at', ar.started_at)
            FROM agent_step st JOIN agent_run ar ON ar.id = st.run_id
            WHERE p.decided_at IS NOT NULL AND st.run_id <> r.id AND st.tool = 'propose_budget_change'
              AND NOT st.is_error AND st.output->>'proposalId' = p.id::text AND st.started_at <= p.decided_at
            ORDER BY st.started_at DESC LIMIT 1) AS shown_again_in,
          (SELECT g.group_name FROM daily_group_total g
            WHERE g.account_id = p.account_id AND g.group_kind = 'campaign' AND g.group_key = p.campaign_id
            ORDER BY g.business_day DESC LIMIT 1) AS campaign_name
        FROM agent_proposal p LEFT JOIN operator d ON d.id = p.decided_by
        WHERE p.run_id = r.id ORDER BY p.created_at, p.id LIMIT 1
      ) f ON TRUE
      WHERE ${where}
      ORDER BY r.started_at DESC, r.id
      LIMIT ${HISTORY_PAGE} OFFSET ${(q.page - 1) * HISTORY_PAGE}`,
    db.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM agent_run r WHERE ${where}`,
    db.$queryRaw<{ n: number; run_id: string | null }[]>`
      SELECT count(*)::int AS n,
        (SELECT p2.run_id::text FROM agent_proposal p2 WHERE p2.status = 'approved'
          ORDER BY p2.decided_at DESC NULLS LAST LIMIT 1) AS run_id
      FROM agent_proposal WHERE status = 'approved'`,
    db.$queryRaw<{ id: string; name: string }[]>`
      SELECT DISTINCT o.id, o.display_name AS name FROM agent_run r JOIN operator o ON o.id = r.operator_id
      WHERE r.started_at >= clock_timestamp() - interval '31 days' ORDER BY name, o.id`,
  ])
  return {
    rows: rows.map((r) => ({
      id: r.id,
      startedAt: r.started_at.toISOString(),
      asker: r.asker,
      question: r.question,
      mode: r.mode,
      status: r.status,
      errorType: r.error_type,
      proposals: r.proposals,
      first:
        r.p_status === null
          ? null
          : {
              campaign: r.campaign_id ?? "",
              campaignName: r.campaign_name ?? r.campaign_id ?? "",
              currentWon: Number(r.current_won),
              proposedWon: Number(r.proposed_won),
              status: r.p_status,
              decidedBy: r.decided_by,
              decidedAt: r.decided_at ? r.decided_at.toISOString() : null,
              errorType: r.p_error,
              shownAgainIn: r.shown_again_in
                ? {
                    runId: r.shown_again_in.id,
                    startedAt: new Date(r.shown_again_in.at).toISOString(),
                  }
                : null,
            },
    })),
    total: n,
    unknown: { count: unknown[0]?.n ?? 0, runId: unknown[0]?.run_id ?? null },
    askers,
  }
}
