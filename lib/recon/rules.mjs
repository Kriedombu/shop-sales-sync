// 입금 대조 규칙(뒤 순서 13 · 결정 D-047 · docs/spec/data-model.md 「입금 대조」) — DB를 모르는 순수 함수.
// 정산서 · 은행 입금 · 사람 짝을 받아 대조 건을 돌려준다. 같은 입력이면 늘 같은 결과(정산서는 지급 예정일 · 곳 · 번호 순,
// 입금은 거래일 · 거래 ID 순으로 한 번에 정함 — T-90 · T-93이 손으로 셈한 값과 견줌)
//   ① 사람 짝 ② 맞음(지급액 = 입금 · 예정일 −1 ~ +3영업일 · 적요의 정산 번호 또는 표기 꼴 · 서로 하나뿐) ③ 묶음(입금이 가리키는 같은
//   곳 · 브랜드의 남은 정산서 가운데 합 = 입금 한 줄인 가장 작은 2 – 10건 · 같은 크기 답이 둘이면 묶지 않음) ④ 중복(②의 후보가 같은 날 · 같은 표기 · 같은 적요로 여럿) ⑤ 확인 필요(후보가 겹침)
//   ⑥ 금액 다름(정산서 · 입금이 서로 하나뿐 · 겹치면 확인 필요) ⑦ 늦은 입금(+4 ~ +30영업일) ⑧ 남은 정산서: 기다림(오늘 ≤ 예정일 + 3영업일) · 입금 없음
//   ⑨ 남은 입금: 표기가 곳 꼴이거나 적요가 정산 번호면 정산서 없는 입금 · 아니면 대조 밖
import { addBiz, bizDiff } from "./bizday.mjs"

/**
 * @typedef {{ accountId: string, settleId: string }} StatementRef
 * @typedef {{ accountId: string, settleId: string, source: string, letter: string, brandId: string,
 *   sellerNo: string | null, payDate: string, payout: number }} Statement
 * @typedef {{ txnId: string, day: string, amount: number, counterparty: string, memo: string }} Txn
 * @typedef {{ txnId: string, refs: StatementRef[] }} Link
 * @typedef {"matched" | "waiting" | "missing" | "amount_diff" | "late" | "duplicate" | "ambiguous" | "no_statement"} Status
 * @typedef {{ caseKey: string, status: Status, matchKind: "exact" | "batch" | "manual" | null, source: string | null,
 *   brandId: string | null, refs: StatementRef[], txnIds: string[], payDate: string | null, receivedOn: string | null,
 *   expectedWon: number | null, receivedWon: number | null, diffWon: number }} Case
 */

/** 맞음 창(예정일 기준 영업일) · 늦은 입금 창 · 기다림 끝 · 묶음 최대 건수 */
export const WINDOW = { before: 1, after: 3, lateFrom: 4, lateTo: 30 }
export const WAIT_BIZ = 3
export const BATCH_MAX = 10
/** 묶음을 찾는 정산서 수(입금일 + 1영업일까지 예정일인 남은 정산서 가운데 최근 것 — 부분합 탐색을 작게 둠) */
export const BATCH_POOL = 12
/** 사람 짝 하나에 이을 수 있는 정산서 수(api.md linkRecon) */
export const LINK_MAX = 10

/** 정산서 쪽 건 열쇠 · 입금만 있는 건 열쇠 */
export const statementKey = (/** @type {StatementRef} */ r) =>
  `S:${r.accountId}:${r.settleId}`
export const txnKey = (/** @type {string} */ txnId) => `T:${txnId}`

/** 입금자 표기 꼴 `<곳 글자>정산 <판매자 번호>` */
export const labelOf = (
  /** @type {string} */ letter,
  /** @type {string} */ sellerNo,
) => `${letter}정산 ${sellerNo}`
const LABEL = /^[A-Z]정산 \S+$/

