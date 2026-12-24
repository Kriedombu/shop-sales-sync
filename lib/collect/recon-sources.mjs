// 은행 · 정산서 수집기(뒤 순서 13 · docs/spec/api.md 「은행 · 정산서」 · 결정 D-047) — 모의 서버를 HTTP로만 부른다.
// 정산서는 그 판매 곳과 같은 인증 · 쪽 나눔 · 판 정보 꼴. 원본 한 줄 = 정산서 한 장(business_day = 지급 예정일 · amount_won = 지급액)
// 또는 은행 거래 한 줄(business_day = 거래일 · amount_won = 거래 금액 — 출금은 음수). 묶음 줄은 없음(7단계 집계에 들지 않음)
import { createHmac } from "node:crypto"
import { send, tokenReply, tokenRequest } from "./http.mjs"
import {
  arr,
  bad,
  bearer,
  day,
  form,
  int,
  iso,
  lastDay,
  obj,
  str,
  tokenAuth,
} from "./sources.mjs"
import { addDays, doneDay, doneUntil, kstDay } from "./time.mjs"

/**
 * @typedef {import("./sources.mjs").Adapter} Adapter
 * @typedef {import("./queue.mjs").RawRow} RawRow
 */

/**
 * 정산서 한 장 → 원본 줄. 지급액 = 판매액 − 수수료 − 공제가 아니면 응답 검사 실패(E24)
 * @param {unknown} v
 * @param {{ revision?: number | null, revised_at?: string | null }} rev
 * @returns {RawRow}
 */
export function statementRow(v, rev) {
  const x = obj(v)
  const gross = int(x.gross)
  const fee = int(x.fee)
  const deduction = int(x.deduction)
  const payout = int(x.payout)
  if (payout !== gross - fee - deduction) throw bad()
  const lines = arr(x.lines).map((l) => {
    const o = obj(l)
    return { order_id: str(o.order_id), amount: int(o.amount) }
  })
  return {
    external_id: str(x.settle_id),
    revision: rev.revision ?? null,
    revised_at: rev.revised_at ?? null,
    settled_on: null,
    occurred_at: null,
    business_day: day(x.pay_date),
    amount_won: payout,
    metrics: {
      record: "statement",
      period_from: day(x.period_from),
      period_to: day(x.period_to),
      issued_on: day(x.issued_on),
      gross,
      fee,
      deduction,
      line_count: lines.length,
    },
    groups: [],
    body: x,
  }
}

const watermark =
  (/** @type {string} */ key) =>
  (/** @type {Record<string, unknown>} */ cur, /** @type {number} */ now) => ({
    last_success_at: new Date(now).toISOString(),
    // 끝난 날까지만(lib/collect/time.mjs doneDay · doneUntil) — 날짜 꼴과 시각 꼴(until)이 섞여 있음
    last_window_to: /^\d{4}-\d{2}-\d{2}$/.test(String(cur[key]))
      ? doneDay(cur[key], kstDay(now))
      : doneUntil(cur[key], now),
  })

/** @type {Adapter} 정산서 P — OAuth · 쪽 번호(50) · 발행일 [from, to] · rev */
const settleP = {
  auth: (db, http, a) =>
    tokenAuth(db, a, async () => {
      const b = tokenReply(
        await tokenRequest(
          http,
          "/mock/settle-p/oauth/token",
          form({
            grant_type: "client_credentials",
            client_id: a.client_id,
            client_secret: a.secret,
          }),
        ),
      )
      return {
        token: str(b.access_token),
        expiresAt: new Date(Date.now() + int(b.expires_in) * 1000),
      }
    }),
  start: (job) => ({
    from: kstDay(job.window_from.getTime()),
    to: lastDay(job.window_to),
    page: 1,
  }),
  async page(c, cur) {
    const q = new URLSearchParams({
      from: String(cur.from),
      to: String(cur.to),
      page: String(cur.page),
      size: "50",
    })
    const r = await send(c.http, c.auth, (t) => ({
      path: `/mock/settle-p/v1/statements?${q}`,
      init: bearer(t),
    }))
    if (r.status !== 200) throw bad()
    const b = obj(r.body)
    const items = arr(b.items)
    const size = int(b.size)
    const total = int(b.total)
    const rows = items.map((v) =>
      statementRow(v, { revision: int(obj(v).rev) }),
    )
    const page = Number(cur.page)
    const last = items.length < size || page * size >= total
    return {
      rows,
      ids: rows.map((x) => x.external_id),
      next: last ? null : { ...cur, page: page + 1 },
      notes: [],
    }
  },
  watermark: watermark("to"),
  resume: (cur) =>
    Number(cur.page) > 1 ? { ...cur, page: Number(cur.page) - 1 } : cur,
}

/** @type {Adapter} 정산서 C — API 키 · 불투명 커서 · updated_at [since, until) */
const settleC = {
  auth: () => null,
  start: (job) => ({
    since: job.window_from.toISOString(),
    until: job.window_to.toISOString(),
    cur: null,
  }),
  async page(c, cur) {
    const q = cur.cur
      ? new URLSearchParams({ cursor: String(cur.cur), limit: "100" })
      : new URLSearchParams({
          since: String(cur.since),
          until: String(cur.until),
          limit: "100",
        })
    const r = await send(c.http, null, () => ({
      path: `/mock/settle-c/api/statements?${q}`,
      init: {
        headers: { "X-Api-Key": `${c.account.client_id}.${c.account.secret}` },
      },
    }))
    if (r.status !== 200) throw bad()
    const b = obj(r.body)
    const rows = arr(b.data).map((v) =>
      statementRow(v, {
        revised_at: new Date(iso(obj(v).updated_at)).toISOString(),
      }),
    )
    return {
      rows,
      ids: rows.map((x) => x.external_id),
      next: b.next_cursor ? { ...cur, cur: str(b.next_cursor) } : null,
      notes: [],
    }
  },
  watermark: watermark("until"),
}

