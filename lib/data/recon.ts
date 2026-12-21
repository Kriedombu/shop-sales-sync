// SC-11 입금 대조 읽기(뒤 순서 13-E · docs/spec/screens.md SC-11 – SC-11.3) — 세션의 고객사 DB만 읽는다(다른 고객사의 건은 없음 → 「찾을 수 없음」)
// 목록 · 요약 · 탭 수는 같은 줄 묶음 하나에서 셈한다(화면 요약 = 표 = 내보내기 · T-98). 대조 건은 고객사 90일 안 수백 줄이라 기간 · 곳 · 브랜드로 읽은 뒤 탭 · 꼴 · 쪽을 나눈다
import { Prisma, type PrismaClient } from "@prisma/client"
import type { Session } from "../auth/session-core"
import { bizDiff } from "../recon/bizday.mjs"
import {
  LINK_CANDIDATES,
  LINK_DAYS,
  OPEN_KINDS,
  RECON_PAGE_SIZE,
  RECON_SOURCES,
  tabOf,
  type OpenKind,
  type ReconQuery,
  type ReconStatus,
  type ReconTab,
  type StatementSource,
} from "./recon-query"
import { addDays } from "../collect/time.mjs"

export * from "./recon-query"

type Db = Pick<Session, "db">

export type ReconRow = {
  id: string
  status: ReconStatus
  resolved: boolean
  matchKind: "exact" | "batch" | "manual" | null
  /** 판매 곳(정산서 곳의 판매 곳 · 정산서 없는 입금은 표기 꼴에서) */
  mall: string | null
  mallName: string | null
  brand: string | null
  brandName: string | null
  payDate: string | null
  receivedOn: string | null
  periodFrom: string | null
  periodTo: string | null
  statements: number
  txns: number
  expected: number | null
  received: number | null
  counterparty: string | null
  diff: number
}

export type ReconPage = {
  rows: ReconRow[]
  total: number
  page: number
  pages: number
  counts: Record<ReconTab, number>
  summary: {
    /** 정산서 지급액 합(정산서가 있는 건 · 기다림 포함) */
    expected: number
    expectedCount: number
    /** 맞은 입금 합(맞음 · 늦음) */
    matched: number
    matchedCount: number
    /** 안 맞은 건수(처리하지 않은 것) */
    open: number
    waiting: number
    /** 받은 입금 − 지급액(정산서가 있는 건 · 기다림 뺌) */
    diff: number
  }
  lastAt: { bank: string | null; statement: string | null }
  /** 정산서 곳마다 마지막으로 받은 시각(RECON_SOURCES 차례) — 오래 받지 못한 곳은 목록 위 경고(staleSources) */
  statementSources: StatementSource[]
  brands: { id: string; name: string }[]
  /** 판매 곳 거르기 이름(RECON_SOURCES 차례) */
  malls: { code: string; name: string }[]
}

type RawRow = {
  id: string
  status: ReconStatus
  match_kind: ReconRow["matchKind"]
  resolved_at: Date | null
  mall: string | null
  mall_name: string | null
  brand_id: string | null
  brand_name: string | null
  pay_date: string | null
  received_on: string | null
  period_from: string | null
  period_to: string | null
  statements: number
  txns: number
  expected_won: bigint | null
  received_won: bigint | null
  counterparty: string | null
  diff_won: bigint
}

const num = (v: bigint | null) => (v === null ? null : Number(v))

/** 은행 계정(입금이 있는 곳) */
const BANK_ACCOUNTS = Prisma.sql`(SELECT a.id FROM source_account a JOIN source s ON s.code = a.source_code WHERE s.kind = 'bank')`

