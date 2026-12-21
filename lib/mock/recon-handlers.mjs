// 모의 정산서 넷 · 모의은행 K의 요청 처리(뒤 순서 13 · docs/spec/api.md 「은행 · 정산서」 · 「사고 손잡이」 F15 – F21).
// 정산서는 그 판매 곳의 인증 · 쪽 나눔 · 판 정보 꼴을 따른다(P OAuth · 쪽 번호 · rev / C API 키 · 커서 · updated_at /
// O HMAC · 오프셋 · 판 없음 / L 세션 토큰 · Link · updated_ms). 은행은 Basic 인증 · 거래 ID 커서.
// 판매 · 광고 곳의 일반 사고(F01 – F14)는 여기 걸리지 않는다 — 은행 · 정산서 사고만(supports)
import { createHmac, randomInt } from "node:crypto"
import { addBiz, nextBiz } from "../recon/bizday.mjs"
import {
  armed,
  authBearer,
  bearerErrors,
  byStr,
  intParam,
  lErrors,
  pre,
  ttl,
} from "./handlers.mjs"
import {
  MEMO_REF,
  SETTLE_CODES,
  bankTxns,
  depositLabel,
  issuedMs,
  revisionFields,
  reviseStatement,
  statementsOf,
} from "./recon-data.mjs"
import { ADJUST_GROSS, BANK_ACCOUNT_LIST, sourceOf } from "./sources.mjs"
import {
  accountsOf,
  addChanges,
  changesOf,
  dbFor,
  fire,
  hmacSecret,
  issueToken,
  parseClientId,
  verifySecret,
} from "./store.mjs"
import {
  addDays,
  dayIndex,
  intIn,
  isDay,
  isoKst,
  json,
  kstDay,
  kstStart,
  reject,
  rng,
  sameBytes,
} from "./util.mjs"

/** @typedef {import("./store.mjs").Db} Db */
/** @typedef {import("./recon-data.mjs").Statement} Statement */
/** @typedef {import("./data.mjs").Change} Change */
/** @typedef {Map<string, import("./store.mjs").FaultRow>} FaultMap */

const compact = (/** @type {string} */ day) => day.replaceAll("-", "").slice(2)
const byId = (/** @type {Statement} */ a, /** @type {Statement} */ b) =>
  byStr(a.settle_id, b.settle_id)

// ── 사고 ──

/** 발행일 기간으로 받는 정산서 곳(정정이 예약 수집 기간 안이어야 다시 받힘) */
const BY_ISSUE = ["settle-p", "settle-o"]

/**
 * 정산서 정정(F21): 켠 뒤 다음 요청 때 그 곳의 계정마다 지급 예정일이 오늘 전인(입금을 이미 받은) 정산서 가운데 가장 최근 것
 * 하나를 정정(공제를 늘려 지급액을 줄이고 판 정보를 올림 → 받은 입금과 금액 다름). 발행일로 받는 곳(P · O)은 예약 수집 기간
 * 안(지난 7일 발행)만 — 그보다 오래된 정정은 예약이 다시 받지 않음. 바뀐 시각으로 받는 곳(C · L)은 발행일을 가리지 않음
 * (L은 발행 9일 뒤 지급이라 7일로 자르면 늘 건너뜀). 고를 정산서가 없는 계정은 건너뜀
 * @param {Db} db
 * @param {string} source
 * @param {FaultMap} on
 * @param {number} now
 */
async function maybeReviseStatement(db, source, on, now) {
  if (!armed(on, "statement_revise")) return
  if (!(await fire(db, source, "statement_revise"))) return
  const today = kstDay(now)
  const since = BY_ISSUE.includes(source) ? addDays(today, -6) : ""

  const r = rng(`statement_revise|${now}|${randomInt(1 << 30)}`)
  for (const acc of await accountsOf(db, source)) {
    const p = parseClientId(acc.client_id)
    if (!p) continue
    const list = statementsOf(
      source,
      p.tenant,
      p.brand,
      await changesOf(db, acc.client_id),
      now,
    ).filter((s) => s.pay_date < today && s.issued_on >= since)
    const s = list[list.length - 1]
    if (!s) continue
    await addChanges(db, acc.client_id, [
      {
        day: s.issued_on,
        external_id: s.settle_id,
        kind: "revise",
        item: reviseStatement(source, s, now, r),
        prev: s,
      },
    ])
  }
}

/** 은행 사고 여섯(F15 – F20) */
const BANK_FAULTS = [
  "deposit_drop",
  "deposit_short",
  "deposit_batch",
  "deposit_late",
  "deposit_double",
  "deposit_relabel",
]

