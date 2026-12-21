// T-90 T-91 T-92 T-93 입금 대조 규칙(lib/recon/rules.mjs · 결정 D-047) — DB 없이 손으로 셈한 값과 견줌.
// 영업일은 토 · 일 · 한국 공휴일(lib/recon/bizday.mjs) — 2027-01-11(월) – 01-15(금) 주는 공휴일이 없다
import { describe, expect, it } from "vitest"
import { addBiz, bizDiff, isOffDay, nextBiz } from "../../lib/recon/bizday.mjs"
import { reconcile, smallestBatch } from "../../lib/recon/rules.mjs"
import { STALE_DAYS, staleSources } from "../../lib/data/recon-query"

/** @typedef {import("../../lib/recon/rules.mjs").Statement} Statement */
/** @typedef {import("../../lib/recon/rules.mjs").Txn} Txn */

const P = "acc-p-b1"
/** @returns {Statement} */
const st = (
  /** @type {string} */ id,
  /** @type {string} */ payDate,
  /** @type {number} */ payout,
  o = {},
) => ({
  accountId: P,
  settleId: id,
  source: "settle-p",
  letter: "P",
  brandId: "b1",
  sellerNo: "S-B1",
  payDate,
  payout,
  ...o,
})
let seq = 1000
/** @returns {Txn} */
const tx = (
  /** @type {string} */ day,
  /** @type {number} */ amount,
  counterparty = "P정산 S-B1",
  memo = "",
) => ({ txnId: String(seq++), day, amount, counterparty, memo })

describe("영업일(토 · 일 · 공휴일)", () => {
  it("공휴일 · 주말을 건너뜀", () => {
    expect(isOffDay("2026-12-25")).toBe(true)
    expect(isOffDay("2027-01-01")).toBe(true)
    expect(isOffDay("2027-01-02")).toBe(true)
    expect(isOffDay("2027-01-04")).toBe(false)
    expect(nextBiz("2026-12-25")).toBe("2026-12-28")
    expect(addBiz("2026-12-31", 3)).toBe("2027-01-06")
    expect(addBiz("2027-01-06", -3)).toBe("2026-12-31")
    expect(bizDiff("2026-12-24", "2026-12-28")).toBe(1)
    expect(bizDiff("2026-12-28", "2026-12-24")).toBe(-1)
    expect(bizDiff("2027-01-11", "2027-01-11")).toBe(0)
  })

  // 2026-12-22 공식 출처 대조로 고친 날(J-59 · lib/recon/bizday.mjs 머리 주석) — 노동절 · 제헌절 공휴일(2026-04-28 개정) ·
  // 2026 추석은 토요일과 겹쳐도 대체 공휴일 없음
  it("공식 출처 대조로 고친 다섯 날", () => {
    for (const d of ["2026-05-01", "2026-07-17", "2027-05-03", "2027-07-19"])
      expect(isOffDay(d), d).toBe(true)
    expect(isOffDay("2026-09-28")).toBe(false)
    expect(nextBiz("2026-09-26")).toBe("2026-09-28")
    expect(addBiz("2026-04-30", 1)).toBe("2026-05-04")
  })
})