/** 기간 · 곳 · 브랜드에 드는 건(곳은 정산서 곳의 판매 곳 · 정산서 없는 입금은 표기 꼴 「<글자>정산 …」의 곳) */
async function caseRows(
  db: PrismaClient,
  q: Pick<ReconQuery, "from" | "to" | "source" | "brand">,
): Promise<ReconRow[]> {
  const rows = await db.$queryRaw<RawRow[]>`
    WITH base AS (
      SELECT c.id::text AS id, c.status::text AS status, c.match_kind::text AS match_kind, c.resolved_at,
        c.brand_id, c.pay_date::text AS pay_date, c.received_on::text AS received_on,
        jsonb_array_length(c.statement_refs)::int AS statements, jsonb_array_length(c.txn_ids)::int AS txns,
        c.expected_won, c.received_won, c.diff_won, t.cp AS counterparty, p.period_from, p.period_to,
        coalesce(replace(c.source_code, 'settle-', 'mall-'),
          'mall-' || lower(substring(t.cp from '^([A-Z])정산 '))) AS mall
      FROM recon_case c
      LEFT JOIN LATERAL (
        SELECT r.metrics->>'counterparty' AS cp FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
        WHERE cv.external_id = c.txn_ids->>0 AND cv.account_id IN ${BANK_ACCOUNTS} LIMIT 1
      ) t ON TRUE
      LEFT JOIN LATERAL (
        SELECT r.metrics->>'period_from' AS period_from, r.metrics->>'period_to' AS period_to
        FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
        WHERE cv.account_id::text = c.statement_refs->0->>'accountId' AND cv.external_id = c.statement_refs->0->>'settleId'
      ) p ON TRUE
      WHERE coalesce(c.pay_date, c.received_on) BETWEEN ${q.from}::date AND ${q.to}::date
    )
    SELECT b.*, m.display_name AS mall_name, br.name AS brand_name
    FROM base b LEFT JOIN source m ON m.code = b.mall LEFT JOIN brand br ON br.id = b.brand_id
    WHERE (${q.source}::text IS NULL OR b.mall = ${q.source}) AND (${q.brand}::text IS NULL OR b.brand_id = ${q.brand})
    ORDER BY coalesce(b.pay_date, b.received_on) DESC, b.mall NULLS LAST, b.brand_id NULLS LAST, b.id`
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    resolved: r.resolved_at !== null,
    matchKind: r.match_kind,
    mall: r.mall,
    mallName: r.mall_name,
    brand: r.brand_id,
    brandName: r.brand_name,
    payDate: r.pay_date,
    receivedOn: r.received_on,
    periodFrom: r.period_from,
    periodTo: r.period_to,
    statements: r.statements,
    txns: r.txns,
    expected: num(r.expected_won),
    received: num(r.received_won),
    counterparty: r.counterparty,
    diff: Number(r.diff_won),
  }))
}

/** 요약 띠(T-98 — 화면 = SQL · 시험 test/db/recon-screen이 같은 줄을 따로 셈해 견줌) */
export function summaryOf(rows: readonly ReconRow[]): ReconPage["summary"] {
  const withS = rows.filter((r) => r.statements > 0)
  const matched = rows.filter(
    (r) => r.status === "matched" || r.status === "late",
  )
  return {
    expected: withS.reduce((a, r) => a + (r.expected ?? 0), 0),
    expectedCount: withS.length,
    matched: matched.reduce((a, r) => a + (r.received ?? 0), 0),
    matchedCount: matched.length,
    open: rows.filter((r) => tabOf(r.status, r.resolved) === "mismatch").length,
    waiting: rows.filter((r) => r.status === "waiting").length,
    diff: withS
      .filter((r) => r.status !== "waiting")
      .reduce((a, r) => a + r.diff, 0),
  }
}

/** 탭 · 꼴로 거른 줄(목록 · 내보내기가 같은 함수) */
export function rowsOfTab(
  rows: readonly ReconRow[],
  tab: ReconTab,
  kind: OpenKind | null,
): ReconRow[] {
  return rows.filter(
    (r) =>
      (tab === "all" || tabOf(r.status, r.resolved) === tab) &&
      (kind === null || r.status === kind),
  )
}

