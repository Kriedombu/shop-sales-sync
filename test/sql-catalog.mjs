// 지표 SQL 목록(먼저 순서 10 · 결정 D-040) — README 「지표 SQL과 실행 계획」의 원천.
// 경우마다 앱의 읽기 함수를 그대로 부르고, 그 함수가 DB로 보내는 SQL 글 · 값을 붙잡는다(손으로 옮겨 적지 않음).
// 쓰는 곳: scripts/sql/plans.run.mjs(실제 데이터에서 EXPLAIN ANALYZE · README 다시 씀) · test/db/sql-doc.test.mjs(README의 SQL = 앱이 보내는 SQL)
import { Prisma } from "@prisma/client"
import { presetRange, readMetrics } from "../lib/data/metrics"
import { listRuns, RUN_FILTER_ALL, todayHours } from "../lib/data/runs"
import * as R from "../lib/sales/read"
import { parseSalesQuery } from "../lib/sales/query"
import { squash } from "../scripts/sql/squash.mjs"

/** @typedef {{ text: string, values: unknown[] }} Taken */

/**
 * 붙잡는 DB 손잡이 — $queryRaw(꼬리표 · Prisma.Sql) · $queryRawUnsafe(글 + 값)의 글 · 값을 적고 진짜 DB로 넘긴다
 * @param {import("@prisma/client").PrismaClient} db
 */
export function capturing(db) {
  /** @type {Taken[]} */
  const taken = []
  const handle = {
    /** @param {TemplateStringsArray | Prisma.Sql} a @param {unknown[]} v */
    $queryRaw(a, ...v) {
      // 꼬리표로 부르면 첫 인자가 글 조각 배열 · 아니면 Prisma.sql이 만든 것(Prisma.Sql은 타입에만 있고 실행 값이 없어 instanceof로 가를 수 없음)
      const s = Array.isArray(a)
        ? Prisma.sql(
            /** @type {TemplateStringsArray} */ (a),
            .../** @type {any[]} */ (v),
          )
        : /** @type {Prisma.Sql} */ (a)
      taken.push({ text: s.text, values: s.values })
      return db.$queryRaw(s)
    },
    /** @param {string} text @param {unknown[]} values */
    $queryRawUnsafe(text, ...values) {
      taken.push({ text, values })
      return db.$queryRawUnsafe(text, ...values)
    },
  }
  return {
    db: /** @type {import("@prisma/client").PrismaClient} */ (
      /** @type {unknown} */ (handle)
    ),
    taken,
  }
}

/**
 * 경우 목록. keys는 거르기 값(상품 · 캠페인 키) — SQL 글은 값과 무관하고, 실행 계획은 실제 있는 키로 뜬다
 * @param {string} today 한국 날짜
 * @param {{ product: string, campaign: string }} keys
 * @returns {{ id: string, title: string, screen: string, run: (db: import("@prisma/client").PrismaClient) => Promise<unknown> }[]}
 */