describe("대조 규칙", () => {
  seq = 1000
  const s1 = st("SP-1", "2027-01-11", 1000)
  const t1 = tx("2027-01-11", 1000, "P정산 S-B1", "SP-1")
  const s2 = st("SP-2", "2027-01-12", 2000)
  const t2 = tx("2027-01-13", 1900, "P정산 S-B1", "SP-2")
  const s3 = st("SP-3", "2027-01-12", 3000)
  const s4 = st("SP-4", "2027-01-13", 4000)
  const t34 = tx("2027-01-13", 7000)
  const s5 = st("SP-5", "2027-01-11", 5000)
  const t5a = tx("2027-01-11", 5000, "P정산 S-B1", "SP-5")
  const t5b = tx("2027-01-11", 5000, "P정산 S-B1", "SP-5")
  const s6 = st("SP-6", "2027-01-04", 6000)
  const t6 = tx("2027-01-11", 6000, "P정산 S-B1", "SP-6")
  const s7 = st("SP-7", "2027-01-11", 7700)
  const s8 = st("SP-8", "2027-01-13", 8800)
  const t9 = tx("2027-01-12", 9900, "C정산 S-B2")
  const t10 = tx("2027-01-12", 50000, "거래처 입금")
  const t11 = tx("2027-01-12", -3000, "카드대금")
  const s12 = st("SP-12", "2027-01-14", 1234)
  const s13 = st("SP-13", "2027-01-14", 1234)
  const t12 = tx("2027-01-14", 1234)
  const statements = [s1, s2, s3, s4, s5, s6, s7, s8, s12, s13]
  const txns = [t1, t2, t34, t5a, t5b, t6, t9, t10, t11, t12]
  const today = "2027-01-15"
  const cases = reconcile({ statements, txns, links: [], today })
  const by = (/** @type {string} */ k) => cases.find((c) => c.caseKey === k)
  const sk = (/** @type {Statement} */ s) => `S:${P}:${s.settleId}`

  it("T-90 맞음: 지급액 = 입금 · 창 안 · 적요 → 정확", () => {
    expect(by(sk(s1))).toMatchObject({
      status: "matched",
      matchKind: "exact",
      txnIds: [t1.txnId],
      diffWon: 0,
    })
  })

  it("T-91 꼴마다: 금액 다름 · 묶음 · 중복 · 늦음 · 정산서 없는 입금 · 확인 필요", () => {
    expect(by(sk(s2))).toMatchObject({ status: "amount_diff", diffWon: -100 })
    expect(by(sk(s3))).toMatchObject({
      status: "matched",
      matchKind: "batch",
      refs: [
        { accountId: P, settleId: "SP-3" },
        { accountId: P, settleId: "SP-4" },
      ],
      txnIds: [t34.txnId],
      expectedWon: 7000,
      receivedWon: 7000,
    })
    expect(by(sk(s4))).toBeUndefined()
    expect(by(sk(s5))).toMatchObject({ status: "matched", txnIds: [t5a.txnId] })
    expect(by(`T:${t5b.txnId}`)).toMatchObject({
      status: "duplicate",
      diffWon: 5000,
    })
    expect(by(sk(s6))).toMatchObject({ status: "late", txnIds: [t6.txnId] })
    expect(by(`T:${t9.txnId}`)).toMatchObject({ status: "no_statement" })
    expect(by(`T:${t10.txnId}`)).toBeUndefined()
    expect(by(`T:${t11.txnId}`)).toBeUndefined()
    expect(by(sk(s12))).toMatchObject({
      status: "ambiguous",
      txnIds: [t12.txnId],
    })
    expect(by(sk(s13))).toMatchObject({ status: "ambiguous", txnIds: [] })
  })

  it("T-92 남은 정산서: 예정일 + 3영업일까지 기다림 · 지나면 입금 없음", () => {
    expect(by(sk(s7))).toMatchObject({ status: "missing", diffWon: -7700 })
    expect(by(sk(s8))).toMatchObject({ status: "waiting" })
  })

  it("T-92 공휴일: 12-31 예정 · 1-1 공휴일 · 주말 → 1-6까지 기다림", () => {
    const s = st("SP-H", "2026-12-31", 100)
    const at = (/** @type {string} */ d) =>
      reconcile({ statements: [s], txns: [], links: [], today: d })[0].status
    expect(at("2027-01-06")).toBe("waiting")
    expect(at("2027-01-07")).toBe("missing")
  })

  it("T-92 적요가 표기보다 먼저: 다른 정산 번호를 적은 입금은 표기가 맞아도 짝이 아님", () => {
    const a = st("SP-A", "2027-01-11", 500)
    const b = st("SP-B", "2027-01-11", 500)
    const t = tx("2027-01-11", 500, "P정산 S-B1", "SP-B")
    const r = reconcile({ statements: [a, b], txns: [t], links: [], today })
    expect(r.find((c) => c.caseKey === sk(b))).toMatchObject({
      status: "matched",
      txnIds: [t.txnId],
    })
    expect(r.find((c) => c.caseKey === sk(a))?.status).toBe("missing")
  })

  it("T-91 묶음: 사이에 다른 정산서가 끼어도(같은 날 · 금액 다름 입금이 있는 정산서) 합이 맞는 둘을 묶음", () => {
    // 2026-12-22 DB 시험에서 드러남 — 예정일 순 「연속」만 보면 B가 A · C 사이에 끼어 묶음을 놓침
    const a = st("SP-A", "2027-01-12", 3000)
    const b = st("SP-B", "2027-01-13", 2000)
    const c = st("SP-C", "2027-01-13", 4000)
    const tb = tx("2027-01-13", 1900, "P정산 S-B1", "SP-B")
    const tac = tx("2027-01-13", 7000)
    const r = reconcile({
      statements: [a, b, c],
      txns: [tb, tac],
      links: [],
      today,
    })
    expect(r.find((x) => x.caseKey === sk(a))).toMatchObject({
      status: "matched",
      matchKind: "batch",
      refs: [
        { accountId: P, settleId: "SP-A" },
        { accountId: P, settleId: "SP-C" },
      ],
      txnIds: [tac.txnId],
    })
    expect(r.find((x) => x.caseKey === sk(b))).toMatchObject({
      status: "amount_diff",
      txnIds: [tb.txnId],
    })
  })

  it("T-91 묶음: 같은 크기의 답이 둘이면 묶지 않음 · 가장 작은 묶음을 고름", () => {
    const amt = (/** @type {number} */ x) => x
    const all = () => true
    expect(smallestBatch([1, 2, 3, 4], amt, 5, all)).toBeNull() // 1+4 · 2+3
    expect(smallestBatch([1, 2, 3, 4], amt, 7, all)).toEqual([3, 4])
    expect(smallestBatch([1, 2, 4, 8], amt, 13, all)).toEqual([1, 4, 8])
    expect(smallestBatch([5], amt, 5, all)).toBeNull() // 한 건은 묶음 아님
    expect(smallestBatch([1, 2, 3], amt, 3, (r) => r.length > 2)).toBeNull()
  })

  it("T-92 적요는 그 판매자 안에서만: 정산 번호가 브랜드마다 같아도 다른 브랜드 정산서를 가리키지 않음", () => {
    // 2026-12-22 DB 시험에서 드러남 — 정산서 P 번호 SP-<기간>은 브랜드마다 같음
    const b1 = st("SP-9", "2027-01-12", 1000)
    const b2 = st("SP-9", "2027-01-12", 2000, {
      accountId: "acc-p-b2",
      brandId: "b2",
      sellerNo: "S-B2",
    })
    // 두 브랜드 모두 금액 다름(정정 뒤) — 두 입금이 ⑥까지 남음
    const t1 = tx("2027-01-12", 1100, "P정산 S-B1", "SP-9")
    const t2 = tx("2027-01-12", 2100, "P정산 S-B2", "SP-9")
    const r = reconcile({
      statements: [b1, b2],
      txns: [t1, t2],
      links: [],
      today,
    })
    expect(r.find((x) => x.caseKey === sk(b1))).toMatchObject({
      status: "amount_diff",
      txnIds: [t1.txnId],
    })
    expect(r.find((x) => x.caseKey === "S:acc-p-b2:SP-9")).toMatchObject({
      status: "amount_diff",
      txnIds: [t2.txnId],
    })
    // 표기가 꼴이 아니면 적요 하나로 가리킴 → 금액이 한쪽과 같으면 그쪽과 맞음 · 어느 쪽과도 다르면 둘 다 확인 필요
    const t3 = tx("2027-01-12", 1000, "주식회사 정산대행", "SP-9")
    const r3 = reconcile({ statements: [b1, b2], txns: [t3], links: [], today })
    expect(r3.find((x) => x.caseKey === sk(b1))?.status).toBe("matched")
    const t4 = tx("2027-01-12", 1500, "주식회사 정산대행", "SP-9")
    const r4 = reconcile({ statements: [b1, b2], txns: [t4], links: [], today })
    expect(r4.map((x) => [x.caseKey, x.status, x.txnIds])).toEqual([
      ["S:acc-p-b1:SP-9", "ambiguous", [t4.txnId]],
      ["S:acc-p-b2:SP-9", "ambiguous", []],
    ])
  })

  it("T-93 같은 입력은 같은 결과 · 입력 순서를 바꿔도 같음", () => {
    const again = reconcile({
      statements: [...statements].reverse(),
      txns: [...txns].reverse(),
      links: [],
      today,
    })
    expect(again).toEqual(cases)
  })

  it("T-98 합계: 정산서 지급액 합 = 입금 합 − 차액 합(정산서가 있는 건)", () => {
    const withS = cases.filter((c) => c.refs.length)
    const expected = withS.reduce((a, c) => a + (c.expectedWon ?? 0), 0)
    const received = withS.reduce((a, c) => a + (c.receivedWon ?? 0), 0)
    const diff = withS.reduce((a, c) => a + c.diffWon, 0)
    expect(expected).toBe(statements.reduce((a, s) => a + s.payout, 0))
    expect(expected).toBe(received - diff)
  })

  it("T-96 사람 짝이 먼저: 금액이 같으면 맞음(사람) · 다르면 금액 다름(사람)", () => {
    const r = reconcile({
      statements,
      txns,
      links: [{ txnId: t10.txnId, refs: [{ accountId: P, settleId: "SP-7" }] }],
      today,
    })
    expect(r.find((c) => c.caseKey === sk(s7))).toMatchObject({
      status: "amount_diff",
      matchKind: "manual",
      txnIds: [t10.txnId],
      diffWon: 50000 - 7700,
    })
    const r2 = reconcile({
      statements: [st("SP-X", "2027-01-11", 50000)],
      txns: [t10],
      links: [{ txnId: t10.txnId, refs: [{ accountId: P, settleId: "SP-X" }] }],
      today,
    })
    expect(r2[0]).toMatchObject({ status: "matched", matchKind: "manual" })
  })
})

describe("정산서 늦음 띠(SC-11 · D-048)", () => {
  const src = (/** @type {string | null} */ at) => ({
    code: "settle-o",
    name: "정산서 O",
    mallName: "모의몰 O",
    at,
  })
  it("받지 못한 날 수 = 오늘 − 마지막으로 받은 한국 날짜 · STALE_DAYS부터 띠 · 한 번도 받지 않은 곳은 뺌", () => {
    expect(STALE_DAYS).toBe(2)
    const today = "2026-12-22"
    // 한국 12-20 23:59 → 2일째(띠) · 12-21 00:00 → 1일째(띠 없음) — UTC 날짜가 아니라 한국 날짜
    expect(staleSources([src("2026-12-20T14:59:00Z")], today)).toEqual([
      { ...src("2026-12-20T14:59:00Z"), days: 2 },
    ])
    expect(staleSources([src("2026-12-20T15:00:00Z")], today)).toEqual([])
    expect(staleSources([src("2026-12-19T02:10:00Z")], today)[0]?.days).toBe(3)
    expect(staleSources([src(null), src("not a time")], today)).toEqual([])
  })
})