/** 거르기 · 탭 · 쪽에 맞는 줄과 요약 */
export async function listRecon(s: Db, q: ReconQuery): Promise<ReconPage> {
  const [rows, last, brands, malls, settle] = await Promise.all([
    caseRows(s.db, q),
    s.db.$queryRaw<{ kind: string; at: string | null }[]>`
      SELECT s.kind::text AS kind, max(a.watermark->>'last_success_at') AS at
      FROM source_account a JOIN source s ON s.code = a.source_code
      WHERE s.kind IN ('bank', 'settlement') GROUP BY s.kind`,
    s.db.$queryRaw<{ id: string; name: string }[]>`
      SELECT id, name FROM brand ORDER BY id`,
    s.db.$queryRaw<{ code: string; name: string }[]>`
      SELECT code, display_name AS name FROM source
      WHERE code = ANY(${[...RECON_SOURCES]}::text[]) ORDER BY code`,
    s.db.$queryRaw<StatementSource[]>`
      SELECT s.code, s.display_name AS name, m.display_name AS "mallName",
             max(a.watermark->>'last_success_at') AS at
      FROM source_account a JOIN source s ON s.code = a.source_code
      LEFT JOIN source m ON m.code = replace(s.code, 'settle-', 'mall-')
      WHERE s.kind = 'settlement'
      GROUP BY s.code, s.display_name, m.display_name`,
  ])
  const counts = {
    mismatch: 0,
    waiting: 0,
    matched: 0,
    resolved: 0,
    all: rows.length,
  }
  for (const r of rows) counts[tabOf(r.status, r.resolved)]++
  const tabRows = rowsOfTab(rows, q.tab, q.kind)
  const pages = Math.max(1, Math.ceil(tabRows.length / RECON_PAGE_SIZE))
  const page = Math.min(q.page, pages)
  return {
    rows: tabRows.slice((page - 1) * RECON_PAGE_SIZE, page * RECON_PAGE_SIZE),
    total: tabRows.length,
    page,
    pages,
    counts,
    summary: summaryOf(rows),
    lastAt: {
      bank: last.find((x) => x.kind === "bank")?.at ?? null,
      statement: last.find((x) => x.kind === "settlement")?.at ?? null,
    },
    statementSources: RECON_SOURCES.flatMap((code) =>
      settle.filter((x) => x.code === code.replace("mall-", "settle-")),
    ),
    brands,
    malls: RECON_SOURCES.flatMap((code) =>
      malls.filter((m) => m.code === code),
    ),
  }
}

/** 내보내기 — 화면 표와 같은 줄(쪽 없이) */
export async function reconRowsForExport(
  s: Db,
  q: Pick<ReconQuery, "from" | "to" | "source" | "brand" | "tab" | "kind">,
) {
  return rowsOfTab(await caseRows(s.db, q), q.tab, q.kind)
}

/** 건 열쇠 → 지금 건 ID(이어 붙이기 · 떼기 뒤 다시 셈으로 건이 합쳐지거나 나뉨 — 없으면 null) */
export async function caseIdOf(s: Db, caseKey: string): Promise<string | null> {
  const [r] = await s.db.$queryRaw<{ id: string }[]>`
    SELECT id::text AS id FROM recon_case WHERE case_key = ${caseKey} LIMIT 1`
  return r?.id ?? null
}

/** 입금 하나가 든 지금 건 ID */
export async function caseIdOfTxn(
  s: Db,
  txnId: string,
): Promise<string | null> {
  const [r] = await s.db.$queryRaw<{ id: string }[]>`
    SELECT id::text AS id FROM recon_case WHERE txn_ids ? ${txnId} LIMIT 1`
  return r?.id ?? null
}

export type CaseStatement = {
  accountId: string
  settleId: string
  payDate: string
  periodFrom: string | null
  periodTo: string | null
  gross: number | null
  fee: number | null
  deduction: number | null
  payout: number
  revision: number | null
}

export type CaseDeposit = {
  txnId: string
  day: string
  amount: number
  counterparty: string
  manual: boolean
}

export type CaseLine = {
  orderId: string
  theirs: number
  ours: number | null
}

export type CaseEvent = {
  id: string
  at: string
  kind: string
  who: string | null
  detail: Record<string, unknown>
}

