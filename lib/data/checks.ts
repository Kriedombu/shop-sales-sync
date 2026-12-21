// SC-3 수집 로그의 「확인 필요」(docs/spec/screens.md · 먼저 순서 6 결정 6-2 ①) — 판 충돌(version_conflict)과
// 「빠졌을 수 있음」(job_event possible_gap)을 알아챈 시각이 늦은 것부터 한 쪽 20줄로 읽는다.
// 데이터 접근 층은 고객사 인자를 받지 않고 세션의 DB만 쓴다 — 다른 고객사의 줄은 내 DB에 없다(E14)
// 「확인함」(누가 · 언제 — REQ-46 · 결정 8-1 ①): 판 충돌은 그 줄의 칸 · 빠졌을 수 있음은 그 작업의 칸(collect_job.acked_at)
import { dateText, dateTimeText } from "kriedombu-ui"
import type { Session } from "../auth/session-core"
import { BRAND_NAME } from "../db/brand.mjs"
import { COPY } from "../../app/copy"

const W = COPY.screens.collect.checks.what

export const CHECKS_PAGE_SIZE = 20

export type CheckRow = {
  id: string
  kind: "conflict" | "gap"
  /** 곳 · 브랜드 */
  where: string
  /** 외부 ID(빠졌을 수 있음 줄은 없음) */
  externalId: string | null
  /** 무엇이 이상한지(판 정보 · 기간 포함) */
  what: string
  /** 지금 판 · 새 판 금액(빠졌을 수 있음 줄은 없음) */
  current: string | null
  incoming: string | null
  /** 알아챈 시각 */
  at: string
  /** 확인한 사람 · 시각(확인 전이면 null) */
  acked: { by: string; at: string } | null
}

export type ChecksPage = { rows: CheckRow[]; total: number; page: number }

type Raw = {
  kind: "conflict" | "gap"
  id: string
  at: Date
  source: string
  brand: string
  external_id: string | null
  rule: "same_revision" | "same_revised_at" | null
  current_won: string | null
  incoming_won: string | null
  revision: number | null
  revised_at: Date | null
  gap: {
    from?: string
    to?: string
    first_total?: number
    last_total?: number
  } | null
  acked_at: Date | null
  acked_by: string | null
}

const won = (v: string | null) =>
  v === null ? null : `${BigInt(v).toLocaleString("ko-KR")}원`

/** 화면 글(서버에서 만들어 넘김) */
export function checkRow(r: Raw): CheckRow {
  const where = `${r.source} · ${r.brand}`
  const acked = r.acked_at
    ? { by: r.acked_by ?? "", at: dateTimeText(r.acked_at.toISOString()) }
    : null
  if (r.kind === "gap") {
    const g = r.gap ?? {}
    const range =
      g.from && g.to ? `${dateText(g.from)} - ${dateText(g.to)} ` : ""
    const counts =
      g.first_total !== undefined && g.last_total !== undefined
        ? W.counts(
            g.first_total.toLocaleString("ko-KR"),
            g.last_total.toLocaleString("ko-KR"),
          )
        : ""
    return {
      id: `gap-${r.id}`,
      kind: "gap",
      where,
      externalId: null,
      what: W.gap(range, counts),
      current: null,
      incoming: null,
      at: dateTimeText(r.at.toISOString()),
      acked,
    }
  }
  const what =
    r.rule === "same_revised_at"
      ? W.sameRevisedAt(
          r.revised_at ? dateTimeText(r.revised_at.toISOString()) : "—",
        )
      : W.sameRevision(String(r.revision ?? "—"))
  return {
    id: `conflict-${r.id}`,
    kind: "conflict",
    where,
    externalId: r.external_id,
    what,
    current: won(r.current_won),
    incoming: won(r.incoming_won),
    at: dateTimeText(r.at.toISOString()),
    acked,
  }
}

const LIST_SQL = `
SELECT * FROM (
  SELECT 'conflict' AS kind, vc.id::text AS id, vc.detected_at AS at, s.display_name AS source, ${BRAND_NAME} AS brand,
    vc.external_id, vc.rule::text AS rule, cr.amount_won::text AS current_won, ir.amount_won::text AS incoming_won,
    cr.revision, cr.revised_at, NULL::jsonb AS gap, vc.acked_at, ao.display_name AS acked_by
  FROM version_conflict vc
  LEFT JOIN operator ao ON ao.id = vc.acked_by
  JOIN raw_record cr ON cr.id = vc.current_raw_id
  JOIN raw_record ir ON ir.id = vc.incoming_raw_id
  JOIN source_account a ON a.id = vc.account_id
  JOIN source s ON s.code = a.source_code
  LEFT JOIN brand b ON b.id = a.brand_id
  UNION ALL
  SELECT 'gap', e.id::text, e.occurred_at, s.display_name, ${BRAND_NAME}, NULL, NULL, NULL, NULL, NULL, NULL, e.detail,
    j.acked_at, ao.display_name
  FROM job_event e
  JOIN collect_job j ON j.id = e.job_id
  LEFT JOIN operator ao ON ao.id = j.acked_by
  JOIN source_account a ON a.id = j.account_id
  JOIN source s ON s.code = a.source_code
  LEFT JOIN brand b ON b.id = a.brand_id
  WHERE e.type = 'possible_gap'
) x
ORDER BY at DESC, kind, id DESC
LIMIT $1 OFFSET $2`

const COUNT_SQL = `
SELECT (SELECT count(*) FROM version_conflict)::int
  + (SELECT count(*) FROM job_event WHERE type = 'possible_gap')::int AS n`

/** 쪽 번호(주소의 ?checks=) — 1보다 작거나 글자면 1 */
export function checksPageOf(v: string | string[] | undefined) {
  const n = Number(Array.isArray(v) ? v[0] : v)
  return Number.isInteger(n) && n > 1 ? n : 1
}

export async function listChecks(
  s: Pick<Session, "db">,
  page = 1,
): Promise<ChecksPage> {
  const [count] = await s.db.$queryRawUnsafe<{ n: number }[]>(COUNT_SQL)
  const total = count?.n ?? 0
  const last = Math.max(1, Math.ceil(total / CHECKS_PAGE_SIZE))
  const p = Math.min(page, last)
  const rows = await s.db.$queryRawUnsafe<Raw[]>(
    LIST_SQL,
    CHECKS_PAGE_SIZE,
    (p - 1) * CHECKS_PAGE_SIZE,
  )
  return { rows: rows.map(checkRow), total, page: p }
}
