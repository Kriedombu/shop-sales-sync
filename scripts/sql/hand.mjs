#!/usr/bin/env node
// 사람이 돌리는 SQL 검산(pnpm sql:hand · 원문 순서 9 · 13 · 14 「사람이 SQL 조회 결과로 확인」) — 공개 DB(고객사 A · B)를 읽기만 해
// 화면과 견줄 숫자를 찍는다. 화면 코드를 부르지 않고 명세(docs/spec/data-model.md · screens.md)의 정의를 SQL로 따로 적었다 — 같으면 화면이 맞음.
// 화면 읽기(lib/sales/read totals · lib/data/recon listRecon · lib/data/metrics readMetrics)와 같은 숫자를 내는지는 test/db/sql-hand.test.mjs가 견준다.
// 연결 정보는 레포 밖 비밀 파일을 scripts/sql/hand.sh가 node --env-file로만 넘긴다(DIRECT_URL_<X> — 세션 풀러). 이 스크립트는 연결 문자열 ·
// 호스트를 찍지 않는다. 트랜잭션은 READ ONLY — 쓰기 문장이 섞이면 DB가 거절한다
// 찍는 것(고객사마다):
//   ① 중복 · 누락 · 지금 판 · 집계 — 한 건에 지금 판 둘(0이어야) · 원본은 있는데 지금 판이 없는 건(0이어야) · 계정 · 날마다 집계 = 지금 판 합이 아닌 날(0이어야)
//   ② 통합 매출 「어제」(한국 날짜) — 매출 · 광고비 · ROAS · 간이 손익 → 화면 「/」 첫 칸과 견줌
//   ③ 입금 대조 기본 기간(최근 30일 · 지급 예정일 또는 입금일) — 정산서 지급액 합 · 맞은 입금 합 · 불일치 건수 · 차액 합 · 꼴별 건수 → 「/recon」 요약 띠
//   ④ 운영 지표 최근 7일 — 실패율 · 처리 건수 · 걸린 시간 중앙값 · p95 → 「/collect/metrics」 칸
import { pathToFileURL } from "node:url"
import pg from "pg"

const TENANTS = ["a", "b"]
const won = (/** @type {number} */ n) => `${n.toLocaleString("ko-KR")}원`

/** 한국 날짜(YYYY-MM-DD) · n일 더함 */
export const kstDay = (/** @type {number} */ ms) =>
  new Date(ms + 9 * 3600000).toISOString().slice(0, 10)
const addDays = (/** @type {string} */ d, /** @type {number} */ n) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000)
    .toISOString()
    .slice(0, 10)

/** 비율 소수 둘째(반올림 · 0.5는 위로) — 화면 ratio2와 같은 정의 · 분모 0이면 null */
export function ratio2(/** @type {bigint} */ n, /** @type {bigint} */ d) {
  if (d <= 0n) return null
  const neg = n < 0n
  const a = neg ? -n : n
  const x = (a * 200n + d) / (2n * d)
  return `${neg ? "-" : ""}${x / 100n}.${String(x % 100n).padStart(2, "0")}`
}

/**
 * @typedef {{
 *   day: string, sales: number, ad: number, roas: string | null, profit: number,
 *   recon: { from: string, to: string, expected: number, expectedCount: number, matched: number, matchedCount: number,
 *            open: number, waiting: number, diff: number, kinds: { s: string, n: number }[] },
 *   metrics: { from: string, to: string, jobs: number, failed: number, rate: number | null, fetched: number,
 *              p50: number | null, p95: number | null },
 *   dup: number, miss: number, agg: number
 * }} Hand
 */

/**
 * 숫자를 센다(읽기만) — 화면 기본값: 매출 「어제」 · 입금 대조 최근 30일 · 운영 지표 최근 7일
 * @param {pg.Client} c @param {string} today 한국 날짜
 * @returns {Promise<Hand>}
 */