export type ReconCase = ReconRow & {
  caseKey: string
  statementList: CaseStatement[]
  deposits: CaseDeposit[]
  lines: CaseLine[]
  linesDiff: number | null
  feeDiff: number | null
  resolveReason: string | null
  resolveNote: string | null
  resolvedAt: string | null
  resolvedBy: string | null
  /** 입금일 − 예정일(영업일 · 맞음 · 늦음 · 금액 다름) · 입금 없음은 예정일에서 지난 영업일 */
  lateBiz: number | null
  overdueBiz: number | null
  events: CaseEvent[]
}

/** 한 건(서랍) — 없는 건 · 다른 고객사의 건은 null(같은 「찾을 수 없음」 · E57) */
export async function readCase(
  s: Db,
  id: string,
  today: string,
): Promise<ReconCase | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const [c] = await s.db.$queryRaw<
    {
      case_key: string
      day: string
      statement_refs: { accountId: string; settleId: string }[]
      txn_ids: string[]
      lines_diff: number | null
      fee_diff_won: bigint | null
      resolve_reason: string | null
      resolve_note: string | null
      resolved_at: Date | null
      resolved_by: string | null
    }[]
  >`
    SELECT c.case_key, coalesce(c.pay_date, c.received_on)::text AS day, c.statement_refs, c.txn_ids,
      c.lines_diff, c.fee_diff_won, c.resolve_reason, c.resolve_note, c.resolved_at, o.display_name AS resolved_by
    FROM recon_case c LEFT JOIN operator o ON o.id = c.resolved_by
    WHERE c.id = ${id}::uuid`
  if (!c) return null
  const [row] = (
    await caseRows(s.db, {
      from: c.day,
      to: c.day,
      source: null,
      brand: null,
    })
  ).filter((r) => r.id === id)
  if (!row) return null
  const [statementList, deposits, events] = await Promise.all([
    s.db.$queryRaw<
      {
        account_id: string
        settle_id: string
        pay_date: string
        metrics: Record<string, unknown>
        payout: bigint
        revision: number | null
      }[]
    >`
      SELECT x."accountId" AS account_id, x."settleId" AS settle_id, cv.business_day::text AS pay_date,
        r.metrics, cv.amount_won AS payout, r.revision
      FROM jsonb_to_recordset(${JSON.stringify(c.statement_refs)}::jsonb) AS x("accountId" text, "settleId" text)
      JOIN current_version cv ON cv.account_id::text = x."accountId" AND cv.external_id = x."settleId"
      JOIN raw_record r ON r.id = cv.raw_id
      ORDER BY cv.business_day, x."settleId"`,
    s.db.$queryRaw<
      {
        txn_id: string
        day: string
        amount: bigint
        counterparty: string | null
        manual: boolean
      }[]
    >`
      SELECT cv.external_id AS txn_id, cv.business_day::text AS day, cv.amount_won AS amount,
        r.metrics->>'counterparty' AS counterparty,
        EXISTS (SELECT 1 FROM recon_link l WHERE l.txn_id = cv.external_id) AS manual
      FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
      WHERE cv.external_id = ANY(${c.txn_ids}::text[]) AND cv.account_id IN ${BANK_ACCOUNTS}
      ORDER BY cv.business_day, cv.external_id`,
    s.db.$queryRaw<
      {
        id: string
        at: Date
        kind: string
        who: string | null
        detail: Record<string, unknown>
      }[]
    >`
      SELECT e.id::text, e.at, e.kind::text AS kind, o.display_name AS who, e.detail
      FROM recon_event e LEFT JOIN operator o ON o.id = e.operator_id
      WHERE e.case_key = ${c.case_key} ORDER BY e.at, e.id`,
  ])
  const lines =
    c.statement_refs.length > 0
      ? await statementLines(s.db, c.statement_refs)
      : []
  const n = (v: unknown) =>
    typeof v === "number" ? v : v == null ? null : Number(v)
  const str = (v: unknown) => (typeof v === "string" ? v : null)
  const isOpen = (OPEN_KINDS as readonly string[]).includes(row.status)
  return {
    ...row,
    caseKey: c.case_key,
    statementList: statementList.map((x) => ({
      accountId: x.account_id,
      settleId: x.settle_id,
      payDate: x.pay_date,
      periodFrom: str(x.metrics.period_from),
      periodTo: str(x.metrics.period_to),
      gross: n(x.metrics.gross),
      fee: n(x.metrics.fee),
      deduction: n(x.metrics.deduction),
      payout: Number(x.payout),
      revision: x.revision,
    })),
    deposits: deposits.map((d) => ({
      txnId: d.txn_id,
      day: d.day,
      amount: Number(d.amount),
      counterparty: d.counterparty ?? "",
      manual: d.manual,
    })),
    lines,
    linesDiff: c.lines_diff,
    feeDiff: num(c.fee_diff_won),
    resolveReason: c.resolve_reason,
    resolveNote: c.resolve_note,
    resolvedAt: c.resolved_at?.toISOString() ?? null,
    resolvedBy: c.resolved_by,
    lateBiz:
      row.payDate && row.receivedOn
        ? bizDiff(row.payDate, row.receivedOn)
        : null,
    overdueBiz:
      row.status === "missing" && row.payDate && isOpen
        ? Math.max(0, bizDiff(row.payDate, today))
        : null,
    events: events.map((e) => ({
      id: e.id,
      at: e.at.toISOString(),
      kind: e.kind,
      who: e.who,
      detail: e.detail,
    })),
  }
}