/** 꼴 묶음(화면 탭 · 요약 · 알림 — data-model.md 「꼴 묶음」) */
export const OPEN_STATUSES = /** @type {const} */ ([
  "missing",
  "amount_diff",
  "duplicate",
  "ambiguous",
  "no_statement",
])
export const MATCHED_STATUSES = /** @type {const} */ (["matched", "late"])

const cmp = (/** @type {string} */ a, /** @type {string} */ b) =>
  a < b ? -1 : a > b ? 1 : 0
const byStatement = (/** @type {Statement} */ a, /** @type {Statement} */ b) =>
  cmp(a.payDate, b.payDate) ||
  cmp(a.source, b.source) ||
  cmp(a.brandId, b.brandId) ||
  cmp(a.settleId, b.settleId) ||
  cmp(a.accountId, b.accountId)
const byTxn = (/** @type {Txn} */ a, /** @type {Txn} */ b) =>
  cmp(a.day, b.day) || Number(BigInt(a.txnId) - BigInt(b.txnId))

/**
 * 입금이 이 정산서를 가리키는가: 적요가 정산 번호면 그 번호의 정산서만(적요 우선) · 적요가 정산 번호가 아니면 표기 꼴.
 * 정산 번호는 판매자(브랜드)마다 겹칠 수 있어 — 표기가 정산 꼴이면 적요도 그 표기의 판매자 안에서만 가리킴. 표기가 꼴이 아닌
 * 입금(표기 바꿈)은 적요 하나로 가리킴(번호가 여러 판매자에 있으면 여럿을 가리켜 확인 필요가 됨)
 * @param {Txn} t
 * @param {Statement} s
 * @param {Set<string>} settleIds 모든 정산 번호(적요 판정)
 */
export function points(t, s, settleIds) {
  const byLabel =
    s.sellerNo !== null && t.counterparty === labelOf(s.letter, s.sellerNo)
  if (t.memo && settleIds.has(t.memo))
    return t.memo === s.settleId && (byLabel || !LABEL.test(t.counterparty))
  return byLabel
}

/**
 * 합이 target인 가장 작은 부분 묶음(2 – BATCH_MAX건). 같은 크기에서 답이 둘 이상이면 null(어느 묶음인지 모름)
 * @template T
 * @param {T[]} pool
 * @param {(x: T) => number} amount
 * @param {number} target
 * @param {(run: T[]) => boolean} accept 묶음 조건(창 등)
 * @returns {T[] | null}
 */
export function smallestBatch(pool, amount, target, accept) {
  for (let size = 2; size <= Math.min(BATCH_MAX, pool.length); size++) {
    /** @type {T[][]} */
    const found = []
    /** @type {T[]} */
    const pick = []
    const walk = (/** @type {number} */ from, /** @type {number} */ sum) => {
      if (found.length > 1) return
      if (pick.length === size) {
        if (sum === target && accept(pick)) found.push([...pick])
        return
      }
      for (let i = from; i <= pool.length - (size - pick.length); i++) {
        pick.push(pool[i])
        walk(i + 1, sum + amount(pool[i]))
        pick.pop()
      }
    }
    walk(0, 0)
    if (found.length === 1) return found[0]
    if (found.length > 1) return null
  }
  return null
}

/** 금액 · 표기 · 적요가 모두 같은 입금(중복 꼴) */
const sameDeposit = (/** @type {Txn} */ a, /** @type {Txn} */ b) =>
  a.day === b.day &&
  a.amount === b.amount &&
  a.counterparty === b.counterparty &&
  a.memo === b.memo

/**
 * @param {{ statements: Statement[], txns: Txn[], links: Link[], today: string }} input txns는 입금(양수)만 써도 되고 모두 줘도 됨
 * @returns {Case[]} 건 열쇠 순
 */
