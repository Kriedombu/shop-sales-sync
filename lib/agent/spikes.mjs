// 광고비 급증 기준 SQL(결정 12-3 · docs/spec/data-model.md 「급증 기준」) — 이 한 곳에만 둔다.
// 찾기 도구(find_spikes) · 제안 도구의 다시 보기(E43) · 시험 T-80이 모두 이 SQL을 쓴다.
// - 캠페인 줄 집계(daily_group_total · group_kind = 'campaign')에서 그날 광고비 ≥ 앞 7일 평균 × 2.5 그리고 ≥ 1만 원
// - 앞 7일 가운데 그 캠페인 줄이 없는 날이 있으면 견주지 않는다(새 캠페인을 급증으로 잡지 않음)
// - 견줌은 정수로: 그날 × 7 × 2 ≥ 앞 7일 합 × 5(평균을 반올림한 뒤 견주면 경계에서 어긋남)
// - 예산을 바꿀 수 있는 곳(매체 G · M)만 본다 — 파일로 넣는 광고비 곳은 바꿀 예산이 없다
// - 세션의 DB만 읽는다(고객사 인자 없음)
import { Prisma } from "@prisma/client"
import { BUDGET_SOURCES, SPIKE } from "./config.mjs"

/**
 * @typedef {{ accountId: string, source: string, sourceName: string, brand: string, brandName: string,
 *   campaign: string, campaignName: string, day: string, spendWon: number, avg7Won: number,
 *   ratio: number | null, from: string, to: string }} Spike
 */

/**
 * 그날(한국 날짜) 급증한 캠페인 SQL. campaign · source를 주면 그 캠페인만
 * @param {string} day YYYY-MM-DD
 * @param {{ source?: string, campaign?: string }} [only]
 */
export function spikeSql(day, only = {}) {
  const sources = Prisma.join([...BUDGET_SOURCES])
  const one = only.campaign
    ? Prisma.sql`AND g.group_key = ${only.campaign} AND a.source_code = ${only.source ?? ""}`
    : Prisma.empty
  return Prisma.sql`
    WITH c AS (
      SELECT g.account_id, a.source_code, a.brand_id, g.group_key AS campaign, max(g.group_name) AS campaign_name,
        coalesce(sum(g.amount_won) FILTER (WHERE g.business_day = ${day}::date), 0)::bigint AS spend,
        coalesce(sum(g.amount_won) FILTER (WHERE g.business_day < ${day}::date), 0)::bigint AS prev,
        count(DISTINCT g.business_day) FILTER (WHERE g.business_day < ${day}::date)::int AS prev_days
      FROM daily_group_total g JOIN source_account a ON a.id = g.account_id
      WHERE g.group_kind = 'campaign' AND a.source_code IN (${sources})
        AND g.business_day BETWEEN ${day}::date - ${SPIKE.days}::int AND ${day}::date ${one}
      GROUP BY g.account_id, a.source_code, a.brand_id, g.group_key
    )
    SELECT c.account_id::text AS account_id, c.source_code AS source, s.display_name AS source_name,
      c.brand_id AS brand, b.name AS brand_name, c.campaign, coalesce(c.campaign_name, c.campaign) AS campaign_name,
      c.spend, c.prev
    FROM c JOIN source s ON s.code = c.source_code JOIN brand b ON b.id = c.brand_id
    WHERE c.prev_days = ${SPIKE.days}::int AND c.spend >= ${SPIKE.minWon}::bigint
      AND c.spend * ${SPIKE.days * SPIKE.ratioDen}::bigint >= c.prev * ${SPIKE.ratioNum}::bigint
    ORDER BY c.spend * 1.0 / greatest(c.prev, 1) DESC, c.source_code, c.campaign`
}

/** 날짜 더하기(YYYY-MM-DD) */
const addDays = (/** @type {string} */ day, /** @type {number} */ n) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10)

/**
 * 그날 급증한 캠페인
 * @param {import("@prisma/client").PrismaClient | import("@prisma/client").Prisma.TransactionClient} db
 * @param {string} day
 * @param {{ source?: string, campaign?: string }} [only]
 * @returns {Promise<Spike[]>}
 */
export async function findSpikes(db, day, only) {
  /** @type {{ account_id: string, source: string, source_name: string, brand: string, brand_name: string,
   *   campaign: string, campaign_name: string, spend: bigint, prev: bigint }[]} */
  const rows = await db.$queryRaw(spikeSql(day, only))
  return rows.map((r) => {
    const spend = Number(r.spend)
    const prev = Number(r.prev)
    return {
      accountId: r.account_id,
      source: r.source,
      sourceName: r.source_name,
      brand: r.brand,
      brandName: r.brand_name,
      campaign: r.campaign,
      campaignName: r.campaign_name,
      day,
      spendWon: spend,
      avg7Won: Math.round(prev / SPIKE.days),
      // 앞 7일 합이 0이면 배수가 없다(그래도 기준에는 걸림 — 0 × 2.5 = 0)
      ratio:
        prev > 0 ? Math.round((spend * SPIKE.days * 10) / prev) / 10 : null,
      from: addDays(day, -SPIKE.days),
      to: addDays(day, -1),
    }
  })
}
