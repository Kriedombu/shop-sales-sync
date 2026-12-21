// 입금 대조 다시 셈(뒤 순서 13 · 결정 D-047 · data-model.md 「입금 대조」 「다시 셈」 「처리 남기기」).
// 은행 · 정산서 · 판매 계정의 작업이 끝날 때 부른다(끝 트랜잭션 다음 짧은 트랜잭션). 고객사의 지금 판(정산서 · 은행 입금)과
// 사람 짝을 읽어 rules.mjs로 건을 만들고, 대조 잠금 안에서 건 열쇠로 덮어쓴다 — 몇 번 셈해도 같은 결과(T-93).
// 처리한 건은 꼴 · 기대 금액 · 받은 금액이 그대로면 처리를 남기고, 바뀌면 처리를 비우고 「처리 뒤 바뀜」 기록(T-94)
import { kstDay } from "../collect/time.mjs"
import { addBiz } from "./bizday.mjs"
import { MATCHED_STATUSES, OPEN_STATUSES, reconcile } from "./rules.mjs"

/**
 * @typedef {import("@prisma/client").PrismaClient} Db
 * @typedef {Omit<Db, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">} Tx
 * @typedef {import("./rules.mjs").Case} Case
 */

/** 대조 잠금(pg_advisory_xact_lock — 고객사 DB마다 하나라 상수) */
export const RECON_LOCK = "recon|recompute"
/** 다시 셈이 보는 기간(지급 예정일 · 거래일 — 오늘에서 뒤로) */
export const RECON_DAYS = 90

/** 정산서 곳 → 그 판매 곳(정산서 줄 견줌 · 수수료율) */
export const mallOf = (/** @type {string} */ settle) =>
  settle.replace(/^settle-/, "mall-")
/** 정산서 곳의 글자(입금자 표기) */
export const letterOf = (/** @type {string} */ settle) =>
  settle.slice(-1).toUpperCase()

const isOpen = (/** @type {string} */ s) =>
  /** @type {readonly string[]} */ (OPEN_STATUSES).includes(s)

/**
 * 다시 셈의 재료(지금 판) — 정산서 · 은행 입금 · 사람 짝
 * @param {Tx} db
 * @param {string} today
 */
export async function loadInputs(db, today) {
  const since = addBiz(today, -RECON_DAYS)
  /** @type {{ account_id: string, source_code: string, brand_id: string, seller_no: string | null, settle_id: string, pay_date: string, payout: bigint }[]} */
  const st = await db.$queryRaw`
    SELECT a.id::text AS account_id, a.source_code, a.brand_id, b.seller_no, cv.external_id AS settle_id,
      cv.business_day::text AS pay_date, cv.amount_won AS payout
    FROM current_version cv
    JOIN source_account a ON a.id = cv.account_id
    JOIN source s ON s.code = a.source_code AND s.kind = 'settlement'
    JOIN brand b ON b.id = a.brand_id
    WHERE cv.business_day >= ${since}::date`
  /** @type {{ txn_id: string, day: string, amount: bigint, counterparty: string, memo: string }[]} */
  const tx = await db.$queryRaw`
    SELECT cv.external_id AS txn_id, cv.business_day::text AS day, cv.amount_won AS amount,
      coalesce(r.metrics->>'counterparty', '') AS counterparty, coalesce(r.metrics->>'memo', '') AS memo
    FROM current_version cv
    JOIN raw_record r ON r.id = cv.raw_id
    JOIN source_account a ON a.id = cv.account_id
    JOIN source s ON s.code = a.source_code AND s.kind = 'bank'
    WHERE cv.business_day >= ${since}::date AND cv.amount_won > 0`
  /** @type {{ txn_id: string, statement_refs: { accountId: string, settleId: string }[] }[]} */
  const links =
    await db.$queryRaw`SELECT txn_id, statement_refs FROM recon_link`
  return {
    statements: st.map((x) => ({
      accountId: x.account_id,
      settleId: x.settle_id,
      source: x.source_code,
      letter: letterOf(x.source_code),
      brandId: x.brand_id,
      sellerNo: x.seller_no,
      payDate: x.pay_date,
      payout: Number(x.payout),
    })),
    txns: tx.map((x) => ({
      txnId: x.txn_id,
      day: x.day,
      amount: Number(x.amount),
      counterparty: x.counterparty,
      memo: x.memo,
    })),
    links: links.map((l) => ({ txnId: l.txn_id, refs: l.statement_refs })),
  }
}

/**
 * 정산서 안쪽 견줌(T-95): 정산서마다 ① 줄 ↔ 그 판매 계정 지금 판의 다른 줄 수(금액 다름 · 우리에게 없음)
 * ② 수수료 − 비용 설정의 그 판매 곳 수수료율(기간 끝 날 유효한 값)로 셈한 값(설정 없으면 null)
 * @param {Tx} db
 * @param {{ accountId: string, settleId: string }[]} refs
 * @returns {Promise<Map<string, { lines: number, fee: number | null }>>} 열쇠 `<계정>|<정산 번호>`
 */