export function reconcile({ statements, txns, links, today }) {
  const S = [...statements].sort(byStatement)
  const T = txns.filter((t) => t.amount > 0).sort(byTxn)
  const sKey = (/** @type {Statement} */ s) => statementKey(s)
  const byKey = new Map(S.map((s) => [sKey(s), s]))
  const txnById = new Map(T.map((t) => [t.txnId, t]))
  const settleIds = new Set(S.map((s) => s.settleId))
  /** @type {Set<string>} */
  const usedS = new Set()
  /** @type {Set<string>} */
  const usedT = new Set()
  /** @type {Case[]} */
  const out = []
  const ref = (/** @type {Statement} */ s) => ({
    accountId: s.accountId,
    settleId: s.settleId,
  })
  /**
   * @param {Statement[]} ss
   * @param {Txn[]} ts
   * @param {Status} status
   * @param {Case["matchKind"]} kind
   */
  const add = (ss, ts, status, kind) => {
    const expected = ss.length ? ss.reduce((a, s) => a + s.payout, 0) : null
    const received = ts.length ? ts.reduce((a, t) => a + t.amount, 0) : null
    const head = ss[0]
    out.push({
      // 여러 정산서를 묶은 건은 열쇠 글자 순 첫째(사람 짝 기록 · actions.ts와 같은 규칙)
      caseKey: head ? ss.map(sKey).sort()[0] : txnKey(ts[0].txnId),
      status,
      matchKind: kind,
      source: head?.source ?? null,
      brandId: head?.brandId ?? null,
      refs: ss.map(ref),
      txnIds: ts.map((t) => t.txnId),
      payDate: head ? ss[ss.length - 1].payDate : null,
      receivedOn: ts.length ? ts[ts.length - 1].day : null,
      expectedWon: expected,
      receivedWon: received,
      diffWon: (received ?? 0) - (expected ?? 0),
    })
    for (const s of ss) usedS.add(sKey(s))
    for (const t of ts) usedT.add(t.txnId)
  }
  const inWindow = (/** @type {Statement} */ s, /** @type {Txn} */ t) => {
    const d = bizDiff(s.payDate, t.day)
    return d >= -WINDOW.before && d <= WINDOW.after
  }
  const freeS = () => S.filter((s) => !usedS.has(sKey(s)))
  const freeT = () => T.filter((t) => !usedT.has(t.txnId))

  // ① 사람 짝(입금 · 정산서가 모두 있고 아직 쓰지 않았을 때만)
  for (const l of [...links].sort((a, b) => cmp(a.txnId, b.txnId))) {
    const t = txnById.get(l.txnId)
    const ss = l.refs
      .map((r) => byKey.get(statementKey(r)))
      .filter((s) => s !== undefined)
      .sort(byStatement)
    if (!t || usedT.has(t.txnId) || ss.length !== l.refs.length) continue
    if (ss.some((s) => usedS.has(sKey(s)))) continue
    const sum = ss.reduce((a, s) => a + s.payout, 0)
    add(ss, [t], sum === t.amount ? "matched" : "amount_diff", "manual")
  }

  // ② 맞음 · ④ 중복 · ⑤ 확인 필요 — 후보를 먼저 모두 셈(차례가 결과를 바꾸지 않게)
  /** @type {Map<string, Txn[]>} */
  const cand = new Map()
  /** @type {Map<string, string[]>} */
  const claimers = new Map()
  for (const s of freeS()) {
    const c = freeT().filter(
      (t) => t.amount === s.payout && inWindow(s, t) && points(t, s, settleIds),
    )
    cand.set(sKey(s), c)
    for (const t of c)
      claimers.set(t.txnId, [...(claimers.get(t.txnId) ?? []), sKey(s)])
  }
  for (const s of freeS()) {
    const c = cand.get(sKey(s)) ?? []
    if (c.length === 0) continue
    const alone = c.every((t) => claimers.get(t.txnId)?.length === 1)
    if (c.length === 1 && alone) add([s], c, "matched", "exact")
    else if (alone && c.every((t) => sameDeposit(t, c[0]))) {
      add([s], [c[0]], "matched", "exact")
      for (const t of c.slice(1)) add([], [t], "duplicate", null)
    } else {
      const free = c.filter((t) => !usedT.has(t.txnId))
      add([s], free, "ambiguous", null)
    }
  }

  // ③ 묶음: 입금이 가리키는 같은 곳 · 브랜드의 남은 정산서(예정일이 입금일 + 1영업일까지 · 최근 BATCH_POOL건) 가운데 합 = 입금
  // 한 줄인 가장 작은 2 – 10건 · 입금일이 묶음 마지막 정산서의 창 안. 사이에 다른 정산서가 끼어도 찾음(예정일 순 연속을
  // 요구하면 같은 날 다른 정산서 하나에 묶음이 깨짐 — 2026-12-22 F16 · F17 동시 시험). 곳 · 브랜드 차례는 열쇠 순
  for (const t of freeT()) {
    const last = addBiz(t.day, WINDOW.before)
    /** @type {Map<string, Statement[]>} */
    const groups = new Map()
    for (const s of freeS()) {
      if (s.payDate > last || s.payout <= 0 || !points(t, s, settleIds))
        continue
      const k = `${s.source}|${s.brandId}`
      groups.set(k, [...(groups.get(k) ?? []), s])
    }
    for (const k of [...groups.keys()].sort(cmp)) {
      const pool = /** @type {Statement[]} */ (groups.get(k))
        .slice(-BATCH_POOL)
        .reverse()
      const run = smallestBatch(
        pool,
        (s) => s.payout,
        t.amount,
        (r) =>
          inWindow(
            r.reduce((a, s) => (byStatement(a, s) >= 0 ? a : s)),
            t,
          ),
      )
      if (run) {
        add([...run].sort(byStatement), [t], "matched", "batch")
        break
      }
    }
  }

  // ⑥ 금액 다름: 가리키는 입금이 창 안에 하나(적요가 그 번호인 것이 있으면 그것)이고 그 입금을 가리키는 남은 정산서도 하나.
  // 한 입금을 두 정산서가 가리키면 둘 다 확인 필요(먼저 본 쪽이 가져가면 차례가 결과를 바꿈 — ②와 같은 규칙)
  /** @type {Map<string, Txn[]>} */
  const near = new Map()
  /** @type {Map<string, number>} */
  const claims = new Map()
  for (const s of freeS()) {
    const c = freeT().filter((t) => inWindow(s, t) && points(t, s, settleIds))
    const memo = c.filter((t) => t.memo === s.settleId)
    const pick = memo.length ? memo : c
    near.set(sKey(s), pick)
    for (const t of pick) claims.set(t.txnId, (claims.get(t.txnId) ?? 0) + 1)
  }
  for (const s of freeS()) {
    const pick = near.get(sKey(s)) ?? []
    if (pick.length === 0) continue
    if (pick.length === 1 && claims.get(pick[0].txnId) === 1)
      add([s], pick, "amount_diff", null)
    else
      add(
        [s],
        pick.filter((t) => !usedT.has(t.txnId)),
        "ambiguous",
        null,
      )
  }

  // ⑦ 늦은 입금: 금액 · 가리킴이 맞고 +4 ~ +30영업일(가장 이른 것)
  for (const s of freeS()) {
    const t = freeT().find((x) => {
      const d = bizDiff(s.payDate, x.day)
      return (
        x.amount === s.payout &&
        d >= WINDOW.lateFrom &&
        d <= WINDOW.lateTo &&
        points(x, s, settleIds)
      )
    })
    if (t) add([s], [t], "late", "exact")
  }

  // ⑧ 남은 정산서
  for (const s of freeS())
    add(
      [s],
      [],
      today <= addBiz(s.payDate, WAIT_BIZ) ? "waiting" : "missing",
      null,
    )

  // ⑨ 남은 입금
  for (const t of freeT())
    if (LABEL.test(t.counterparty) || settleIds.has(t.memo))
      add([], [t], "no_statement", null)

  return out.sort((a, b) => cmp(a.caseKey, b.caseKey))
}