/**
 * 은행 사고: 이미 보낸 거래는 바꾸지 않고(은행 거래는 바뀌지 않음 · 수집기는 사라진 건을 지우지 않음) 조정 정산서
 * (정산서 P · 첫 브랜드 · 오늘 발행 · 주문 줄 없음)와 그 입금을 사고 꼴로 새로 만든다(결정 D-047 13-C)
 *   F15 입금 빠뜨림: 예정일 4영업일 전 · 입금 없음 → 입금 없음
 *   F16 금액 다르게: 예정일 1영업일 전 · 지급액보다 0.5 – 3%(1천 원 단위) 적게 → 금액 다름
 *   F17 묶어서: 예정일 2 · 1영업일 전 정산서 둘 · 1영업일 전 합계 한 줄 → 묶음 맞음
 *   F18 늦게: 예정일 5영업일 전 · 오늘 입금 → 늦은 입금
 *   F19 두 번: 예정일 1영업일 전 · 같은 입금 두 줄 → 중복 입금
 *   F20 표기 바꿈: 예정일 4영업일 전 · 금액은 맞고 표기가 곳 꼴이 아님 → 입금 없음 · 입금은 대조 밖
 * @param {Db} db
 * @param {string} tenant
 * @param {string} bankClient
 * @param {string} fault
 * @param {number} now
 */
async function bankScenario(db, tenant, bankClient, fault, now) {
  const acc = (await accountsOf(db, "settle-p"))[0]
  const p = acc ? parseClientId(acc.client_id) : null
  if (!acc || !p) return
  const src = /** @type {import("./sources.mjs").MockSource} */ (
    sourceOf("settle-p")
  )
  const today = kstDay(now)
  const r = rng(`${fault}|${now}|${randomInt(1 << 30)}`)
  const settleChanges = await changesOf(db, acc.client_id)
  const already = (settleChanges.get(today) ?? []).filter(
    (c) => c.kind === "insert",
  ).length
  /** @type {Statement[]} */
  const made = []
  const statement = (/** @type {string} */ pay) => {
    const gross = intIn(r, ADJUST_GROSS[0] / 100, ADJUST_GROSS[1] / 100) * 100
    const fee = Math.round(gross * /** @type {number} */ (src.feeRate))
    const period = addDays(pay, -2)
    /** @type {Statement} */
    const s = {
      settle_id: `PA-${compact(today)}-${already + made.length + 1}`,
      period_from: period,
      period_to: period,
      issued_on: today,
      pay_date: pay,
      gross,
      fee,
      deduction: 0,
      payout: gross - fee,
      lines: [],
      ...revisionFields("settle-p", issuedMs(today), 1),
    }
    made.push(s)
    return s
  }
  const bankChanges = await changesOf(db, bankClient)
  /** @type {Change[]} */
  const deposits = []
  const deposit = (
    /** @type {string} */ day,
    /** @type {number} */ amount,
    /** @type {string} */ label,
    /** @type {string} */ memo,
  ) => {
    const n =
      (bankChanges.get(day) ?? []).filter((c) => c.kind === "insert").length +
      deposits.filter((c) => c.day === day).length
    const ms =
      day >= today
        ? Math.max(kstStart(today), now - 60_000 - n * 1000)
        : kstStart(day) + (11 * 3600 + n * 60) * 1000
    const txn_id = dayIndex(day) * 1000 + 900 + n + 1
    deposits.push({
      day,
      external_id: String(txn_id),
      kind: "insert",
      item: {
        txn_id,
        posted_at: isoKst(ms),
        amount,
        counterparty: label,
        memo,
      },
      prev: null,
    })
  }
  const label = depositLabel("settle-p", p.brand)
  const memoOf = (/** @type {Statement} */ s) =>
    MEMO_REF.includes("settle-p") ? s.settle_id : ""
  const base = nextBiz(today) === today ? today : addBiz(today, -1)
  switch (fault) {
    case "deposit_drop":
      statement(addBiz(base, -4))
      break
    case "deposit_short": {
      const s = statement(addBiz(base, -1))
      const cut = Math.max(
        1000,
        Math.round((s.payout * (0.005 + r() * 0.025)) / 1000) * 1000,
      )
      deposit(s.pay_date, s.payout - cut, label, memoOf(s))
      break
    }
    case "deposit_batch": {
      const a = statement(addBiz(base, -2))
      const b = statement(addBiz(base, -1))
      deposit(b.pay_date, a.payout + b.payout, label, "")
      break
    }
    case "deposit_late": {
      const s = statement(addBiz(base, -5))
      deposit(today, s.payout, label, memoOf(s))
      break
    }
    case "deposit_double": {
      const s = statement(addBiz(base, -1))
      deposit(s.pay_date, s.payout, label, memoOf(s))
      deposit(s.pay_date, s.payout, label, memoOf(s))
      break
    }
    case "deposit_relabel": {
      const s = statement(addBiz(base, -4))
      deposit(s.pay_date, s.payout, "주식회사 정산대행", "")
      break
    }
    default:
      return
  }
  await addChanges(
    db,
    acc.client_id,
    made.map((s) => ({
      day: s.issued_on,
      external_id: s.settle_id,
      kind: /** @type {const} */ ("insert"),
      item: s,
      prev: null,
    })),
  )
  await addChanges(db, bankClient, deposits)
}

