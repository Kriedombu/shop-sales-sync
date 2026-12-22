// 성능 측정 DB에 데이터 넣기(뒤 순서 14 · 결정 D-049 · 명세 data-model.md 「성능 측정 DB」 · T-104 · E61)
// 차례: 원본 줄(plan.mjs가 곳의 원본 꼴 → 받기와 같은 정규화) → 지금 판(외부 ID마다 판 하나) → 앱의 7단계 다시 만들기(rebuildTotals)로 집계
// → 목표(목표 진도 경우가 집계 표를 읽게) → 통계 갱신(ANALYZE) → DB에서 다시 센 분포 판정 · 집계 견줌 SQL 0줄
// 받은 DB는 마이그레이션 · 고객사 시드(계정 21)가 끝난 빈 DB여야 한다(원본 · 집계를 비우고 넣음)
import { contentHash, rebuildTotals } from "../../lib/collect/queue.mjs"
import { totalsDiff } from "../../lib/collect/totals.mjs"
import {
  DAY_LIST,
  END_DAY,
  SALES_TOTAL,
  allRows,
  count,
  emptyStats,
  judge,
} from "./plan.mjs"

const BATCH = 2000

/**
 * 측정 DB의 모든 새 연결을 매개변수에 맞춘 계획(custom plan)으로 고정한다(R-309).
 * Prisma는 쿼리를 준비된 문장으로 돌리고, PostgreSQL은 같은 문장을 다섯 번 넘게 돌리면 일반 계획(generic plan)으로 바꿀 수 있다 —
 * 그러면 예열 뒤 잰 시간과 EXPLAIN(늘 새 문장 · 매개변수 계획)으로 적은 실행 계획이 서로 다른 계획이 된다.
 * DB 설정이라 이 뒤에 여는 연결에만 걸린다 — 부른 뒤 새 클라이언트를 연다. 측정 역할이 DB 주인이라 따로 권한이 필요 없다
 * @param {string} url 측정 DB 주소(측정 역할)
 * @param {string} dbName
 */
export async function pinCustomPlans(url, dbName) {
  if (!/^[a-z_][a-z0-9_]*$/.test(dbName))
    throw new Error(`DB 이름 꼴이 아님: ${dbName}`)
  const { PrismaClient } = await import("@prisma/client")
  const c = new PrismaClient({ datasourceUrl: url })
  try {
    await c.$executeRawUnsafe(
      `ALTER DATABASE ${dbName} SET plan_cache_mode = force_custom_plan`,
    )
  } finally {
    await c.$disconnect()
  }
}

/**
 * @param {import("@prisma/client").PrismaClient} db
 * @param {{ total?: number, say?: (s: string) => void }} [o]
 * @returns {Promise<{ stats: import("./plan.mjs").Stats, generated: import("./plan.mjs").Stats, problems: string[] }>}
 */
