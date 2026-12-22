// 집계와 견줌 SQL(docs/spec/data-model.md 「집계와 견줌 SQL」 · REQ-16 · T-44).
// 집계 표(daily_total)와 묶음 집계(daily_group_total)를 지금 판(current_version)에서 다시 계산한 값과 맞대어 다른 줄을 돌려준다 — 0줄이어야 한다.
// 시험과 사람 단계(pnpm demo:totals)가 같은 문장을 쓴다. README에 이 문장과 실행 계획을 싣는다(먼저 순서 10 · 11)

/**
 * 지금 판의 원본 묶음 줄(raw_record.groups)을 (계정, 날, 묶음 종류, 묶음 키, 주문 상태)로 더한 것 — 7단계 다시 만들기와
 * 견줌 SQL이 같은 문장을 쓴다(data-model.md 「묶음 줄」 · 결정 7-3 ①)
 */
/** 7단계 집계를 만드는 곳 종류(은행 · 정산서는 빠짐 — 뒤 순서 13 · 결정 D-047) */
export const AGGREGATED_KINDS = ["sales", "ad"]

/** 집계 곳의 계정만(견줌 SQL의 지금 판 쪽 — 은행 · 정산서 원본은 집계와 견주지 않음) */
export const AGGREGATED_ACCOUNT =
  "cv.account_id IN (SELECT a.id FROM source_account a JOIN source s ON s.code = a.source_code WHERE s.kind IN ('sales', 'ad'))"

/**
 * 줄 하나가 세는 주문 수: 원본의 metrics.orders(파일 · 손 입력 줄 — 먼저 순서 8 결정 8-6 ①), 없으면 1(API 곳은 줄 = 주문).
 * 일 집계 · 묶음 집계 · 견줌 SQL이 같은 식을 쓴다
 */
export const ITEM_COUNT_SQL =
  "sum(coalesce((r.metrics->>'orders')::int, 1))::int"

export const GROUPS_FROM_CURRENT = `
  SELECT cv.account_id, cv.business_day, g.kind AS group_kind, g.key AS group_key, max(g.name) AS group_name,
    g.status, sum(g.amount_won)::bigint AS amount_won, sum(g.orig_amount_won)::bigint AS orig_amount_won,
    ${ITEM_COUNT_SQL} AS item_count, sum(g.qty)::bigint AS quantity, sum(g.impressions)::bigint AS impressions,
    sum(g.clicks)::bigint AS clicks, sum(g.reported_value_won)::bigint AS reported_value_won
  FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
  CROSS JOIN LATERAL jsonb_to_recordset(r.groups) AS g(kind text, key text, name text, status text,
    amount_won bigint, orig_amount_won bigint, qty bigint, impressions bigint, clicks bigint,
    reported_value_won bigint)
  GROUP BY cv.account_id, cv.business_day, g.kind, g.key, g.status`

/**
 * 지금 판에서 다시 센 일 집계(daily_total의 값 칸) — 견줌 SQL의 기대값 · 성능 측정의 「원본 바로 합」 꼴(scripts/perf)이 같은 문장을 쓴다
 */
export const TOTALS_FROM_CURRENT = `
  SELECT cv.account_id, cv.business_day, sum(cv.amount_won) AS amount_won, ${ITEM_COUNT_SQL} AS item_count,
    (count(*) FILTER (WHERE r.groups->0->>'status' = 'cancelled'))::int AS cancelled_count,
    sum(coalesce((r.metrics->>'impressions')::bigint, 0)) AS impressions,
    sum(coalesce((r.metrics->>'clicks')::bigint, 0)) AS clicks,
    coalesce(bool_or(r.metrics->>'status' = 'partial'), false) AS provisional
  FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
  WHERE ${AGGREGATED_ACCOUNT}
  GROUP BY cv.account_id, cv.business_day`

