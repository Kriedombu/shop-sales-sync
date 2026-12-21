// 시험 연결(testConnection · 다시 연결 — 먼저 순서 8 · E38): 곳마다 자격 증명이 맞는지만 모의 서버에 한 번 묻는다.
// 트랜잭션 밖에서 부르고 아무것도 저장하지 않는다. 데이터를 넣지 않고 토큰을 바꾸지 않는 주소를 쓴다
// (매체 G는 갱신 토큰을 쓰면 회전돼 저장된 토큰이 죽으므로 토큰 조회 주소 — RFC 7662)
import { createHmac } from "node:crypto"
import { CollectError } from "./errors.mjs"
import { send } from "./http.mjs"
import { kstDay } from "./time.mjs"

/**
 * @typedef {{ clientId: string, secret: string, refreshToken?: string | null }} Cred
 * @typedef {{ ok: true } | { ok: false, error: "auth" | "unreachable" }} ProbeResult
 */

const form = (/** @type {Record<string, string>} */ o) => ({
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(o).toString(),
})
const basic = (/** @type {Cred} */ c) =>
  `Basic ${Buffer.from(`${c.clientId}:${c.secret}`).toString("base64")}`

/** 판매 곳 O · 정산서 O — HMAC 서명(오늘 하루 · 한 줄) */
function signedO(
  /** @type {string} */ path,
  /** @type {Cred} */ c,
  /** @type {number} */ now,
) {
  const day = kstDay(now)
  const query = new URLSearchParams({
    date_from: day,
    date_to: day,
    offset: "0",
    limit: "1",
  }).toString()
  const ts = Math.floor(now / 1000)
  const sig = createHmac("sha256", c.secret)
    .update(`${ts}\nGET\n${path}\n${query}`)
    .digest("hex")
  return {
    path: `${path}?${query}`,
    init: {
      headers: {
        "X-Mo-Key": c.clientId,
        "X-Mo-Timestamp": String(ts),
        "X-Mo-Signature": sig,
      },
    },
  }
}

/** @type {Record<string, (c: Cred, now: number) => { path: string, init?: RequestInit, active?: boolean }>} */
const REQUESTS = {
  "mall-p": (c) => ({
    path: "/mock/mall-p/oauth/token",
    init: form({
      grant_type: "client_credentials",
      client_id: c.clientId,
      client_secret: c.secret,
    }),
  }),
  "mall-c": (c, now) => ({
    path: `/mock/mall-c/api/sales?${new URLSearchParams({
      since: new Date(now - 60_000).toISOString(),
      until: new Date(now).toISOString(),
      limit: "1",
    })}`,
    init: { headers: { "X-Api-Key": `${c.clientId}.${c.secret}` } },
  }),
  "mall-o": (c, now) => signedO("/mock/mall-o/settlements", c, now),
  "mall-l": (c) => ({
    path: "/mock/mall-l/v2/session",
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login: c.clientId, password: c.secret }),
    },
  }),
  "ad-g": (c) => ({
    path: "/mock/ad-g/oauth/introspect",
    init: {
      method: "POST",
      headers: {
        Authorization: basic(c),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ token: c.refreshToken ?? "" }).toString(),
    },
    active: true,
  }),
  "ad-m": (c) => ({
    path: "/mock/ad-m/v1/token",
    init: { method: "POST", headers: { Authorization: basic(c) } },
  }),
  // 뒤 순서 13 — 정산서 · 은행(다시 연결 · 통장 연결). 정산서는 같은 판매 곳의 인증 꼴 그대로(lib/collect/recon-sources.mjs)
  "settle-p": (c) => ({
    path: "/mock/settle-p/oauth/token",
    init: form({
      grant_type: "client_credentials",
      client_id: c.clientId,
      client_secret: c.secret,
    }),
  }),
  "settle-c": (c, now) => ({
    path: `/mock/settle-c/api/statements?${new URLSearchParams({
      since: new Date(now - 60_000).toISOString(),
      until: new Date(now).toISOString(),
      limit: "1",
    })}`,
    init: { headers: { "X-Api-Key": `${c.clientId}.${c.secret}` } },
  }),
  "settle-o": (c, now) => signedO("/mock/settle-o/statements", c, now),
  "settle-l": (c) => ({
    path: "/mock/settle-l/v2/session",
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login: c.clientId, password: c.secret }),
    },
  }),
  // 계좌 목록 — 거래를 읽지 않아 사고를 터뜨리지 않음
  "bank-k": (c) => ({
    path: "/mock/bank-k/v1/accounts",
    init: { headers: { Authorization: basic(c) } },
  }),
}

/** 시험 연결을 할 수 있는 곳(API 곳) */
export const PROBE_SOURCES = Object.keys(REQUESTS)

/**
 * 요청 하나를 보내고 결과를 시험 연결 꼴로(본문도 돌려줌)
 * @param {import("./http.mjs").HttpCtx} http
 * @param {{ path: string, init?: RequestInit, active?: boolean }} req
 * @returns {Promise<{ ok: true, body: unknown } | { ok: false, error: "auth" | "unreachable" }>}
 */
async function call(http, req) {
  try {
    const r = await send(http, null, () => ({ path: req.path, init: req.init }))
    // 401: invalid_client · invalid_key · bad_signature · 로그인 실패(E38)
    if (r.status === 401 || r.status === 403)
      return { ok: false, error: "auth" }
    if (r.status !== 200) return { ok: false, error: "unreachable" }
    if (req.active) {
      const b = /** @type {any} */ (r.body)
      if (b?.active !== true) return { ok: false, error: "auth" }
    }
    return { ok: true, body: r.body }
  } catch (e) {
    // send()는 인증 없는 요청의 401을 auth_invalid로 던진다 — 자격이 틀림(E38) · 그 밖(5xx · 타임아웃 · 연결)은 닿지 않음
    if (e instanceof CollectError)
      return {
        ok: false,
        error:
          e.type === "auth_invalid" || e.type === "auth_expired"
            ? "auth"
            : "unreachable",
      }
    throw e
  }
}

/**
 * @param {import("./http.mjs").HttpCtx} http
 * @param {string} source
 * @param {Cred} cred
 * @returns {Promise<ProbeResult>}
 */
export async function probe(http, source, cred, now = Date.now()) {
  const make = REQUESTS[source]
  if (!make) throw new Error(`시험 연결이 없는 곳 ${source}`)
  const r = await call(http, make(cred, now))
  return r.ok ? { ok: true } : r
}

/**
 * 모의은행 K 빠른조회의 계좌 목록(통장 연결 SC-6.7) — 자격이 틀리면 auth · 꼴이 틀리면 unreachable
 * @param {import("./http.mjs").HttpCtx} http
 * @param {Cred} cred
 * @returns {Promise<{ ok: true, items: { id: string, nickname: string, masked: string }[] } | { ok: false, error: "auth" | "unreachable" }>}
 */
export async function bankAccountList(http, cred) {
  const r = await call(http, REQUESTS["bank-k"](cred, Date.now()))
  if (!r.ok) return r
  const items = /** @type {any} */ (r.body)?.items
  if (!Array.isArray(items)) return { ok: false, error: "unreachable" }
  const out = []
  for (const x of items) {
    if (
      typeof x?.account_id !== "string" ||
      typeof x?.nickname !== "string" ||
      typeof x?.masked !== "string"
    )
      return { ok: false, error: "unreachable" }
    out.push({ id: x.account_id, nickname: x.nickname, masked: x.masked })
  }
  return { ok: true, items: out }
}