/** @type {Adapter} 정산서 O — HMAC 서명 · 오프셋(100) · 발행일 [from, to] · 판 정보 없음 */
const settleO = {
  auth: () => null,
  start: (job) => ({
    from: kstDay(job.window_from.getTime()),
    to: lastDay(job.window_to),
    offset: 0,
  }),
  async page(c, cur) {
    const path = "/mock/settle-o/statements"
    const query = new URLSearchParams({
      date_from: String(cur.from),
      date_to: String(cur.to),
      offset: String(cur.offset),
      limit: "100",
    }).toString()
    const r = await send(c.http, null, () => {
      const ts = Math.floor(Date.now() / 1000)
      const sig = createHmac("sha256", c.account.secret)
        .update(`${ts}\nGET\n${path}\n${query}`)
        .digest("hex")
      return {
        path: `${path}?${query}`,
        init: {
          headers: {
            "X-Mo-Key": c.account.client_id,
            "X-Mo-Timestamp": String(ts),
            "X-Mo-Signature": sig,
          },
        },
      }
    })
    if (r.status !== 200) throw bad()
    const b = obj(r.body)
    const total = int(b.total)
    const rows = arr(b.rows).map((v) => statementRow(v, {}))
    const offset = Number(cur.offset)
    return {
      rows,
      ids: rows.map((x) => x.external_id),
      next: offset + 100 >= total ? null : { ...cur, offset: offset + 100 },
      notes: [],
    }
  },
  watermark: watermark("to"),
}

/** @type {Adapter} 정산서 L — 로그인 세션 · Link rel=next · updated_since(기간 처음부터) · updated_ms */
const settleL = {
  auth: (db, http, a) =>
    tokenAuth(db, a, async () => {
      const r = await tokenRequest(http, "/mock/settle-l/v2/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: a.client_id, password: a.secret }),
      })
      const b = tokenReply(r)
      return { token: str(b.token), expiresAt: new Date(iso(b.expires_at)) }
    }),
  start: (job) => ({ since: job.window_from.getTime(), key: null }),
  async page(c, cur) {
    const q = new URLSearchParams({
      updated_since: String(cur.since),
      per_page: "100",
    })
    if (cur.key) q.set("page_key", String(cur.key))
    const r = await send(c.http, c.auth, (t) => ({
      path: `/mock/settle-l/v2/statements?${q}`,
      init: bearer(t),
    }))
    if (r.status !== 200) throw bad()
    const rows = arr(r.body).map((v) =>
      statementRow(v, {
        revised_at: new Date(int(obj(v).updated_ms)).toISOString(),
      }),
    )
    const m = /<([^>]+)>;\s*rel="next"/.exec(r.headers.get("link") ?? "")
    /** @type {string | null} */
    let key = null
    if (m) {
      try {
        key = new URL(m[1]).searchParams.get("page_key")
      } catch {
        throw bad()
      }
      if (!key) throw bad()
    }
    return {
      rows,
      ids: rows.map((x) => x.external_id),
      next: key ? { ...cur, key } : null,
      notes: [],
    }
  },
  watermark: (cur, now) => ({
    last_success_at: new Date(now).toISOString(),
    last_since: cur.since,
    // 기간 끝 없이 받는 곳 — 받은 날의 앞날까지 다 받음
    last_window_to: addDays(kstDay(now), -1),
  }),
}

/** @type {Adapter} 모의은행 K — Basic 인증 · 거래일 [from, to] · 거래 ID 커서(200) · 거래는 바뀌지 않음 */
const bankK = {
  auth: () => null,
  start: (job) => ({
    from: kstDay(job.window_from.getTime()),
    to: lastDay(job.window_to),
    after: 0,
  }),
  async page(c, cur) {
    const q = new URLSearchParams({
      from: String(cur.from),
      to: String(cur.to),
      after_id: String(cur.after),
      limit: "200",
    })
    const basic = Buffer.from(
      `${c.account.client_id}:${c.account.secret}`,
    ).toString("base64")
    const r = await send(c.http, null, () => ({
      path: `/mock/bank-k/v1/transactions?${q}`,
      init: { headers: { Authorization: `Basic ${basic}` } },
    }))
    if (r.status !== 200) throw bad()
    const b = obj(r.body)
    if (typeof b.has_more !== "boolean") throw bad()
    let after = Number(cur.after)
    /** @type {RawRow[]} */
    const rows = arr(b.items).map((v) => {
      const x = obj(v)
      const id = int(x.txn_id)
      if (id <= after) throw bad()
      after = id
      const at = iso(x.posted_at)
      if (!/\+09:00$/.test(x.posted_at)) throw bad()
      if (typeof x.memo !== "string") throw bad()
      return {
        external_id: String(id),
        revision: null,
        revised_at: null,
        settled_on: null,
        occurred_at: new Date(at).toISOString(),
        business_day: String(x.posted_at).slice(0, 10),
        amount_won: int(x.amount),
        metrics: {
          record: "txn",
          counterparty: str(x.counterparty),
          memo: x.memo,
          balance: int(x.balance),
        },
        groups: [],
        body: x,
      }
    })
    return {
      rows,
      ids: rows.map((x) => x.external_id),
      next: b.has_more ? { ...cur, after } : null,
      notes: [],
    }
  },
  watermark: watermark("to"),
}

/** @type {Record<string, Adapter>} */
export const RECON_ADAPTERS = {
  "bank-k": bankK,
  "settle-p": settleP,
  "settle-c": settleC,
  "settle-o": settleO,
  "settle-l": settleL,
}
