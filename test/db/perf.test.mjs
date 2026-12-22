// 성능 측정 DB(scripts/perf/seed.mjs) · 꼴 셋의 결과 맞음(scripts/perf/rewrite.mjs) — 실제 PostgreSQL · 줄인 데이터(판매 3,000건)
// T-104(DB 쪽): 넣은 뒤 DB에서 다시 센 분포 = 생성기의 셈 · 집계 = 지금 판(견줌 SQL 0줄)
// T-105: 경우 × 기간마다 원본 바로 합(ⓐ 인덱스 없음 · ⓑ 있음)의 결과 = 앱 읽기 함수가 받은 결과(ⓒ) — 다르면 측정 무효(E62)
// 30만 건 · 분포 판정은 단위 시험(test/unit/perf-plan.test.mjs)과 사람 실행기 pnpm perf가 봄
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import pg from "pg"
import { PrismaClient } from "@prisma/client"
import { LOCAL_ADMIN_URL, prepareLocal } from "../../scripts/db/local.mjs"
import { totalsDiff } from "../../lib/collect/totals.mjs"
import { PERIODS, perfCases } from "../../scripts/perf/cases.mjs"
import { RAW_INDEX, canon } from "../../scripts/perf/measure.mjs"
import { END_DAY, PRODUCT_LIST } from "../../scripts/perf/plan.mjs"
import { rawFormOf } from "../../scripts/perf/rewrite.mjs"
import { dbStats, seedPerf } from "../../scripts/perf/seed.mjs"
import { capturing } from "../sql-catalog.mjs"

const ADMIN = process.env.DATABASE_URL_TEST || LOCAL_ADMIN_URL
const TARGET = {
  tenant: "perftest",
  db: "sss_test_perf",
  role: "sss_test_perf_app",
}
const TOTAL = 3000
/** @type {PrismaClient} */
let db
/** @type {Awaited<ReturnType<typeof seedPerf>>} */
let seeded

beforeAll(async () => {
  const env = await prepareLocal({
    adminUrl: ADMIN,
    targets: [TARGET],
    fresh: true,
  })
  db = new PrismaClient({ datasourceUrl: env.DATABASE_URL_PERFTEST })
  seeded = await seedPerf(db, { total: TOTAL })
}, 300_000)

afterAll(async () => {
  await db?.$disconnect()
  const c = new pg.Client({ connectionString: ADMIN })
  await c.connect()
  await c.query(`DROP DATABASE IF EXISTS ${TARGET.db} WITH (FORCE)`)
  await c.end()
})

describe("측정 DB 만들기(T-104 DB 쪽)", () => {
  it("DB에서 다시 센 분포 = 생성기의 셈 · 집계 견줌 SQL 0줄 · 목표 줄", async () => {
    expect(seeded.stats).toEqual(seeded.generated)
    expect(await dbStats(db)).toEqual(seeded.generated)
    expect(
      Object.values(seeded.stats.bySource).reduce((a, x) => a + x, 0),
    ).toBe(TOTAL)
    expect(await totalsDiff(db)).toEqual([])
    /** @type {{ n: number }[]} */
    const t = await db.$queryRaw`SELECT count(*)::int AS n FROM sales_target`
    expect(t[0]?.n).toBe(4)
  })
})

describe("꼴 셋의 결과 = 앱 읽기 함수(T-105)", () => {
  it("경우 열 × 기간 셋 — 원본 바로 합(인덱스 없음 · 있음)의 결과가 ⓒ와 같음 · 경우마다 집계 표를 읽음", async () => {
    const keys = { product: PRODUCT_LIST[0]?.sku ?? "", campaign: "G1-01" }
    /** @type {string[]} */
    const wrong = []
    let compared = 0
    for (const withIndex of [false, true]) {
      await db.$executeRawUnsafe(
        withIndex
          ? RAW_INDEX.create.replace(
              "CREATE INDEX",
              "CREATE INDEX IF NOT EXISTS",
            )
          : `DROP INDEX IF EXISTS ${RAW_INDEX.name}`,
      )
      for (const days of PERIODS)
        for (const c of perfCases(END_DAY, days, keys)) {
          const cap = capturing(db)
          await c.run(cap.db)
          const raw = rawFormOf(cap.taken.map((t) => t.text))
          for (const [i, t] of cap.taken.entries()) {
            const want = canon(await db.$queryRawUnsafe(t.text, ...t.values))
            const got = canon(
              await db.$queryRawUnsafe(
                /** @type {string} */ (raw[i]),
                ...t.values,
              ),
            )
            compared += 1
            if (got !== want)
              wrong.push(`${c.id} ${days}일 인덱스 ${withIndex} 쿼리 ${i + 1}`)
          }
        }
    }
    expect(wrong).toEqual([])
    expect(compared).toBeGreaterThan(PERIODS.length * 10 * 2)
    // 인덱스는 되살린 채로(앱 마이그레이션과 같은 상태)
    /** @type {{ n: number }[]} */
    const idx = await db.$queryRaw`
      SELECT count(*)::int AS n FROM pg_indexes WHERE indexname = ${RAW_INDEX.name}`
    expect(idx[0]?.n).toBe(1)
  }, 300_000)
})
