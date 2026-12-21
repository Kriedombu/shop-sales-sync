// 입금 대조의 운영 데이터 검사(뒤 순서 13-G · 결정 D-047 · 계획 판정 G4 · G8) — `pnpm check:deploy cron`이 배포 뒤 첫 예약 다음에
// 고객사 DB마다 돌린다. 예약이 은행 · 정산서를 받은 뒤 대조 결과가 있고, 그 결과가 지금 판(정산서 · 입금)에서 다시 센 값과 맞는지 본다.
// 위반 주입 시험 test/db/deploy-recon.test.mjs
//   recon-cron        배포 뒤 예약이 은행 · 정산서 계정의 작업을 넣었고 모두 끝남
//   recon-cases       대조 건이 있음 — 꼴별 건수(맞음 · 기다림 · 안 맞음 처리 전 · 처리함)를 찍음
//   recon-statement   최근 90일 정산서마다 건 하나(빠진 정산서 = 다시 셈이 실패했거나 놓침 · 두 건에 든 정산서 = 두 번 셈)
//   recon-txn         입금 하나는 건 하나에만
//   recon-sum         건마다 기대 금액 = 든 정산서 지급액 합 · 받은 금액 = 든 입금 합 · 차액 = 받은 − 기대(지금 판에서 다시 셈)
//                     → 합계 대사: 정산서 지급액 합 = 받은 입금 합 − 차액 합(기다림 뺌 · 정산서가 있는 건)
// 찍는 것은 수 · 판정 · 합계뿐(외부 ID는 찍지 않음)

/**
 * @typedef {import("./incidents.mjs").IncidentCheck} ReconCheck
 */

const count =
  (/** @type {string} */ what) => /** @type {ReconCheck["judge"]} */ (rows) => {
    const n = Number(rows[0]?.n ?? 0)
    return { ok: n === 0, n, detail: `${what} ${n}` }
  }
const won = (/** @type {unknown} */ v) =>
  `${Number(v ?? 0).toLocaleString("ko-KR")}원`

/** 건 하나의 정산서 지급액 합 · 입금 합(지금 판) — recon/recompute.mjs loadInputs와 같은 재료 */
const CASE_AMOUNTS = `
  SELECT c.status, c.resolved_at, jsonb_array_length(c.statement_refs) AS statements,
    coalesce(c.expected_won, 0) AS e, coalesce(c.received_won, 0) AS r, c.diff_won AS d,
    (SELECT coalesce(sum(cv.amount_won), 0) FROM jsonb_array_elements(c.statement_refs) x
       JOIN current_version cv ON cv.account_id = (x->>'accountId')::uuid AND cv.external_id = x->>'settleId') AS pe,
    (SELECT coalesce(sum(cv.amount_won), 0) FROM jsonb_array_elements_text(c.txn_ids) t
       JOIN current_version cv ON cv.external_id = t
       JOIN source_account a ON a.id = cv.account_id
       JOIN source s ON s.code = a.source_code AND s.kind = 'bank') AS pr
  FROM recon_case c`