export const TOTALS_DIFF_SQL = `
WITH expect AS (${TOTALS_FROM_CURRENT}
)
SELECT coalesce(e.account_id, t.account_id)::text AS account_id,
  coalesce(e.business_day, t.business_day)::text AS business_day,
  e.amount_won::text AS expect_amount, t.amount_won::text AS total_amount,
  e.item_count AS expect_items, t.item_count AS total_items,
  e.cancelled_count AS expect_cancelled, t.cancelled_count AS total_cancelled,
  e.impressions::text AS expect_impressions, t.impressions::text AS total_impressions,
  e.clicks::text AS expect_clicks, t.clicks::text AS total_clicks,
  e.provisional AS expect_provisional, t.provisional AS total_provisional
FROM expect e FULL OUTER JOIN daily_total t
  ON t.account_id = e.account_id AND t.business_day = e.business_day
WHERE e.account_id IS NULL OR t.account_id IS NULL
  OR e.amount_won <> t.amount_won OR e.item_count <> t.item_count OR e.cancelled_count <> t.cancelled_count
  OR e.impressions <> t.impressions OR e.clicks <> t.clicks OR e.provisional <> t.provisional
ORDER BY 1, 2`

/**
 * 묶음 집계 견줌(결정 7-3 ①): ① daily_group_total = 지금 판 묶음 줄에서 다시 더한 값 ② (계정, 날)로 더한 묶음 금액 =
 * daily_total 금액. 다른 줄을 돌려준다 — 0줄이어야 한다
 */
export const GROUP_TOTALS_DIFF_SQL = `
WITH expect AS (${GROUPS_FROM_CURRENT}),
group_diff AS (
  SELECT 'group' AS check_kind, coalesce(e.account_id, t.account_id)::text AS account_id,
    coalesce(e.business_day, t.business_day)::text AS business_day,
    coalesce(e.group_kind, t.group_kind::text) || ':' || coalesce(e.group_key, t.group_key) || ':' ||
      coalesce(e.status, t.status::text) AS what,
    e.amount_won::text AS expect_amount, t.amount_won::text AS total_amount
  FROM expect e FULL OUTER JOIN daily_group_total t
    ON t.account_id = e.account_id AND t.business_day = e.business_day AND t.group_kind::text = e.group_kind
      AND t.group_key = e.group_key AND t.status::text = e.status
  WHERE e.account_id IS NULL OR t.account_id IS NULL
    OR e.amount_won <> t.amount_won OR e.orig_amount_won <> t.orig_amount_won OR e.item_count <> t.item_count
    OR e.quantity <> t.quantity OR e.impressions <> t.impressions OR e.clicks <> t.clicks
    OR e.reported_value_won <> t.reported_value_won
),
sum_diff AS (
  SELECT 'sum' AS check_kind, coalesce(g.account_id, d.account_id)::text, coalesce(g.business_day, d.business_day)::text,
    'daily_total' AS what, g.amount_won::text, d.amount_won::text
  FROM (SELECT account_id, business_day, sum(amount_won) AS amount_won FROM daily_group_total
        GROUP BY account_id, business_day) g
  FULL OUTER JOIN daily_total d ON d.account_id = g.account_id AND d.business_day = g.business_day
  WHERE g.account_id IS NULL OR d.account_id IS NULL OR g.amount_won <> d.amount_won
)
SELECT * FROM group_diff UNION ALL SELECT * FROM sum_diff
ORDER BY 1, 2, 3, 4`

/**
 * @param {import("@prisma/client").PrismaClient} db
 * @returns {Promise<Record<string, unknown>[]>} 다른 줄(0줄이어야 함) — 집계 · 묶음 집계 모두
 */
export async function totalsDiff(db) {
  /** @type {Record<string, unknown>[]} */
  const a = await db.$queryRawUnsafe(TOTALS_DIFF_SQL)
  /** @type {Record<string, unknown>[]} */
  const b = await db.$queryRawUnsafe(GROUP_TOTALS_DIFF_SQL)
  return [...a, ...b]
}