/** 정산서 줄 가운데 그 판매 계정 지금 판과 다른 줄(금액 다름 · 우리에게 없음) — lib/recon/recompute.mjs insideDiffs와 같은 견줌 */
async function statementLines(
  db: PrismaClient,
  refs: { accountId: string; settleId: string }[],
): Promise<CaseLine[]> {
  const rows = await db.$queryRaw<
    { order_id: string; theirs: bigint; ours: bigint | null }[]
  >`
    WITH st AS (
      SELECT a.brand_id, replace(a.source_code, 'settle-', 'mall-') AS mall, r.body
      FROM jsonb_to_recordset(${JSON.stringify(refs)}::jsonb) AS x("accountId" text, "settleId" text)
      JOIN current_version cv ON cv.account_id::text = x."accountId" AND cv.external_id = x."settleId"
      JOIN raw_record r ON r.id = cv.raw_id
      JOIN source_account a ON a.id = cv.account_id
    )
    SELECT l.order_id, l.amount AS theirs, oc.amount_won AS ours
    FROM st CROSS JOIN LATERAL jsonb_to_recordset(st.body->'lines') AS l(order_id text, amount bigint)
    LEFT JOIN source_account ma ON ma.brand_id = st.brand_id AND ma.source_code = st.mall
    LEFT JOIN current_version oc ON oc.account_id = ma.id AND oc.external_id = l.order_id
    WHERE oc.external_id IS NULL OR oc.amount_won <> l.amount
    ORDER BY l.order_id
    LIMIT 200`
  return rows.map((r) => ({
    orderId: r.order_id,
    theirs: Number(r.theirs),
    ours: num(r.ours),
  }))
}

export type LinkCandidate =
  | {
      kind: "statement"
      id: string
      accountId: string
      settleId: string
      payDate: string
      brandName: string | null
      periodFrom: string | null
      periodTo: string | null
      amount: number
    }
  | {
      kind: "txn"
      id: string
      txnId: string
      day: string
      counterparty: string
      amount: number
    }

/**
 * 이어 붙이기 후보(SC-11.3): 정산서 없는 입금 → 같은 곳의 짝 없는 정산서(입금 없음 · 기다림) · 입금 없는 정산서 → 정산서와 맞지 않은 입금
 * (정산서 없는 입금 · 대조 밖 입금 — 표기를 바꾼 입금 F20). 둘 다 지난 30일 · 금액 차 · 날짜 차가 작은 차례 · 20건
 */