/** @type {ReconCheck[]} */
export const RECON_CHECKS = [
  {
    id: "recon-cron",
    incident: "대조",
    label: "배포 뒤 예약이 은행 · 정산서를 받음(작업 모두 끝남)",
    since: true,
    sql: `SELECT count(*) FILTER (WHERE j.status <> 'done')::int AS n, count(*)::int AS total,
                 count(DISTINCT s.kind)::int AS kinds
            FROM collect_job j JOIN trigger_log l ON l.id = j.trigger_id
            JOIN source_account a ON a.id = j.account_id
            JOIN source s ON s.code = a.source_code AND s.kind IN ('bank', 'settlement')
           WHERE l.kind = 'cron' AND l.received_at > $1`,
    judge: (rows) => {
      const n = Number(rows[0]?.n ?? 0)
      const total = Number(rows[0]?.total ?? 0)
      const kinds = Number(rows[0]?.kinds ?? 0)
      return {
        ok: n === 0 && kinds === 2,
        n: kinds < 2 ? Math.max(n, 1) : n,
        detail:
          kinds < 2
            ? `은행 · 정산서 작업 ${total}개(${kinds}종) — 예약 뒤 다시`
            : `끝나지 않음 ${n}/${total}`,
      }
    },
  },
  {
    id: "recon-cases",
    incident: "대조",
    label: "대조 결과가 있음",
    since: false,
    sql: `SELECT count(*)::int AS total,
                 count(*) FILTER (WHERE status IN ('matched', 'late'))::int AS matched,
                 count(*) FILTER (WHERE status = 'waiting')::int AS waiting,
                 count(*) FILTER (WHERE status IN ('missing', 'amount_diff', 'duplicate', 'ambiguous', 'no_statement')
                                    AND resolved_at IS NULL)::int AS open,
                 count(*) FILTER (WHERE resolved_at IS NOT NULL)::int AS resolved
            FROM recon_case`,
    judge: (rows) => {
      const r = rows[0] ?? {}
      const total = Number(r.total ?? 0)
      return {
        ok: total > 0,
        n: total > 0 ? 0 : 1,
        detail:
          total > 0
            ? `건 ${total} — 맞음 ${r.matched} · 기다림 ${r.waiting} · 안 맞음(처리 전) ${r.open} · 처리함 ${r.resolved}`
            : "대조 건 없음",
      }
    },
  },
  {
    id: "recon-statement",
    incident: "대조",
    label: "최근 90일 정산서마다 대조 건 하나",
    since: false,
    // 다시 셈의 기간(90영업일)은 90일보다 길어 이 집합은 늘 그 안에 든다
    sql: `WITH st AS (
            SELECT a.id::text AS acc, cv.external_id AS sid
              FROM current_version cv
              JOIN source_account a ON a.id = cv.account_id
              JOIN source s ON s.code = a.source_code AND s.kind = 'settlement'
              JOIN brand b ON b.id = a.brand_id
             WHERE cv.business_day >= current_date - 90),
          refs AS (
            SELECT x->>'accountId' AS acc, x->>'settleId' AS sid
              FROM recon_case c, jsonb_array_elements(c.statement_refs) x),
          per AS (
            SELECT st.acc, st.sid, count(refs.acc) AS k
              FROM st LEFT JOIN refs ON refs.acc = st.acc AND refs.sid = st.sid
             GROUP BY st.acc, st.sid)
          SELECT coalesce(sum(CASE WHEN k = 0 THEN 1 ELSE k - 1 END), 0)::int AS n,
                 count(*) FILTER (WHERE k = 0)::int AS missing, count(*)::int AS total
            FROM per`,
    judge: (rows) => {
      const n = Number(rows[0]?.n ?? 0)
      return {
        ok: n === 0,
        n,
        detail: `정산서 ${rows[0]?.total ?? 0}개 중 어긋남 ${n}(건 없음 ${rows[0]?.missing ?? 0})`,
      }
    },
  },
  {
    id: "recon-txn",
    incident: "대조",
    label: "입금 하나는 대조 건 하나에만",
    since: false,
    sql: `SELECT coalesce(sum(k - 1), 0)::int AS n FROM (
            SELECT count(*) AS k FROM recon_case c, jsonb_array_elements_text(c.txn_ids) t
             GROUP BY t HAVING count(*) > 1) x`,
    judge: count("두 건 이상에 든 입금"),
  },
  {
    id: "recon-sum",
    incident: "대조",
    label: "건 금액 = 지금 판에서 다시 셈 · 합계 대사",
    since: false,
    sql: `WITH c AS (${CASE_AMOUNTS})
          SELECT count(*) FILTER (WHERE e <> pe OR r <> pr OR d <> r - e)::int AS n,
                 coalesce(sum(pe) FILTER (WHERE statements > 0 AND status <> 'waiting'), 0)::float8 AS paid,
                 coalesce(sum(pr) FILTER (WHERE statements > 0 AND status <> 'waiting'), 0)::float8 AS received,
                 coalesce(sum(d) FILTER (WHERE statements > 0 AND status <> 'waiting'), 0)::float8 AS diff,
                 coalesce(sum(pr) FILTER (WHERE statements > 0 AND status IN ('matched', 'late')), 0)::float8 AS matched
            FROM c`,
    judge: (rows) => {
      const r = rows[0] ?? {}
      const n = Number(r.n ?? 0)
      const balanced =
        Number(r.paid ?? 0) === Number(r.received ?? 0) - Number(r.diff ?? 0)
      return {
        ok: n === 0 && balanced,
        n: n + (balanced ? 0 : 1),
        detail: `어긋난 건 ${n} · 지급액 합 ${won(r.paid)} ${balanced ? "=" : "≠"} 받은 입금 합 ${won(r.received)}(맞은 입금 ${won(r.matched)}) − 차액 합 ${won(r.diff)}`,
      }
    },
  },
]

/**
 * 고객사 DB 하나에 대조 검사를 모두 돌린다
 * @param {{ query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, any>[] }> }} c pg 연결
 * @param {Date | string} since 배포 바로 앞 지문 시각
 */
export async function runReconChecks(c, since) {
  /** @type {(ReconCheck & { ok: boolean, n: number, detail: string })[]} */
  const out = []
  for (const k of RECON_CHECKS) {
    const { rows } = await c.query(k.sql, k.since ? [since] : [])
    out.push({ ...k, ...k.judge(rows) })
  }
  return out
}
