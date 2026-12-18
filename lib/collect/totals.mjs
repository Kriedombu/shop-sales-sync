// 집계와 견줌 SQL(docs/spec/data-model.md 「집계와 견줌 SQL」 · REQ-16 · T-44).
// 집계 표(daily_total)를 지금 판(current_version)에서 다시 계산한 값과 계정 · 날짜마다 맞대어 다른 줄을 돌려준다 — 0줄이어야 한다.
// 시험과 사람 단계(pnpm demo:totals)가 같은 문장을 쓴다. README에 이 문장과 실행 계획을 싣는다(먼저 순서 10 · 11)

export const TOTALS_DIFF_SQL = `
WITH expect AS (
  SELECT cv.account_id, cv.business_day, sum(cv.amount_won) AS amount_won, count(*)::int AS item_count,
    sum(coalesce((r.metrics->>'impressions')::bigint, 0)) AS impressions,
    sum(coalesce((r.metrics->>'clicks')::bigint, 0)) AS clicks,
    coalesce(bool_or(r.metrics->>'status' = 'partial'), false) AS provisional
  FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
  GROUP BY cv.account_id, cv.business_day
)
SELECT coalesce(e.account_id, t.account_id)::text AS account_id,
  coalesce(e.business_day, t.business_day)::text AS business_day,
  e.amount_won::text AS expect_amount, t.amount_won::text AS total_amount,
  e.item_count AS expect_items, t.item_count AS total_items,
  e.impressions::text AS expect_impressions, t.impressions::text AS total_impressions,
  e.clicks::text AS expect_clicks, t.clicks::text AS total_clicks,
  e.provisional AS expect_provisional, t.provisional AS total_provisional
FROM expect e FULL OUTER JOIN daily_total t
  ON t.account_id = e.account_id AND t.business_day = e.business_day
WHERE e.account_id IS NULL OR t.account_id IS NULL
  OR e.amount_won <> t.amount_won OR e.item_count <> t.item_count
  OR e.impressions <> t.impressions OR e.clicks <> t.clicks OR e.provisional <> t.provisional
ORDER BY 1, 2`

/**
 * @param {import("@prisma/client").PrismaClient} db
 * @returns {Promise<Record<string, unknown>[]>} 다른 줄(0줄이어야 함)
 */
export async function totalsDiff(db) {
  return db.$queryRawUnsafe(TOTALS_DIFF_SQL)
}