export async function linkCandidates(
  s: Db,
  c: Pick<
    ReconCase,
    "status" | "mall" | "deposits" | "statementList" | "expected" | "payDate"
  >,
  search = "",
): Promise<LinkCandidate[]> {
  const like = `%${search.replace(/[%_\\]/g, "\\$&")}%`
  if (c.status === "no_statement" && c.deposits[0]) {
    const t = c.deposits[0]
    const since = addDays(t.day, -LINK_DAYS)
    const rows = await s.db.$queryRaw<
      {
        account_id: string
        settle_id: string
        pay_date: string
        brand_name: string | null
        period_from: string | null
        period_to: string | null
        amount: bigint
      }[]
    >`
      SELECT x."accountId" AS account_id, x."settleId" AS settle_id, cv.business_day::text AS pay_date,
        b.name AS brand_name, r.metrics->>'period_from' AS period_from, r.metrics->>'period_to' AS period_to,
        cv.amount_won AS amount
      FROM recon_case k
      CROSS JOIN LATERAL jsonb_to_recordset(k.statement_refs) AS x("accountId" text, "settleId" text)
      JOIN current_version cv ON cv.account_id::text = x."accountId" AND cv.external_id = x."settleId"
      JOIN raw_record r ON r.id = cv.raw_id
      JOIN source_account a ON a.id = cv.account_id
      LEFT JOIN brand b ON b.id = a.brand_id
      WHERE k.status IN ('missing', 'waiting') AND jsonb_array_length(k.txn_ids) = 0
        AND (${c.mall}::text IS NULL OR replace(a.source_code, 'settle-', 'mall-') = ${c.mall})
        AND cv.business_day BETWEEN ${since}::date AND ${addDays(t.day, LINK_DAYS)}::date
        AND (${search} = '' OR b.name ILIKE ${like} OR x."settleId" ILIKE ${like} OR cv.amount_won::text LIKE ${like})
      ORDER BY abs(cv.amount_won - ${t.amount}), abs(cv.business_day - ${t.day}::date), x."settleId"
      LIMIT ${LINK_CANDIDATES}`
    return rows.map((r) => ({
      kind: "statement" as const,
      id: `${r.account_id}|${r.settle_id}`,
      accountId: r.account_id,
      settleId: r.settle_id,
      payDate: r.pay_date,
      brandName: r.brand_name,
      periodFrom: r.period_from,
      periodTo: r.period_to,
      amount: Number(r.amount),
    }))
  }
  if (c.status === "missing" && c.payDate) {
    const want = c.expected ?? 0
    const rows = await s.db.$queryRaw<
      {
        txn_id: string
        day: string
        counterparty: string | null
        amount: bigint
      }[]
    >`
      SELECT cv.external_id AS txn_id, cv.business_day::text AS day, r.metrics->>'counterparty' AS counterparty,
        cv.amount_won AS amount
      FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
      WHERE cv.account_id IN ${BANK_ACCOUNTS} AND cv.amount_won > 0
        AND cv.business_day BETWEEN ${addDays(c.payDate, -LINK_DAYS)}::date AND ${addDays(c.payDate, LINK_DAYS)}::date
        AND NOT EXISTS (SELECT 1 FROM recon_link l WHERE l.txn_id = cv.external_id)
        AND NOT EXISTS (SELECT 1 FROM recon_case k WHERE k.txn_ids ? cv.external_id AND k.status <> 'no_statement')
        AND (${search} = '' OR r.metrics->>'counterparty' ILIKE ${like} OR cv.amount_won::text LIKE ${like})
      ORDER BY abs(cv.amount_won - ${want}), abs(cv.business_day - ${c.payDate}::date), cv.external_id
      LIMIT ${LINK_CANDIDATES}`
    return rows.map((r) => ({
      kind: "txn" as const,
      id: r.txn_id,
      txnId: r.txn_id,
      day: r.day,
      counterparty: r.counterparty ?? "",
      amount: Number(r.amount),
    }))
  }
  return []
}