export async function insideDiffs(db, refs) {
  if (refs.length === 0) return new Map()
  /** @type {{ k: string, lines: number, fee: bigint | null }[]} */
  const rows = await db.$queryRaw`
    WITH want AS (
      SELECT x."accountId" AS account_id, x."settleId" AS settle_id
      FROM jsonb_to_recordset(${JSON.stringify(refs)}::jsonb) AS x("accountId" text, "settleId" text)
    ),
    st AS (
      SELECT w.account_id, w.settle_id, a.brand_id, replace(a.source_code, 'settle-', 'mall-') AS mall,
        r.body, (r.metrics->>'gross')::bigint AS gross, (r.metrics->>'fee')::bigint AS fee,
        (r.metrics->>'period_to')::date AS period_to
      FROM want w
      JOIN current_version cv ON cv.account_id = w.account_id::uuid AND cv.external_id = w.settle_id
      JOIN raw_record r ON r.id = cv.raw_id
      JOIN source_account a ON a.id = cv.account_id
    )
    SELECT st.account_id || '|' || st.settle_id AS k,
      (SELECT count(*)::int FROM jsonb_to_recordset(st.body->'lines') AS l(order_id text, amount bigint)
        LEFT JOIN source_account ma ON ma.brand_id = st.brand_id AND ma.source_code = st.mall
        LEFT JOIN current_version oc ON oc.account_id = ma.id AND oc.external_id = l.order_id
        WHERE oc.external_id IS NULL OR oc.amount_won <> l.amount) AS lines,
      st.fee - round(st.gross * (
        SELECT c.value FROM cost_rate c WHERE c.kind = 'fee_rate' AND c.target = st.mall
          AND c.effective_from <= st.period_to ORDER BY c.effective_from DESC LIMIT 1) / 100)::bigint AS fee
    FROM st`
  return new Map(
    rows.map((r) => [
      r.k,
      { lines: r.lines, fee: r.fee === null ? null : Number(r.fee) },
    ]),
  )
}

/**
 * 고객사 하나의 대조를 다시 셈(한 트랜잭션 · 대조 잠금 — 겹치는 두 작업은 차례로 · E52)
 * @param {Db} db
 * @param {{ now?: number }} [o]
 * @returns {Promise<{ cases: number, opened: number, removed: number, reopened: number }>}
 */