/**
 * 한 계정의 정산서(바뀜 포함) — F21을 먼저 일으킴
 * @param {Db} db
 * @param {string} source
 * @param {{ tenant: string, brand: string, clientId: string }} t
 * @param {FaultMap} on
 * @param {number} now
 */
async function listStatements(db, source, t, on, now) {
  await maybeReviseStatement(db, source, on, now)
  return statementsOf(
    source,
    t.tenant,
    t.brand,
    await changesOf(db, t.clientId),
    now,
  )
}

// ── 정산서 P(모의몰 P 꼴) ──

async function settlePToken(/** @type {Request} */ req) {
  const f = new URLSearchParams(await req.text())
  if (f.get("grant_type") !== "client_credentials")
    throw reject(400, "unsupported_grant_type")
  const clientId = f.get("client_id") ?? ""
  const { db } = dbFor(clientId, "settle-p", "invalid_client")
  await pre(db, "settle-p")
  if (!(await verifySecret(db, clientId, f.get("client_secret") ?? "")))
    throw reject(401, "invalid_client")
  const t = await issueToken(db, clientId, "access", ttl("settle-p"))
  return json(200, {
    access_token: t.token,
    token_type: "bearer",
    expires_in: ttl("settle-p"),
  })
}

/** GET /mock/settle-p/v1/statements?from=&to=&page=&size= — 발행일 [from, to] · 발행일 · 번호 내림차순 */
async function settlePStatements(/** @type {Request} */ req) {
  const t = await authBearer(req, "settle-p", bearerErrors)
  const q = new URL(req.url).searchParams
  const from = q.get("from")
  const to = q.get("to")
  if (!isDay(from) || !isDay(to) || String(from) > String(to))
    throw reject(400, "invalid_request")
  const page = intParam(q, "page", 1, 1, 100000)
  const size = intParam(q, "size", 50, 1, 50)
  const items = (await listStatements(t.db, "settle-p", t, t.on, Date.now()))
    .filter((s) => s.issued_on >= String(from) && s.issued_on <= String(to))
    .sort((a, b) => byStr(b.issued_on, a.issued_on) || byId(b, a))
  return json(200, {
    page,
    size,
    total: items.length,
    items: items.slice((page - 1) * size, page * size),
  })
}

// ── 정산서 C(모의몰 C 꼴) ──

/** GET /mock/settle-c/api/statements?since=&until=&cursor=&limit= — updated_at [since, until) 오름차순 · 불투명 커서 */
async function settleCStatements(/** @type {Request} */ req) {
  const key = req.headers.get("x-api-key") ?? ""
  const dot = key.indexOf(".")
  const clientId = dot > 0 ? key.slice(0, dot) : ""
  const t = dbFor(clientId, "settle-c", "invalid_api_key")
  const on = await pre(t.db, "settle-c")
  if (!(await verifySecret(t.db, clientId, key.slice(dot + 1))))
    throw reject(401, "invalid_api_key")
  const q = new URL(req.url).searchParams
  const limit = intParam(q, "limit", 100, 1, 100)
  const cursor = q.get("cursor")
  /** @type {{ since: number, until: number, at: number, id: string }} */
  let c
  if (cursor) {
    const m = /^(\d+)\|(\d+)\|(\d+)\|([A-Z0-9-]+)$/.exec(
      Buffer.from(cursor, "base64url").toString(),
    )
    if (!m) throw reject(400, "invalid_cursor")
    c = { since: Number(m[1]), until: Number(m[2]), at: Number(m[3]), id: m[4] }
  } else {
    const since = Date.parse(q.get("since") ?? "")
    const until = Date.parse(q.get("until") ?? "")
    if (Number.isNaN(since) || Number.isNaN(until) || since >= until)
      throw reject(400, "invalid_request")
    c = { since, until, at: -1, id: "" }
  }
  const at = (/** @type {Statement} */ s) => Date.parse(String(s.updated_at))
  const rest = (
    await listStatements(t.db, "settle-c", { ...t, clientId }, on, Date.now())
  )
    .filter(
      (s) =>
        at(s) >= c.since &&
        at(s) < c.until &&
        (at(s) > c.at || (at(s) === c.at && s.settle_id > c.id)),
    )
    .sort((a, b) => at(a) - at(b) || byId(a, b))
  const page = rest.slice(0, limit)
  const last = page[page.length - 1]
  return json(200, {
    data: page,
    next_cursor:
      rest.length > limit && last
        ? Buffer.from(
            `${c.since}|${c.until}|${at(last)}|${last.settle_id}`,
          ).toString("base64url")
        : null,
  })
}

