// 성능 측정 꼴 ⓐ · ⓑ 「원본 바로 합」(뒤 순서 14 · 결정 D-049 · 명세 data-model.md 「성능 측정 DB」)
// 앱의 읽기 SQL(ⓒ — 집계 표를 읽음)에서 집계 표 이름만 「지금 판 ⋈ 원본에서 그 자리에서 다시 센 것」으로 바꾼다.
// 다시 세는 문장은 견줌 SQL · 7단계 다시 만들기와 같은 것(lib/collect/totals.mjs) — 그래서 결과 숫자가 ⓒ와 같아야 하고, 다르면 측정 무효(E62)
// 칸의 형은 집계 표와 같게 맞춘다(합이 numeric으로 나오면 앱이 받는 값의 꼴이 달라짐)
import {
  AGGREGATED_ACCOUNT,
  GROUPS_FROM_CURRENT,
  TOTALS_FROM_CURRENT,
} from "../../lib/collect/totals.mjs"

/** daily_total 자리 */
export const RAW_DAILY = `(
  SELECT x.account_id, x.business_day, x.amount_won::bigint AS amount_won, x.item_count::int AS item_count,
    x.cancelled_count::int AS cancelled_count, x.impressions::bigint AS impressions, x.clicks::bigint AS clicks,
    x.provisional, now() AS updated_at
  FROM (${TOTALS_FROM_CURRENT}) x)`

/** daily_group_total 자리(집계 곳의 계정만 — 은행 · 정산서 원본은 묶음 집계에 들지 않음) */
export const RAW_GROUPS = `(
  SELECT cv.account_id, cv.business_day, cv.group_kind::group_kind AS group_kind, cv.group_key, cv.group_name,
    cv.status::order_status AS status, cv.amount_won, cv.orig_amount_won, cv.item_count, cv.quantity,
    cv.impressions, cv.clicks, cv.reported_value_won, now() AS updated_at
  FROM (${GROUPS_FROM_CURRENT}) cv
  WHERE ${AGGREGATED_ACCOUNT})`

const TABLE =
  /\b(daily_total|daily_group_total)\b(?:(\s+)([A-Za-z_][A-Za-z0-9_]*))?/g
/** 별칭 자리에 오면 별칭이 아닌 낱말 */
const KEYWORDS = new Set([
  "on",
  "where",
  "join",
  "group",
  "order",
  "left",
  "inner",
  "union",
  "limit",
  "as",
])

/**
 * 집계 표를 읽는 자리를 원본 바로 합으로 바꾼다. 별칭 없이 쓴 자리 · 집계 표를 읽지 않는 SQL은 오류(측정 꼴이 소리 없이 ⓒ와 같아지지 않게)
 * @param {string} text 앱 SQL
 * @returns {string}
 */
export function toRawForm(text) {
  let hits = 0
  const out = text.replace(TABLE, (_, table, space, alias) => {
    if (!alias || KEYWORDS.has(String(alias).toLowerCase()))
      throw new Error(`별칭 없이 쓴 ${table} — 바꿀 수 없음`)
    hits += 1
    return `${table === "daily_total" ? RAW_DAILY : RAW_GROUPS}${space}${alias}`
  })
  if (hits === 0)
    throw new Error("집계 표를 읽지 않는 SQL — 원본 바로 합 꼴이 없음")
  return out
}

/** 집계 표를 읽는 SQL인지 */
export const readsTotals = (/** @type {string} */ text) =>
  /\b(daily_total|daily_group_total)\b/.test(text)

/**
 * 경우 하나의 쿼리들 → 원본 바로 합 꼴(집계 표를 읽는 것만 바꾸고 나머지 — 브랜드 · 목표 읽기 — 는 그대로).
 * 하나도 집계 표를 읽지 않으면 오류(그 경우는 잴 꼴이 없음)
 * @param {string[]} texts
 */
export function rawFormOf(texts) {
  if (!texts.some(readsTotals))
    throw new Error("집계 표를 읽는 쿼리가 없는 경우 — 측정 목록에서 뺄 것")
  return texts.map((t) => (readsTotals(t) ? toRawForm(t) : t))
}