export async function measure(c, today) {
  const day = addDays(today, -1)
  /** @param {string} sql @param {unknown[]} [args] */
  const one = async (sql, args = []) => (await c.query(sql, args)).rows[0]

  const { n: dup } = await one(
    `SELECT count(*)::int AS n FROM (SELECT account_id, external_id FROM current_version GROUP BY 1, 2 HAVING count(*) > 1) x`,
  )
  const { n: miss } = await one(
    `SELECT count(*)::int AS n FROM (SELECT DISTINCT account_id, external_id FROM raw_record) r
      WHERE NOT EXISTS (SELECT 1 FROM current_version cv WHERE cv.account_id = r.account_id AND cv.external_id = r.external_id)`,
  )
  const { n: agg } = await one(
    `WITH cv AS (SELECT account_id, business_day, sum(amount_won)::bigint AS s FROM current_version GROUP BY 1, 2)
     SELECT count(*)::int AS n FROM daily_total t
       JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code AND s.kind IN ('sales', 'ad')
       LEFT JOIN cv ON cv.account_id = t.account_id AND cv.business_day = t.business_day
      WHERE t.amount_won <> coalesce(cv.s, 0)`,
  )

  const t = await one(
    `SELECT
       coalesce(sum(d.amount_won) FILTER (WHERE s.kind = 'sales'), 0)::text AS sales,
       coalesce(sum(d.amount_won) FILTER (WHERE s.kind = 'ad'), 0)::text AS ad
     FROM daily_total d JOIN source_account a ON a.id = d.account_id JOIN source s ON s.code = a.source_code
     WHERE d.business_day = $1::date`,
    [day],
  )
  const sales = BigInt(t.sales)
  const ad = BigInt(t.ad)

  const from = addDays(today, -29)
  const r = await one(
    `SELECT
       coalesce(sum(expected_won) FILTER (WHERE jsonb_array_length(statement_refs) > 0), 0)::float8 AS expected,
       count(*) FILTER (WHERE jsonb_array_length(statement_refs) > 0)::int AS "expectedCount",
       coalesce(sum(received_won) FILTER (WHERE status IN ('matched', 'late')), 0)::float8 AS matched,
       count(*) FILTER (WHERE status IN ('matched', 'late'))::int AS "matchedCount",
       count(*) FILTER (WHERE status IN ('missing', 'amount_diff', 'duplicate', 'ambiguous', 'no_statement') AND resolved_at IS NULL)::int AS open,
       count(*) FILTER (WHERE status = 'waiting')::int AS waiting,
       coalesce(sum(diff_won) FILTER (WHERE jsonb_array_length(statement_refs) > 0 AND status <> 'waiting'), 0)::float8 AS diff
     FROM recon_case WHERE coalesce(pay_date, received_on) BETWEEN $1::date AND $2::date`,
    [from, today],
  )
  const kinds = (
    await c.query(
      `SELECT status::text AS s, count(*)::int AS n FROM recon_case
        WHERE coalesce(pay_date, received_on) BETWEEN $1::date AND $2::date GROUP BY 1 ORDER BY 1`,
      [from, today],
    )
  ).rows

  const mFrom = addDays(today, -6)
  const m = await one(
    `WITH j AS (
       SELECT j.status::text AS status, j.fetched, extract(epoch FROM j.finished_at - j.started_at) AS sec
       FROM collect_job j JOIN source_account a ON a.id = j.account_id
       JOIN source s ON s.code = a.source_code AND s.transport = 'api'
       LEFT JOIN trigger_log t ON t.id = j.trigger_id
       WHERE j.kind <> 'file'
         AND (coalesce(t.received_at, j.created_at) AT TIME ZONE 'Asia/Seoul')::date BETWEEN $1::date AND $2::date)
     SELECT count(*) FILTER (WHERE status IN ('done', 'failed_final'))::int AS jobs,
       count(*) FILTER (WHERE status = 'failed_final')::int AS failed,
       coalesce(sum(fetched) FILTER (WHERE status IN ('done', 'failed_final')), 0)::int AS fetched,
       round((percentile_cont(0.5) WITHIN GROUP (ORDER BY sec) FILTER (WHERE status IN ('done', 'failed_final')))::numeric, 1)::float8 AS p50,
       round((percentile_cont(0.95) WITHIN GROUP (ORDER BY sec) FILTER (WHERE status IN ('done', 'failed_final')))::numeric, 1)::float8 AS p95
     FROM j`,
    [mFrom, today],
  )

  return {
    day,
    sales: Number(sales),
    ad: Number(ad),
    roas: ratio2(sales, ad),
    profit: Number(sales - ad),
    recon: { from, to: today, ...r, kinds },
    metrics: {
      from: mFrom,
      to: today,
      ...m,
      rate: m.jobs === 0 ? null : Math.round((m.failed / m.jobs) * 1000) / 10,
    },
    dup,
    miss,
    agg,
  }
}