export async function recomputeRecon(db, o = {}) {
  const today = kstDay(o.now ?? Date.now())
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${RECON_LOCK}))`
      const input = await loadInputs(tx, today)
      const cases = reconcile({ ...input, today })
      const inside = await insideDiffs(
        tx,
        cases.flatMap((c) => c.refs),
      )
      /** @type {{ case_key: string, status: string, expected_won: bigint | null, received_won: bigint | null, resolved_at: Date | null, resolve_reason: string | null, first_open_at: Date | null }[]} */
      const before = await tx.$queryRaw`
        SELECT case_key, status, expected_won, received_won, resolved_at, resolve_reason, first_open_at
        FROM recon_case FOR UPDATE`
      const old = new Map(before.map((b) => [b.case_key, b]))
      const out = { cases: cases.length, opened: 0, removed: 0, reopened: 0 }
      /** @type {{ case_key: string, kind: string, detail: Record<string, unknown> }[]} */
      const events = []
      const rows = cases.map((c) => {
        const prev = old.get(c.caseKey)
        const num = (/** @type {bigint | null} */ v) =>
          v === null ? null : Number(v)
        const same =
          !!prev &&
          prev.status === c.status &&
          num(prev.expected_won) === c.expectedWon &&
          num(prev.received_won) === c.receivedWon
        const keepResolution = !!prev?.resolved_at && same && isOpen(c.status)
        // 처리한 건이 바뀜: 아직 안 맞음이면 다시 열림(처리 뒤 바뀜) · 맞음이 되면 닫힘 기록만(아래)
        const reopen =
          !!prev?.resolved_at && !keepResolution && isOpen(c.status)
        if (reopen) {
          out.reopened++
          events.push({
            case_key: c.caseKey,
            kind: "reopened_by_change",
            detail: {
              from: prev.status,
              to: c.status,
              reason: prev.resolve_reason,
            },
          })
        }
        const wasOpen = !!prev && isOpen(prev.status)
        if (isOpen(c.status) && !wasOpen) {
          out.opened++
          events.push({
            case_key: c.caseKey,
            kind: "opened",
            detail: { status: c.status, diff_won: c.diffWon },
          })
        } else if (prev && prev.status !== c.status)
          events.push({
            case_key: c.caseKey,
            kind: /** @type {readonly string[]} */ (MATCHED_STATUSES).includes(
              c.status,
            )
              ? "closed"
              : "changed",
            detail: { from: prev.status, to: c.status },
          })
        const ins = c.refs.map((r) =>
          inside.get(`${r.accountId}|${r.settleId}`),
        )
        return {
          case_key: c.caseKey,
          status: c.status,
          match_kind: c.matchKind,
          source_code: c.source,
          brand_id: c.brandId,
          statement_refs: c.refs,
          txn_ids: c.txnIds,
          pay_date: c.payDate,
          received_on: c.receivedOn,
          expected_won: c.expectedWon,
          received_won: c.receivedWon,
          diff_won: c.diffWon,
          lines_diff: ins.length
            ? ins.reduce((a, x) => a + (x?.lines ?? 0), 0)
            : null,
          fee_diff_won:
            ins.length && ins.every((x) => x && x.fee !== null)
              ? ins.reduce((a, x) => a + /** @type {number} */ (x?.fee), 0)
              : null,
          // 안 맞음이 된 때: 처음 열렸거나 닫혔다 다시 열린 때 새로(알림은 이 값이 있고 notified_at이 비면)
          new_open: isOpen(c.status) && (!wasOpen || reopen),
          clear: !!prev?.resolved_at && !keepResolution,
        }
      })
      if (rows.length)
        await tx.$executeRaw`
          INSERT INTO recon_case (case_key, status, match_kind, source_code, brand_id, statement_refs, txn_ids,
            pay_date, received_on, expected_won, received_won, diff_won, lines_diff, fee_diff_won, computed_at,
            first_open_at, notified_at)
          SELECT x.case_key, x.status, x.match_kind, x.source_code, x.brand_id, x.statement_refs, x.txn_ids,
            x.pay_date, x.received_on, x.expected_won, x.received_won, x.diff_won, x.lines_diff, x.fee_diff_won,
            clock_timestamp(), CASE WHEN x.new_open THEN clock_timestamp() END, NULL
          FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS x(case_key text, status text, match_kind text,
            source_code text, brand_id text, statement_refs jsonb, txn_ids jsonb, pay_date date, received_on date,
            expected_won bigint, received_won bigint, diff_won bigint, lines_diff int, fee_diff_won bigint,
            new_open boolean)
          ON CONFLICT (case_key) DO UPDATE SET status = excluded.status, match_kind = excluded.match_kind,
            source_code = excluded.source_code, brand_id = excluded.brand_id,
            statement_refs = excluded.statement_refs, txn_ids = excluded.txn_ids, pay_date = excluded.pay_date,
            received_on = excluded.received_on, expected_won = excluded.expected_won,
            received_won = excluded.received_won, diff_won = excluded.diff_won, lines_diff = excluded.lines_diff,
            fee_diff_won = excluded.fee_diff_won,
            computed_at = CASE WHEN recon_case.status = excluded.status
              AND recon_case.expected_won IS NOT DISTINCT FROM excluded.expected_won
              AND recon_case.received_won IS NOT DISTINCT FROM excluded.received_won
              THEN recon_case.computed_at ELSE excluded.computed_at END,
            first_open_at = CASE WHEN excluded.first_open_at IS NOT NULL THEN excluded.first_open_at
              WHEN excluded.status IN ('missing', 'amount_diff', 'duplicate', 'ambiguous', 'no_statement')
              THEN recon_case.first_open_at END,
            notified_at = CASE WHEN excluded.first_open_at IS NOT NULL THEN NULL
              WHEN excluded.status IN ('missing', 'amount_diff', 'duplicate', 'ambiguous', 'no_statement')
              THEN recon_case.notified_at END`
      // 처리를 비울 건(꼴 · 금액이 바뀜 — 처리는 기록으로 옮김)
      const clear = rows.filter((r) => r.clear).map((r) => r.case_key)
      if (clear.length)
        await tx.$executeRaw`
          UPDATE recon_case SET resolved_at = NULL, resolved_by = NULL, resolve_reason = NULL, resolve_note = NULL
          WHERE case_key = ANY(${clear}::text[])`
      // 사라진 열쇠(묶음 · 사람 짝으로 합쳐짐 · 기간 밖): 지우고 처리 · 안 맞음이던 건은 기록에 남김
      const keys = new Set(cases.map((c) => c.caseKey))
      const gone = before.filter((b) => !keys.has(b.case_key))
      for (const g of gone)
        if (g.resolved_at || isOpen(g.status))
          events.push({
            case_key: g.case_key,
            kind: "removed",
            detail: { status: g.status, reason: g.resolve_reason },
          })
      if (gone.length) {
        out.removed = gone.length
        await tx.$executeRaw`
          DELETE FROM recon_case WHERE case_key = ANY(${gone.map((g) => g.case_key)}::text[])`
      }
      if (events.length)
        await tx.$executeRaw`
          INSERT INTO recon_event (case_key, at, kind, detail)
          SELECT x.case_key, clock_timestamp(), x.kind, x.detail
          FROM jsonb_to_recordset(${JSON.stringify(events)}::jsonb) AS x(case_key text, kind text, detail jsonb)`
      return out
    },
    { timeout: 30000, maxWait: 15000 },
  )
}
