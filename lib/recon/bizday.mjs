// 영업일(뒤 순서 13 · 결정 D-047): 토 · 일 · 한국 공휴일(데모 기간 고정 표)을 뺀다. 모의 은행이 입금일을 정할 때와
// 대조가 날짜 창(예정일 −1 ~ +3영업일)을 셀 때 같은 표를 쓴다 — 모의 서버는 이 파일을 가져와도 되지만(앱 → 모의 서버 방향만 막힘 · M15)
// 앱은 lib/mock을 가져오지 않는다. 표 밖의 해(2028년 뒤)는 토 · 일만 뺀다(README 한계)

/** 한국 공휴일(대체 공휴일 · 선거일 포함) 2026 – 2027 — 평일에 든 날만. 대조(2026-12-22 · J-59): 한국천문연구원 월력 자료 2026 · 2027 ·
 * 「2027년도 월력요항」(2026-06-29) · 「관공서의 공휴일에 관한 규정」 개정(2026-04-28 의결 — 노동절 · 제헌절을 공휴일로) ·
 * 2026 추석은 9-24 – 26뿐(토요일과 겹친 설 · 추석은 대체 공휴일 없음 · 9-28 임시 공휴일 지정 안 됨) */
export const HOLIDAYS = new Set([
  // 2026
  "2026-01-01",
  "2026-02-16",
  "2026-02-17",
  "2026-02-18",
  "2026-03-02",
  "2026-05-01",
  "2026-05-05",
  "2026-05-25",
  "2026-06-03",
  "2026-07-17",
  "2026-08-17",
  "2026-09-24",
  "2026-09-25",
  "2026-10-05",
  "2026-10-09",
  "2026-12-25",
  // 2027
  "2027-01-01",
  "2027-02-08",
  "2027-02-09",
  "2027-03-01",
  "2027-05-03",
  "2027-05-05",
  "2027-05-13",
  "2027-07-19",
  "2027-08-16",
  "2027-09-14",
  "2027-09-15",
  "2027-09-16",
  "2027-10-04",
  "2027-10-11",
  "2027-12-27",
])

const DAY_MS = 86_400_000
const plus = (/** @type {string} */ day, /** @type {number} */ n) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS)
    .toISOString()
    .slice(0, 10)

/** 영업일이 아닌 날(토 · 일 · 공휴일) */
export function isOffDay(/** @type {string} */ day) {
  const w = new Date(`${day}T00:00:00Z`).getUTCDay()
  return w === 0 || w === 6 || HOLIDAYS.has(day)
}

/** 그날이 영업일이면 그날 · 아니면 다음 영업일 */
export function nextBiz(/** @type {string} */ day) {
  let d = day
  while (isOffDay(d)) d = plus(d, 1)
  return d
}

/** 영업일 n일 뒤(n < 0이면 앞). 시작이 쉬는 날이어도 영업일만 센다 */
export function addBiz(/** @type {string} */ day, /** @type {number} */ n) {
  let d = day
  const step = n < 0 ? -1 : 1
  for (let k = 0; k < Math.abs(n);) {
    d = plus(d, step)
    if (!isOffDay(d)) k++
  }
  return d
}

/** 영업일 차(b − a): a 다음 날부터 b까지의 영업일 수 · b가 앞이면 음수 */
export function bizDiff(/** @type {string} */ a, /** @type {string} */ b) {
  if (a === b) return 0
  const [lo, hi, sign] = a < b ? [a, b, 1] : [b, a, -1]
  let n = 0
  for (let d = plus(lo, 1); d <= hi; d = plus(d, 1)) if (!isOffDay(d)) n++
  return sign * n
}