// ── 정산서 O(모의몰 O 꼴) ──

/** GET /mock/settle-o/statements?date_from=&date_to=&offset=&limit= — HMAC 서명 · 발행일 · 번호 오름차순 */
async function settleOStatements(/** @type {Request} */ req) {
  const keyId = req.headers.get("x-mo-key") ?? ""
  const t = dbFor(keyId, "settle-o", "bad_signature")
  const on = await pre(t.db, "settle-o")
  const ts = req.headers.get("x-mo-timestamp") ?? ""
  const skew = /** @type {number} */ (sourceOf("settle-o")?.skewSec)
  if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > skew)
    throw reject(401, "stale_timestamp")
  const secret = await hmacSecret(t.db, keyId)
  const url = new URL(req.url)
  const want = createHmac("sha256", secret ?? "")
    .update(`${ts}\n${req.method}\n${url.pathname}\n${url.search.slice(1)}`)
    .digest()
  const got = Buffer.from(req.headers.get("x-mo-signature") ?? "", "hex")
  if (!secret || !sameBytes(got, want)) throw reject(401, "bad_signature")
  const q = url.searchParams
  const from = q.get("date_from")
  const to = q.get("date_to")
  if (!isDay(from) || !isDay(to) || String(from) > String(to))
    throw reject(400, "invalid_request")
  const offset = intParam(q, "offset", 0, 0, 10_000_000)
  const limit = intParam(q, "limit", 100, 1, 100)
  const rows = (
    await listStatements(
      t.db,
      "settle-o",
      { ...t, clientId: keyId },
      on,
      Date.now(),
    )
  )
    .filter((s) => s.issued_on >= String(from) && s.issued_on <= String(to))
    .sort((a, b) => byStr(a.issued_on, b.issued_on) || byId(a, b))
  return json(200, {
    total: rows.length,
    offset,
    rows: rows.slice(offset, offset + limit),
  })
}

// ── 정산서 L(모의몰 L 꼴) ──

async function settleLSession(/** @type {Request} */ req) {
  /** @type {any} */
  let body
  try {
    body = await req.json()
  } catch {
    throw reject(400, "invalid_request")
  }
  const login = String(body?.login ?? "")
  const { db } = dbFor(login, "settle-l", "invalid_credentials")
  await pre(db, "settle-l")
  if (!(await verifySecret(db, login, String(body?.password ?? ""))))
    throw reject(401, "invalid_credentials")
  const t = await issueToken(db, login, "access", ttl("settle-l"))
  return json(200, {
    token: t.token,
    expires_at: /** @type {Date} */ (t.expires_at).toISOString(),
  })
}