export async function seedPerf(db, o = {}) {
  const total = o.total ?? SALES_TOTAL
  const say = o.say ?? (() => {})
  /** @type {{ id: string, brand: string | null, code: string }[]} */
  const accounts = await db.$queryRaw`
    SELECT id::text AS id, brand_id AS brand, source_code AS code FROM source_account`
  const idOf = new Map(accounts.map((a) => [`${a.code}|${a.brand}`, a.id]))
  await db.$executeRawUnsafe(
    "TRUNCATE version_conflict, current_version, daily_group_total, daily_total, raw_record RESTART IDENTITY CASCADE",
  )
  const generated = emptyStats()
  /** @type {Record<string, unknown>[]} */
  let batch = []
  let written = 0
  const flush = async () => {
    if (!batch.length) return
    await db.$executeRaw`
      INSERT INTO raw_record (account_id, external_id, revision, revised_at, settled_on, occurred_at,
        business_day, amount_won, metrics, groups, content_hash, body)
      SELECT x.account_id, x.external_id, x.revision, x.revised_at, x.settled_on, x.occurred_at,
        x.business_day, x.amount_won, x.metrics, x.groups, decode(x.hash, 'hex'), x.body
      FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) AS x(account_id uuid, external_id text, revision int,
        revised_at timestamptz, settled_on date, occurred_at timestamptz, business_day date,
        amount_won bigint, metrics jsonb, groups jsonb, hash text, body jsonb)`
    written += batch.length
    batch = []
  }
  for (const c of allRows(total)) {
    const account = idOf.get(`${c.code}|${c.brand}`)
    if (!account) throw new Error(`계정 없음 ${c.code} ${c.brand}`)
    for (const r of c.rows) {
      count(generated, c.code, c.brand, r)
      batch.push({ ...r, account_id: account, hash: contentHash(r.body) })
      if (batch.length >= BATCH) await flush()
    }
    if (written > 0 && written % 50_000 < BATCH) say(`원본 ${written}줄`)
  }
  await flush()
  say(`원본 ${written}줄 넣음 — 지금 판 · 집계`)
  // 지금 판: 외부 ID마다 판 하나(측정 데이터에는 고친 판이 없음)
  await db.$executeRawUnsafe(`
    INSERT INTO current_version (account_id, external_id, raw_id, business_day, amount_won, decided_by)
    SELECT account_id, external_id, id, business_day, amount_won, 1 FROM raw_record`)
  // 집계: 앱의 7단계 다시 만들기 그대로(계정마다 · 모든 날 — 은행 · 정산서 계정은 함수가 건너뜀)
  for (const a of accounts)
    await db.$transaction(
      async (tx) => rebuildTotals(/** @type {any} */ (tx), a.id, DAY_LIST),
      { timeout: 600_000 },
    )
  // 목표 진도 경우가 집계 표를 읽게 — 마지막 달의 매출 · 광고비 목표(브랜드 둘)
  const month = `${END_DAY.slice(0, 7)}-01`
  for (const b of ["b1", "b2"])
    await db.$executeRaw`
      INSERT INTO sales_target (brand_id, month, metric, value, updated_by)
      VALUES (${b}, ${month}::date, 'sales', 2000000000, 'perf'), (${b}, ${month}::date, 'ad_cost', 150000000, 'perf')
      ON CONFLICT (brand_id, month, metric) DO UPDATE SET value = excluded.value`
  await db.$executeRawUnsafe("ANALYZE")
  const stats = await dbStats(db)
  const problems = judge(stats, total)
  const diff = await totalsDiff(db)
  if (diff.length) problems.push(`집계 견줌 SQL ${diff.length}줄(0이어야 함)`)
  return { stats, generated, problems }
}

/**
 * DB에서 다시 센 분포(생성기의 셈과 같은 꼴 — plan.mjs Stats)
 * @param {import("@prisma/client").PrismaClient} db
 * @returns {Promise<import("./plan.mjs").Stats>}
 */
export async function dbStats(db) {
  const s = emptyStats()
  /** @type {{ code: string, brand: string, day: string, n: number, cancelled: number }[]} */
  const rows = await db.$queryRaw`
    SELECT a.source_code AS code, a.brand_id AS brand, r.business_day::text AS day, count(*)::int AS n,
      (count(*) FILTER (WHERE r.groups->0->>'status' = 'cancelled'))::int AS cancelled
    FROM raw_record r JOIN source_account a ON a.id = r.account_id
    GROUP BY 1, 2, 3`
  for (const r of rows) {
    if (r.code.startsWith("ad-")) {
      s.adRows[r.code] = (s.adRows[r.code] ?? 0) + r.n
      continue
    }
    s.bySource[r.code] = (s.bySource[r.code] ?? 0) + r.n
    s.byBrand[`${r.code}|${r.brand}`] =
      (s.byBrand[`${r.code}|${r.brand}`] ?? 0) + r.n
    s.byDay[r.day] = (s.byDay[r.day] ?? 0) + r.n
    if (r.code === "mall-p") {
      s.pOrders += r.n
      s.pCancelled += r.cancelled
    }
  }
  /** @type {{ key: string, n: number }[]} */
  const products = await db.$queryRaw`
    SELECT g->>'key' AS key, count(*)::int AS n
    FROM raw_record r CROSS JOIN LATERAL jsonb_array_elements(r.groups) g
    WHERE g->>'kind' = 'product' GROUP BY 1`
  for (const p of products) s.productLines[p.key] = p.n
  return s
}