export function sqlCases(today, keys) {
  /** @param {Record<string, string>} params */
  const q = (params) => {
    const r = parseSalesQuery(params, today)
    if (!r.ok) throw new Error(`조건을 만들지 못함 ${JSON.stringify(params)}`)
    return r.value
  }
  const base = q({ compare: "prev" })
  const period = { from: base.from, to: base.to }
  return [
    // ── SC-2 통합 매출 — loadSales(lib/sales/view.ts)가 부르는 차례
    {
      id: "has-data",
      title: "데이터 유무(빈 화면 판정)",
      screen: "SC-2",
      run: (db) => R.hasAnyData(db),
    },
    {
      id: "filters",
      title: "거르기 목록(브랜드 · 기간 안 상품 · 캠페인)",
      screen: "SC-2",
      run: async (db) => [await R.brands(db), await R.filterOptions(db, base)],
    },
    {
      id: "summary",
      title: "지표 칸 · 비교 기간(바로 앞 같은 길이) · 비용 · 손익",
      screen: "SC-2",
      run: (db) => R.summary(db, base),
    },
    {
      id: "targets",
      title: "목표 진도(달 1일 – 기간 끝)",
      screen: "SC-2",
      run: (db) => R.targetProgress(db, base),
    },
    {
      id: "trend",
      title: "추이 그래프(일별 · 비교 기간 겹쳐 그리기)",
      screen: "SC-2",
      run: (db) => R.trend(db, base, today),
    },
    {
      id: "channels",
      title: "채널별 표(곳마다 매출 · 주문 · 반영 기준 날짜)",
      screen: "SC-2",
      run: (db) => R.channels(db, base, today),
    },
    {
      id: "ads",
      title: "매체별 표(광고비 · 노출 · 클릭 · 매체 보고 전환 매출)",
      screen: "SC-2",
      run: (db) => R.ads(db, base, today),
    },
    {
      id: "products",
      title: "상품별 표",
      screen: "SC-2",
      run: (db) => R.products(db, base),
    },
    {
      id: "collect-state",
      title: "수집 상태 칸(마지막 성공 · 도는 중 · 재시도 · 끝내 실패)",
      screen: "SC-2",
      run: (db) => R.collectState(db),
    },
    // ── 거르기 갈래 — 매출 · 광고 줄의 SQL 글이 갈래마다 달라진다(lib/sales/read.ts salesRows · adRows)
    {
      id: "totals-brand",
      title: "기간 합 — 브랜드 하나",
      screen: "SC-2",
      run: (db) => R.totals(db, q({ brand: "b1" }), period),
    },
    {
      id: "totals-product",
      title: "기간 합 — 상품 거르기(묶음 집계 표)",
      screen: "SC-2",
      run: (db) => R.totals(db, q({ product: keys.product }), period),
    },
    {
      id: "totals-campaign",
      title: "기간 합 — 캠페인 거르기(묶음 집계 표)",
      screen: "SC-2",
      run: (db) => R.totals(db, q({ campaign: keys.campaign }), period),
    },
    {
      id: "totals-status",
      title: "기간 합 — 주문 상태 「정상」",
      screen: "SC-2",
      run: (db) => R.totals(db, q({ status: "normal" }), period),
    },
    // ── SC-3 수집 로그의 지표
    {
      id: "runs",
      title:
        "실행 목록(실행마다 가져온 건수 · 새로 들어감 · 중복 · 옛 판 · 재시도 · 상태) — 전체 수 + 한 쪽",
      screen: "SC-3",
      run: (db) => listRuns({ db }, RUN_FILTER_ALL),
    },
    {
      id: "today-hours",
      title: "오늘 실행 막대(두 시간 칸마다 작업 수 · 가장 나쁜 결과)",
      screen: "SC-3",
      run: (db) => todayHours({ db }),
    },
    // ── SC-12 운영 지표(뒤 순서 14 · D-049) — 실패 링크가 여는 실행 목록은 위 「runs」와 같은 SQL 글(값만 다름)
    {
      id: "metrics",
      title:
        "운영 지표(끝난 작업의 실패율 · 걸린 시간 중앙값 · 95번째 · 처리 건수 — 합계 · 날별 · 곳별 + 곳의 마지막 상태) — 「최근 30일」로 잼(화면 기본은 「최근 7일」 · 같은 SQL에 기간만 다름)",
      screen: "SC-12",
      run: (db) =>
        readMetrics(
          { db },
          { range: "30d", ...presetRange("30d", today), rejected: false },
        ),
    },
  ]
}

/**
 * 경우마다 붙잡은 SQL — 같은 글은 한 번만(몇 번 불렸는지 셈)
 * @param {import("@prisma/client").PrismaClient} db
 * @param {ReturnType<typeof sqlCases>} cases
 */
export async function collectSql(db, cases) {
  const out = []
  for (const c of cases) {
    const cap = capturing(db)
    await c.run(cap.db)
    /** @type {{ text: string, values: unknown[], calls: number }[]} */
    const queries = []
    for (const t of cap.taken) {
      const same = queries.find((x) => squash(x.text) === squash(t.text))
      if (same) same.calls += 1
      else queries.push({ ...t, calls: 1 })
    }
    out.push({ id: c.id, title: c.title, screen: c.screen, queries })
  }
  return out
}
