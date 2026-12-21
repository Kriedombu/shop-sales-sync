// 모의 정산서 · 모의은행 K의 기본 데이터(뒤 순서 13 · 결정 D-047) — (고객사, 브랜드, 곳, 기간)을 씨앗으로 늘 같게 만든다.
// 정산서 줄 = 그 판매 계정의 그 기간 주문의 **기본 금액**(정산 때 금액 — 뒤에 바뀐 주문 금액은 정산서에 들지 않음).
// 은행 입금 = 기본 정산서마다 지급일에 지급액 한 줄 + 정산과 무관한 거래. 사고가 만든 바뀜(mock.change)은 이 위에 얹는다.
// 이 파일은 DB를 모른다(순수 함수 — data.mjs와 같은 규칙).
import { addBiz, nextBiz } from "../recon/bizday.mjs"
import { applyChanges, baseItems, windowStart } from "./data.mjs"
import {
  BANK_OPENING_WON,
  DATA_DAYS,
  DEDUCTION,
  RECON_SOURCES,
  sourceOf,
} from "./sources.mjs"
import {
  addDays,
  dayIndex,
  daysIn,
  intIn,
  isoKst,
  kstDay,
  kstStart,
  rng,
} from "./util.mjs"

/**
 * @typedef {import("./data.mjs").Item} Item
 * @typedef {import("./data.mjs").Change} Change
 * @typedef {{ settle_id: string, period_from: string, period_to: string, issued_on: string, pay_date: string,
 *   gross: number, fee: number, deduction: number, payout: number, lines: { order_id: string, amount: number }[],
 *   rev?: number, updated_at?: string, updated_ms?: number }} Statement
 * @typedef {{ txn_id: number, posted_at: string, amount: number, counterparty: string, memo: string }} Txn
 */

const compact = (/** @type {string} */ day) => day.replaceAll("-", "").slice(2)

// 영업일은 대조와 같은 표(lib/recon/bizday.mjs — 토 · 일 · 공휴일)

// ── 정산서 ──

/** 판매 곳의 주문 한 건 → 정산서 줄(우리 수집기가 남기는 외부 ID · 금액과 같은 꼴). 취소 주문은 정산서에 없음 */
export function orderLine(/** @type {string} */ mall, /** @type {Item} */ x) {
  switch (mall) {
    case "mall-p":
      return x.status === "cancelled"
        ? null
        : { order_id: String(x.order_no), amount: Number(x.amount) }
    case "mall-c": {
      // 소수 문자열 → 원 정수 · 0.5 올림(README N3)
      const m = /^(\d+)\.(\d{2})$/.exec(String(x.amount))
      const won = m ? Number(m[1]) + (Number(m[2]) >= 50 ? 1 : 0) : 0
      return { order_id: String(x.id), amount: won }
    }
    case "mall-o":
      return {
        order_id: String(x.settle_no),
        amount: Number(x.supply) + Number(x.vat),
      }
    case "mall-l":
      return {
        order_id: String(x.id),
        amount: Number(x.total_price) - Number(x.discount),
      }
    default:
      return null
  }
}

/**
 * 정산 기간들: 데이터 첫날 뒤에 시작하고 오늘까지 발행된(기간 끝 다음 날) 것
 * @param {"daily" | "weekly" | "semimonthly"} cycle
 * @param {string} first 데이터 첫날
 * @param {string} today
 * @returns {{ from: string, to: string }[]}
 */
export function periodsOf(cycle, first, today) {
  /** @type {{ from: string, to: string }[]} */
  const out = []
  if (cycle === "daily")
    for (const d of daysIn(first, addDays(today, -1)))
      out.push({ from: d, to: d })
  else if (cycle === "weekly") {
    // 월요일부터 일요일
    const w = new Date(`${first}T00:00:00Z`).getUTCDay()
    let mon = addDays(first, (8 - w) % 7)
    for (; addDays(mon, 7) <= today; mon = addDays(mon, 7))
      out.push({ from: mon, to: addDays(mon, 6) })
  } else {
    // 1 – 15일 · 16일 – 말일
    let m = `${first.slice(0, 7)}-01`
    for (; m <= today; m = nextMonth(m)) {
      const end = addDays(nextMonth(m), -1)
      for (const p of [
        { from: m, to: `${m.slice(0, 7)}-15` },
        { from: `${m.slice(0, 7)}-16`, to: end },
      ])
        if (p.from >= first && addDays(p.to, 1) <= today) out.push(p)
    }
  }
  return out
}

/** 다음 달 1일(YYYY-MM-01) — 그달 28일에 4일을 더하면 늘 다음 달 */
const nextMonth = (/** @type {string} */ m) =>
  `${addDays(`${m.slice(0, 7)}-28`, 4).slice(0, 7)}-01`

/**
 * 지급 예정일: P 정산일 +2영업일 · O 정산일 +1영업일 · C 다음 주 수요일 · L 1 – 15일 → 그달 25일 · 16일 – 말일 → 다음 달 10일.
 * 주말이면 다음 영업일
 * @param {string} code 정산서 곳
 * @param {{ from: string, to: string }} p
 */
