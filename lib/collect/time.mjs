// 한국 날짜 · UTC 날짜 도우미(수집기 전용 — 모의 서버 코드는 쓰지 않는다: 경계 검사 M15)

const KST_MS = 9 * 3600_000
const DAY_MS = 86_400_000

/** 시각(ms) → 한국 날짜 YYYY-MM-DD */
export const kstDay = (/** @type {number} */ ms) =>
  new Date(ms + KST_MS).toISOString().slice(0, 10)
/** 시각(ms) → UTC 날짜 */
export const utcDay = (/** @type {number} */ ms) =>
  new Date(ms).toISOString().slice(0, 10)
/** 한국 날짜 00:00의 시각(ms) */
export const kstStart = (/** @type {string} */ day) =>
  Date.parse(`${day}T00:00:00Z`) - KST_MS
/** 날짜 더하기 */
export const addDays = (/** @type {string} */ day, /** @type {number} */ n) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS)
    .toISOString()
    .slice(0, 10)
/** 날짜 꼴 */
/**
 * YYYY-MM-DD 꼴이고 실제로 있는 날인지 — `Date.parse`는 2026-02-30을 3월 2일로 넘겨 읽어 NaN이 아니므로
 * 되돌려 쓴 날짜가 같은지까지 본다(뒤 순서 14-C에서 고침 · 앱의 날짜 검사는 이것 하나 — settings/rules isStrictDay도 이것)
 * @param {unknown} s
 * @returns {s is string}
 */
export const isDay = (s) => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const t = Date.parse(`${s}T00:00:00Z`)
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s
}

/**
 * 오늘을 넣어 지난 n일의 기간(한국 날짜) → 작업의 [window_from, window_to)
 * @param {number} now
 * @param {number} days
 */
export function recentWindow(now, days) {
  const today = kstDay(now)
  return {
    from: new Date(kstStart(addDays(today, -(days - 1)))),
    to: new Date(kstStart(addDays(today, 1))),
  }
}

/**
 * 반영 기준(watermark last_window_to)은 끝난 날까지만 — 받은 때에 아직 진행 중인 날(그 곳의 날짜 기준 오늘)이면 그 앞날.
 * 까닭(블랙박스 채점 1회차): 18시 예약이 「오늘을 넣은 7일」을 받고 그날을 반영 기준으로 적어, 자정이 지나면 18시까지만 받은
 * 반쪽 날이 「어제까지 반영」으로 보였다(ROAS ▲106%). 매체 G는 UTC 날짜가 하루라 today를 UTC 날짜로 넘긴다
 * @param {unknown} d 날짜 YYYY-MM-DD
 * @param {string} today 그 곳 날짜 기준의 받은 날
 */
export const doneDay = (d, today) =>
  typeof d === "string" && d >= today ? addDays(today, -1) : d
/**
 * 시각 기간 끝([since, until) — 끝 뺌)도 받은 날의 한국 00:00을 넘지 않게(그 앞 시각의 한국 날짜 = 어제)
 * @param {unknown} iso
 * @param {number} now
 */
export const doneUntil = (iso, now) => {
  const mid = kstStart(kstDay(now))
  return typeof iso === "string" && Date.parse(iso) > mid
    ? new Date(mid).toISOString()
    : iso
}

/** 예약 칸: 한국 시각 12시 앞은 06 · 뒤는 18(무료 플랜은 그 시 안 아무 때나 불림) */
export const cronSlot = (/** @type {number} */ now) =>
  new Date(now + KST_MS).getUTCHours() < 12 ? "06" : "18"