/** GET /mock/settle-l/v2/statements?updated_since=&per_page=&page_key= — updated_ms 오름차순 · 다음 쪽은 Link 머리글 */
async function settleLStatements(/** @type {Request} */ req) {
  const t = await authBearer(req, "settle-l", lErrors)
  const url = new URL(req.url)
  const q = url.searchParams
  const sinceRaw = q.get("updated_since") ?? ""
  if (!/^\d+$/.test(sinceRaw)) throw reject(400, "invalid_request")
  const since = Number(sinceRaw)
  const per = intParam(q, "per_page", 100, 1, 100)
  const pageKey = q.get("page_key")
  /** @type {[number, string] | null} */
  let after = null
  if (pageKey) {
    const m = /^(\d+):([A-Z0-9-]+)$/.exec(
      Buffer.from(pageKey, "base64url").toString(),
    )
    if (!m) throw reject(400, "invalid_request")
    after = [Number(m[1]), m[2]]
  }
  const ms = (/** @type {Statement} */ s) => Number(s.updated_ms)
  const rest = (await listStatements(t.db, "settle-l", t, t.on, Date.now()))
    .filter(
      (s) =>
        ms(s) >= since &&
        (!after ||
          ms(s) > after[0] ||
          (ms(s) === after[0] && s.settle_id > after[1])),
    )
    .sort((a, b) => ms(a) - ms(b) || byId(a, b))
  const page = rest.slice(0, per)
  /** @type {Record<string, string>} */
  const headers = {}
  if (rest.length > per) {
    const last = rest[per - 1]
    const n = new URL(url)
    n.searchParams.set(
      "page_key",
      Buffer.from(`${ms(last)}:${last.settle_id}`).toString("base64url"),
    )
    headers.Link = `<${n.toString()}>; rel="next"`
  }
  return json(200, page, headers)
}

// ── 모의은행 K ──

/** Authorization: Basic base64(client_id:secret) */
function basic(/** @type {Request} */ req) {
  const h = req.headers.get("authorization") ?? ""
  if (!h.startsWith("Basic ")) return null
  const raw = Buffer.from(h.slice(6).trim(), "base64").toString()
  const i = raw.indexOf(":")
  return i > 0 ? { id: raw.slice(0, i), secret: raw.slice(i + 1) } : null
}

/** GET /mock/bank-k/v1/accounts — 빠른조회에 등록된 계좌(Basic 인증만 · 데이터를 바꾸지 않음 — 시험 연결 · 통장 연결이 씀) */
async function bankAccounts(/** @type {Request} */ req) {
  const cred = basic(req)
  if (!cred) throw reject(401, "unauthorized")
  const t = dbFor(cred.id, "bank-k", "unauthorized")
  await pre(t.db, "bank-k")
  if (!(await verifySecret(t.db, cred.id, cred.secret)))
    throw reject(401, "unauthorized")
  return json(200, { items: BANK_ACCOUNT_LIST })
}

/** GET /mock/bank-k/v1/transactions?from=&to=&after_id=&limit= — 거래일(한국) [from, to] · 거래 ID 오름차순 */
async function bankTransactions(/** @type {Request} */ req) {
  const cred = basic(req)
  if (!cred) throw reject(401, "unauthorized")
  const t = dbFor(cred.id, "bank-k", "unauthorized")
  const on = await pre(t.db, "bank-k")
  if (!(await verifySecret(t.db, cred.id, cred.secret)))
    throw reject(401, "unauthorized")
  const q = new URL(req.url).searchParams
  const from = q.get("from")
  const to = q.get("to")
  if (!isDay(from) || !isDay(to) || String(from) > String(to))
    throw reject(400, "invalid_request")
  const afterRaw = q.get("after_id") ?? "0"
  if (!/^\d+$/.test(afterRaw)) throw reject(400, "invalid_request")
  const afterId = Number(afterRaw)
  const limit = intParam(q, "limit", 200, 1, 200)
  const now = Date.now()
  for (const f of BANK_FAULTS)
    if (armed(on, f) && (await fire(t.db, "bank-k", f)))
      await bankScenario(t.db, t.tenant, cred.id, f, now)
  /** @type {{ brand: string, code: string }[]} */
  const accounts = []
  for (const code of SETTLE_CODES)
    for (const a of await accountsOf(t.db, code)) {
      const p = parseClientId(a.client_id)
      if (p) accounts.push({ brand: p.brand, code })
    }
  const rest = bankTxns(t.tenant, accounts, await changesOf(t.db, cred.id), now)
    .filter((x) => {
      const d = x.posted_at.slice(0, 10)
      return d >= String(from) && d <= String(to) && x.txn_id > afterId
    })
    .sort((a, b) => a.txn_id - b.txn_id)
  return json(200, {
    items: rest.slice(0, limit),
    has_more: rest.length > limit,
  })
}

export const RECON_ROUTES = {
  "POST settle-p/oauth/token": settlePToken,
  "GET settle-p/v1/statements": settlePStatements,
  "GET settle-c/api/statements": settleCStatements,
  "GET settle-o/statements": settleOStatements,
  "POST settle-l/v2/session": settleLSession,
  "GET settle-l/v2/statements": settleLStatements,
  "GET bank-k/v1/accounts": bankAccounts,
  "GET bank-k/v1/transactions": bankTransactions,
}