export function payDateOf(code, p) {
  switch (code) {
    case "settle-p":
      return addBiz(p.to, 2)
    case "settle-o":
      return addBiz(p.to, 1)
    case "settle-c":
      return nextBiz(addDays(p.to, 3))
    default: {
      const first = p.from.slice(8) === "01"
      return nextBiz(
        first
          ? `${p.from.slice(0, 7)}-25`
          : `${nextMonth(p.from).slice(0, 7)}-10`,
      )
    }
  }
}

/** 정산서 발행 시각(발행일 한국 09:00) */
export const issuedMs = (/** @type {string} */ issuedOn) =>
  kstStart(issuedOn) + 9 * 3600_000

/**
 * 판 정보 칸(곳의 꼴 — P rev · C updated_at · O 없음 · L updated_ms)
 * @param {string} code
 * @param {number} ms 바뀐 시각
 * @param {number} rev
 */
export function revisionFields(code, ms, rev) {
  if (code === "settle-p") return { rev }
  if (code === "settle-c") return { updated_at: new Date(ms).toISOString() }
  if (code === "settle-l") return { updated_ms: ms }
  return {}
}

/**
 * 계정 하나의 기본 정산서(발행일 오름차순 · 같으면 번호 순)
 * @param {string} code 정산서 곳
 * @param {string} tenant
 * @param {string} brand
 * @param {number} now
 * @returns {Statement[]}
 */
export function baseStatements(code, tenant, brand, now) {
  const src = sourceOf(code)
  if (!src?.mall || !src.cycle || src.feeRate === undefined) return []
  const mall = src.mall
  const rate = src.feeRate
  const today = kstDay(now)
  const first = windowStart(now, DATA_DAYS)
  return periodsOf(src.cycle, first, today).map((p) => {
    const lines = daysIn(p.from, p.to).flatMap((d) =>
      baseItems(mall, tenant, brand, d, now)
        .map((x) => orderLine(mall, x))
        .filter((x) => x !== null),
    )
    const gross = lines.reduce((a, l) => a + l.amount, 0)
    const r = rng(`${tenant}|${brand}|${code}|${p.from}|statement`)
    const fee = Math.round(gross * rate)
    const deduction =
      r() < DEDUCTION.rate
        ? intIn(r, DEDUCTION.min / 1000, DEDUCTION.max / 1000) * 1000
        : 0
    const issued = addDays(p.to, 1)
    return {
      settle_id: `S${src.letter}-${compact(p.from)}`,
      period_from: p.from,
      period_to: p.to,
      issued_on: issued,
      pay_date: payDateOf(code, p),
      gross,
      fee,
      deduction,
      payout: gross - fee - deduction,
      lines,
      ...revisionFields(code, issuedMs(issued), 1),
    }
  })
}

/**
 * 계정 하나의 정산서(기본 + 바뀜 — 바뀜의 day = 발행일)
 * @param {string} code
 * @param {string} tenant
 * @param {string} brand
 * @param {Map<string, Change[]>} changes
 * @param {number} now
 * @returns {Statement[]}
 */
export function statementsOf(code, tenant, brand, changes, now) {
  /** @type {Map<string, Statement[]>} */
  const byDay = new Map()
  for (const s of baseStatements(code, tenant, brand, now)) {
    const list = byDay.get(s.issued_on) ?? []
    list.push(s)
    byDay.set(s.issued_on, list)
  }
  const days = new Set([...byDay.keys(), ...changes.keys()])
  const today = kstDay(now)
  /** @type {Statement[]} */
  const out = []
  for (const d of [...days].sort()) {
    if (d > today) continue
    const { items } = applyChanges(
      code,
      /** @type {Item[]} */ (byDay.get(d) ?? []),
      changes.get(d) ?? [],
    )
    out.push(.../** @type {Statement[]} */ (/** @type {unknown} */ (items)))
  }
  return out.sort(
    (a, b) =>
      (a.issued_on < b.issued_on ? -1 : a.issued_on > b.issued_on ? 1 : 0) ||
      (a.settle_id < b.settle_id ? -1 : a.settle_id > b.settle_id ? 1 : 0),
  )
}

/**
 * 정산서 정정(사고 F21): 공제를 판매액의 1 – 5%(100원 단위) 늘려 지급액을 줄이고 판 정보를 올림(O는 같은 번호 새 내용)
 * @param {string} code
 * @param {Statement} s
 * @param {number} now
 * @param {() => number} r
 * @returns {Statement}
 */
export function reviseStatement(code, s, now, r) {
  const add = Math.max(
    100,
    Math.round((s.gross * (0.01 + r() * 0.04)) / 100) * 100,
  )
  const deduction = s.deduction + add
  return {
    ...s,
    deduction,
    payout: s.gross - s.fee - deduction,
    ...revisionFields(code, now, Number(s.rev ?? 1) + 1),
  }
}

// ── 은행 ──

/** 입금자 표기: `<곳 글자>정산 <판매자 번호>` — 판매자 번호는 브랜드마다(시드 brand.seller_no와 같은 꼴) */
export const sellerNo = (/** @type {string} */ brand) =>
  `S-${brand.toUpperCase()}`
