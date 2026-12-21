// 매체 G · M 캠페인 예산(docs/spec/api.md 「캠페인 예산」) — 모의 서버를 HTTP로만 부른다(M15 — mock 표를 읽지 않음).
// 인증은 수집과 같은 연결 정보 · 토큰(lib/collect/sources.mjs의 어댑터 — G 회전 갱신 토큰 · M 베어러 토큰).
// - 읽기(GET): 수집과 같은 send()(5xx · 타임아웃 재시도 · 401이면 토큰 한 번 새로)
// - 바꾸기(POST): 재시도하지 않는다(사고 F14 — 「재시도하지 않음」). 401만 토큰을 새로 받아 같은 멱등 키로 한 번 더
//   (401은 매체가 요청을 처리하지 않은 답이다). 답이 있으면 그 답으로 판정하고, 답이 없으면(시간 넘김 · 연결 끊김 · 몸 없는 5xx)
//   결과 모름 — 같은 멱등 키로 다시 물으면 매체가 처음 답을 그대로 준다(E48)
import { REQUEST_TIMEOUT_MS } from "../collect/config.mjs"
import { CollectError } from "../collect/errors.mjs"
import { send } from "../collect/http.mjs"
import { ADAPTERS, loadAccount } from "../collect/sources.mjs"

/** @typedef {import("../collect/http.mjs").HttpCtx} HttpCtx */
/**
 * @typedef {{ kind: "done", before: number, after: number, mediaRequestId: string | null }
 *   | { kind: "failed", errorType: "budget_changed" | "media_error", status: number, error: string }
 *   | { kind: "unknown", error: string }} ChangeOutcome
 */

/** 서버 환경 변수의 모의 서버 주소로 HTTP 틀(화면 입력으로 바꾸지 못함) */
export function mediaHttp() {
  const baseUrl = process.env.MOCK_BASE_URL
  if (!baseUrl) throw new Error("MOCK_BASE_URL이 없음")
  return {
    baseUrl,
    timeoutMs: REQUEST_TIMEOUT_MS,
    remainingMs: () => 30_000,
    sleep: (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)),
  }
}

const UNIT = { "ad-g": 1_000_000, "ad-m": 1 }
const budgetPath = (/** @type {string} */ source, /** @type {string} */ c) =>
  source === "ad-g"
    ? `/mock/ad-g/campaigns/${encodeURIComponent(c)}/budget`
    : `/mock/ad-m/v1/campaigns/${encodeURIComponent(c)}/budget`

/**
 * 계정의 인증(수집과 같은 토큰 · 같은 갱신 규칙)
 * @param {import("@prisma/client").PrismaClient} db
 * @param {HttpCtx} http
 * @param {string} accountId
 */
async function authOf(db, http, accountId) {
  const a = await loadAccount(db, accountId)
  const adapter = ADAPTERS[a.source_code]
  const unit = UNIT[/** @type {keyof typeof UNIT} */ (a.source_code)]
  if (!adapter || !unit) throw new Error(`예산이 없는 곳 ${a.source_code}`)
  const auth = adapter.auth(db, http, a)
  if (!auth) throw new Error(`인증이 없는 곳 ${a.source_code}`)
  return { source: a.source_code, unit, auth }
}

/**
 * 지금 일 예산(원). 캠페인이 그 계정에 없으면 null(매체 404 — 있는지 알리지 않음)
 * @param {import("@prisma/client").PrismaClient} db
 * @param {HttpCtx} http
 * @param {string} accountId
 * @param {string} campaign
 * @returns {Promise<number | null>}
 */
export async function readBudget(db, http, accountId, campaign) {
  const { source, unit, auth } = await authOf(db, http, accountId)
  const r = await send(http, auth, (t) => ({
    path: budgetPath(source, campaign),
    init: { headers: { Authorization: `Bearer ${t}` } },
  }))
  if (r.status === 404) return null
  const b = /** @type {Record<string, unknown> | null} */ (r.body)
  const raw = source === "ad-g" ? b?.daily_budget_micros : b?.daily_budget
  if (r.status !== 200 || !Number.isSafeInteger(raw))
    throw new CollectError("invalid_response", { status: r.status })
  return /** @type {number} */ (raw) / unit
}

/**
 * 예산 바꾸기(멱등 키 = 제안 ID · expected = 제안 때 예산)
 * @param {import("@prisma/client").PrismaClient} db
 * @param {HttpCtx} http
 * @param {{ accountId: string, campaign: string, key: string, expectedWon: number, proposedWon: number }} p
 * @returns {Promise<ChangeOutcome>}
 */
export async function changeBudget(db, http, p) {
  /** @type {Awaited<ReturnType<typeof authOf>>} */
  let a
  try {
    a = await authOf(db, http, p.accountId)
  } catch (e) {
    // 토큰을 받지 못함 — 매체에 바꾸기를 보내지 않았다(그래도 「결과 모름」으로 두어 같은 키로 다시 물을 수 있게)
    return { kind: "unknown", error: errorName(e) }
  }
  const g = a.source === "ad-g"
  const body = JSON.stringify(
    g
      ? {
          daily_budget_micros: p.proposedWon * a.unit,
          expected_micros: p.expectedWon * a.unit,
        }
      : { daily_budget: p.proposedWon, expected: p.expectedWon },
  )
  let token
  try {
    token = await a.auth.token()
  } catch (e) {
    return { kind: "unknown", error: errorName(e) }
  }
  for (let renewed = false; ; renewed = true) {
    /** @type {Response} */
    let res
    /** @type {string} */
    let text
    try {
      res = await fetch(`${http.baseUrl}${budgetPath(a.source, p.campaign)}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "Idempotency-Key": p.key,
        },
        body,
        signal: AbortSignal.timeout(http.timeoutMs),
      })
      text = await res.text()
    } catch (e) {
      return { kind: "unknown", error: errorName(e) }
    }
    if (res.status === 401 && !renewed) {
      try {
        token = await a.auth.renew(token)
      } catch (e) {
        return { kind: "unknown", error: errorName(e) }
      }
      continue
    }
    /** @type {Record<string, unknown> | null} */
    let json = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    const error = typeof json?.error === "string" ? json.error : null
    if (res.status === 200 && json) {
      const after = g ? json.daily_budget_micros : json.daily_budget
      const before = g ? json.previous_micros : json.previous
      if (Number.isSafeInteger(after) && Number.isSafeInteger(before))
        return {
          kind: "done",
          before: /** @type {number} */ (before) / a.unit,
          after: /** @type {number} */ (after) / a.unit,
          mediaRequestId:
            typeof json.request_id === "string" ? json.request_id : null,
        }
      return { kind: "unknown", error: "invalid_response" }
    }
    // 몸이 없는 5xx(앞단 오류 · 게이트웨이)는 매체가 처리했는지 모른다
    if (res.status >= 500 && !error)
      return { kind: "unknown", error: `http_${res.status}` }
    return {
      kind: "failed",
      errorType:
        res.status === 409 && error === "budget_changed"
          ? "budget_changed"
          : "media_error",
      status: res.status,
      error: error ?? `http_${res.status}`,
    }
  }
}

/** 오류 이름만(본문 · 토큰은 남기지 않음) */
function errorName(/** @type {unknown} */ e) {
  if (e instanceof CollectError) return e.type
  const name = /** @type {any} */ (e)?.name
  return name === "TimeoutError" || name === "AbortError"
    ? "timeout"
    : "network"
}
