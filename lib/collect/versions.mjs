// 판 규칙(docs/spec/data-model.md 「판 규칙」 · REQ-07) — 페이지 트랜잭션 6단계가 부르는 순수 함수.
// 새로 들어간 원본(내용 해시가 새것 — 규칙 4는 고유 제약이 이미 걸러 냄)을 외부 ID마다 지금 판과 견준다.
//   1. version: 수정 버전이 큰 것   2. time: 수정 시각이 늦은 것   3. none: 받은 시각(원본 id 순서)이 늦은 것
//   5. 버전 · 수정 시각이 같은데 내용이 다르면 고르지 않음 → 충돌(지금 판 그대로)
//   늦게 온 옛 판(작음)은 원본에만 남고 지금 판을 바꾸지 않음(stale)
// 한 페이지에 같은 외부 ID가 여럿이면 판 정보 오름차순으로 차례로 견준다 — 결과는 외부 ID마다 한 줄(한 문장에서 같은 행을 두 번 고치지 못함)

/** @typedef {"version" | "time" | "none"} Mode */
/**
 * @typedef {{ raw_id: string, revision: number | null, revised_at: string | null, business_day: string,
 *   amount_won: string }} Version
 *   raw_id · amount_won은 bigint라 문자열로 다룬다(JSON으로 넘김)
 */
/**
 * @typedef {{ current: Version | null, take: Version | null, stale: number,
 *   conflicts: { current: Version, incoming: Version, rule: "same_revision" | "same_revised_at" }[] }} Decision
 *   take: 새 지금 판(바뀌지 않으면 null)
 */

/** 판 규칙 번호(current_version.decided_by) */
export const RULE_NO = /** @type {const} */ ({ version: 1, time: 2, none: 3 })

/**
 * 견줄 값: version → 버전 · time → 수정 시각(ms) · none → 원본 id(받은 순서)
 * @param {Mode} mode
 * @param {Version} v
 * @returns {bigint}
 */
export function rank(mode, v) {
  if (mode === "version") {
    if (v.revision === null) throw new Error("version 곳인데 수정 버전이 없음")
    return BigInt(v.revision)
  }
  if (mode === "time") {
    if (v.revised_at === null) throw new Error("time 곳인데 수정 시각이 없음")
    return BigInt(Date.parse(v.revised_at))
  }
  return BigInt(v.raw_id)
}

const cmp = (/** @type {bigint} */ a, /** @type {bigint} */ b) =>
  a < b ? -1 : a > b ? 1 : 0

/**
 * 외부 ID 하나의 판 정하기
 * @param {Mode} mode
 * @param {Version | null} current 지금 판(없으면 null)
 * @param {Version[]} incoming 이번 페이지에 새로 들어간 원본(같은 외부 ID)
 * @returns {Decision}
 */
export function decide(mode, current, incoming) {
  const order = [...incoming].sort(
    (a, b) =>
      cmp(rank(mode, a), rank(mode, b)) ||
      cmp(BigInt(a.raw_id), BigInt(b.raw_id)),
  )
  /** @type {Decision} */
  const d = { current, take: null, stale: 0, conflicts: [] }
  let cur = current
  for (const v of order) {
    if (cur === null) {
      cur = v
      d.take = v
      continue
    }
    const c = cmp(rank(mode, v), rank(mode, cur))
    if (c > 0) {
      cur = v
      d.take = v
    } else if (c < 0) d.stale++
    else if (mode === "none")
      // 받은 순서(원본 id)는 둘이 같을 수 없다 — 같으면 같은 원본
      continue
    else
      d.conflicts.push({
        current: cur,
        incoming: v,
        rule: mode === "version" ? "same_revision" : "same_revised_at",
      })
  }
  return d
}