/** 고객사 하나의 숫자를 찍는다 · 0이어야 하는 칸의 합을 돌려줌 */
export function report(/** @type {Hand} */ h, log = console.log) {
  const { recon: r, metrics: m } = h
  log("  ① 중복 · 누락 · 지금 판 · 집계(모두 0이어야)")
  log(`    한 건에 지금 판 둘 이상: ${h.dup}`)
  log(`    원본은 있는데 지금 판 없음: ${h.miss}`)
  log(`    집계 ≠ 지금 판 합인 계정 · 날: ${h.agg}`)
  log(
    `  ② 통합 매출 어제(${h.day}) → 화면 「/」 첫 칸(기간 「어제」 · 전체 브랜드 · 부가세 「포함」)`,
  )
  log(
    `    매출 ${won(h.sales)} · 광고비 ${won(h.ad)} · ROAS ${h.roas ?? "—"} · 간이 손익 ${won(h.profit)}`,
  )
  log(
    `  ③ 입금 대조 ${r.from} – ${r.to}(기본 「최근 30일」) → 화면 「/recon」 요약 띠`,
  )
  log(
    `    정산서 지급액 합 ${won(r.expected)}(${r.expectedCount}건) · 맞은 입금 합 ${won(r.matched)}(${r.matchedCount}건) · 불일치 ${r.open}건 · 기다림 ${r.waiting}건 · 차액 합 ${won(r.diff)}`,
  )
  log(
    `    꼴별: ${r.kinds.length ? r.kinds.map((k) => `${k.s} ${k.n}`).join(" · ") : "없음"}`,
  )
  log(
    `  ④ 운영 지표 ${m.from} – ${m.to}(기본 「최근 7일」) → 화면 「/collect/metrics」 칸`,
  )
  log(
    `    실패율 ${m.rate === null ? "—" : `${m.rate}%`}(실패 ${m.failed} / 끝난 작업 ${m.jobs}) · 처리 건수 ${m.fetched.toLocaleString("ko-KR")} · 중앙값 ${m.p50 ?? "—"}초 · p95 ${m.p95 ?? "—"}초`,
  )
  return h.dup + h.miss + h.agg
}

async function main() {
  const today = kstDay(Date.now())
  console.log(
    `기준 한국 날짜 ${today} — 화면은 같은 날 · 같은 계정(관리자)으로 견줍니다`,
  )
  let bad = 0
  let missing = 0
  for (const x of TENANTS) {
    const key = `DIRECT_URL_${x.toUpperCase()}`
    const url = process.env[key]
    console.log(`\n고객사 ${x.toUpperCase()}`)
    if (!url) {
      console.log(`  ${key} 없음 — 비밀 파일에 그 줄이 있는지 사람이 확인`)
      missing++
      continue
    }
    const c = new pg.Client({
      connectionString: url,
      application_name: "sss-sql-hand",
    })
    try {
      await c.connect()
      await c.query("BEGIN READ ONLY")
      bad += report(await measure(c, today))
      await c.query("ROLLBACK")
    } catch (e) {
      // 연결 문자열 · 호스트가 든 오류 문장은 찍지 않고 꼴만
      console.log(`  읽지 못함 — ${/** @type {any} */ (e)?.code ?? "오류"}`)
      missing++
    } finally {
      await c.end().catch(() => {})
    }
  }
  console.log(
    `\n판정: ${missing ? "확인 못 함" : bad ? "결함" : "통과"} — ① 0이 아닌 칸 ${bad} · 읽지 못한 고객사 ${missing}. ②③④는 이어서 화면과 견줌(scripts/sql/screen.mjs)`,
  )
  process.exitCode = missing ? 2 : bad ? 1 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main()