export const depositLabel = (
  /** @type {string} */ code,
  /** @type {string} */ brand,
) => `${sourceOf(code)?.letter ?? "?"}정산 ${sellerNo(brand)}`

/** 입금 적요에 정산 번호를 찍는 곳(정산서 P · C — 대조는 적요의 번호를 표기보다 먼저 씀 · 업계 대조 권고) */
export const MEMO_REF = ["settle-p", "settle-c"]

/** 정산과 무관한 거래 꼴(카드 대금 · 이자 · 이체) */
const NOISE = /** @type {const} */ ([
  { label: "카드대금", sign: -1, lo: 300_000, hi: 3_000_000 },
  { label: "예금이자", sign: 1, lo: 100, hi: 5_000 },
  { label: "이체 출금", sign: -1, lo: 50_000, hi: 2_000_000 },
  { label: "거래처 입금", sign: 1, lo: 50_000, hi: 1_000_000 },
])

/**
 * 하루의 기본 거래(시각 순 · 거래 ID = 날 번호 × 1000 + 차례). 입금은 지급일 10:00 – 15:59(한국)
 * @param {string} tenant
 * @param {string} day
 * @param {Map<string, Statement[]>} byPay 지급일 → 기본 정산서(계정 표시 포함)
 * @returns {Txn[]}
 */
function baseTxns(tenant, day, byPay) {
  /** @type {{ ms: number, key: string, amount: number, counterparty: string, memo: string }[]} */
  const list = []
  for (const s of byPay.get(day) ?? []) {
    const x = /** @type {Statement & { _code: string, _brand: string }} */ (s)
    const r = rng(`${tenant}|${x._brand}|${x._code}|${x.settle_id}|deposit`)
    list.push({
      ms: kstStart(day) + (10 * 3600 + intIn(r, 0, 6 * 3600 - 1)) * 1000,
      key: `${x._code}|${x._brand}|${x.settle_id}`,
      amount: x.payout,
      counterparty: depositLabel(x._code, x._brand),
      memo: MEMO_REF.includes(x._code) ? x.settle_id : "",
    })
  }
  const r = rng(`${tenant}|bank-k|${day}|noise`)
  const n = intIn(r, 0, 3)
  for (let k = 0; k < n; k++) {
    const t = NOISE[intIn(r, 0, NOISE.length - 1)]
    const won = intIn(r, t.lo / 100, t.hi / 100) * 100
    list.push({
      ms: kstStart(day) + intIn(r, 0, 86399) * 1000,
      key: `noise|${k}`,
      amount: t.sign * won,
      counterparty: t.label,
      memo: "",
    })
  }
  list.sort((a, b) => a.ms - b.ms || (a.key < b.key ? -1 : 1))
  return list.map((x, i) => ({
    txn_id: dayIndex(day) * 1000 + i + 1,
    posted_at: isoKst(x.ms),
    amount: x.amount,
    counterparty: x.counterparty,
    memo: x.memo,
  }))
}

/**
 * 모의은행 K의 거래 전부(데이터 첫날부터 지금까지 · 시각 · 거래 ID 순 · 잔액 포함)
 * @param {string} tenant
 * @param {{ brand: string, code: string }[]} accounts 정산서 계정(브랜드 × 정산서 곳)
 * @param {Map<string, Change[]>} changes 은행 계정의 바뀜(day = 거래일)
 * @param {number} now
 * @returns {(Txn & { balance: number })[]}
 */
export function bankTxns(tenant, accounts, changes, now) {
  const today = kstDay(now)
  const first = windowStart(now, DATA_DAYS)
  /** @type {Map<string, Statement[]>} */
  const byPay = new Map()
  for (const a of accounts)
    for (const s of baseStatements(a.code, tenant, a.brand, now)) {
      if (s.pay_date > today) continue
      const list = byPay.get(s.pay_date) ?? []
      list.push({ ...s, ...{ _code: a.code, _brand: a.brand } })
      byPay.set(s.pay_date, list)
    }
  /** @type {Txn[]} */
  const all = []
  for (const day of daysIn(first, today)) {
    const { items } = applyChanges(
      "bank-k",
      /** @type {Item[]} */ (
        /** @type {unknown} */ (baseTxns(tenant, day, byPay))
      ),
      changes.get(day) ?? [],
    )
    for (const x of /** @type {Txn[]} */ (/** @type {unknown} */ (items)))
      if (Date.parse(x.posted_at) <= now) all.push(x)
  }
  all.sort(
    (a, b) =>
      Date.parse(a.posted_at) - Date.parse(b.posted_at) || a.txn_id - b.txn_id,
  )
  let balance =
    BANK_OPENING_WON + intIn(rng(`${tenant}|bank-k|opening`), 0, 9999) * 1000
  return all.map((x) => {
    balance += x.amount
    return { ...x, balance }
  })
}

/** 정산서 곳 코드들 */
export const SETTLE_CODES = RECON_SOURCES.filter(
  (s) => s.kind === "settlement",
).map((s) => s.code)
