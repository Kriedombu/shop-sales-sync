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

/**
 * 저장된 반영 기준의 위 끝 — 마지막 성공 시각에 진행 중이던 날(한국 날짜)은 다 받은 날일 수 없다(R-353).
 * doneDay · doneUntil은 적을 때만 거르므로, 그 규칙 앞에 적힌 값(2026-12-24 06시 예약이 그날을 적음)이 「뒤로 물리지 않는」
 * 합치기(queue.mjs mergeWatermark) 때문에 남아 18시에 받은 반쪽 날이 다음 날 새벽에 「반영 기준 · 정상」으로 보였다.
 * 읽을 때(sales/read.ts reflectedThrough)와 합칠 때 모두 이 끝으로 누른다. 매체 G(UTC 날짜)의 바른 값은 UTC 전날이라 한국 전날보다
 * 늦지 않아 낮아지지 않는다. 마지막 성공 시각이 없으면 그대로
 * @param {unknown} end 날짜 YYYY-MM-DD(끝 포함) 또는 ISO 시각([since, until) 끝 뺌)
 * @param {unknown} lastSuccessAt ISO 시각
 */
export const capByFetch = (end, lastSuccessAt) => {
  if (typeof end !== "string" || typeof lastSuccessAt !== "string") return end
  const t = Date.parse(lastSuccessAt)
  if (Number.isNaN(t)) return end
  const fetchDay = kstDay(t)
  if (/^\d{4}-\d{2}-\d{2}$/.test(end)) {
    const top = addDays(fetchDay, -1)
    return end > top ? top : end
  }
  const e = Date.parse(end)
  const top = kstStart(fetchDay)
  return !Number.isNaN(e) && e > top ? new Date(top).toISOString() : end
}

/** 예약 칸: 한국 시각 12시 앞은 06 · 뒤는 18(무료 플랜은 그 시 안 아무 때나 불림) */
export const cronSlot = (/** @type {number} */ now) =>
  new Date(now + KST_MS).getUTCHours() < 12 ? "06" : "18"
