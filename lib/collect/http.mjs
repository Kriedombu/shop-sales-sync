// 모의 채널 · 매체 HTTP 호출(docs/spec/exceptions.md 「재시도 규칙」)
// - 한 요청: 타임아웃 10초 · 5xx · 타임아웃 · 연결 오류면 1초 · 3초 뒤 두 번 더 → 그래도면 작업 실패 한 번 ·
//   다시 해서 넘어가면 그 오류 유형을 페이지 표시(notes)로 남김(REQ-10)
// - 429: Retry-After가 10초 이하이고 예산이 남으면 기다렸다 같은 요청(한 페이지 3번까지) · 아니면 길게 미룸(시도 그대로)
// - 401(데이터 주소): 토큰을 한 번 새로 받고 같은 요청 · 토큰을 받는 데서 401이면 연결 정보가 틀림(재시도 없음)
import {
  IN_REQUEST_RETRY_MS,
  RATE_WAIT_MARGIN_MS,
  RATE_WAIT_MAX_SEC,
  RATE_WAITS_PER_PAGE,
} from "./config.mjs"
import { CollectError } from "./errors.mjs"

/**
 * @typedef {{ baseUrl: string, timeoutMs: number, remainingMs: () => number, sleep: (ms: number) => Promise<void>,
 *   notes?: string[] }} HttpCtx 표시(notes)는 한 페이지 동안 모은다(토큰 요청에서 난 갱신 · 호출 제한도 그 페이지의 기록으로)
 * @typedef {{ status: number, headers: Headers, body: unknown }} Reply
 */

/**
 * 한 요청(요청 안 재시도 포함). 5xx · 타임아웃 · 연결 오류가 아닌 응답은 그대로 돌려준다
 * @param {HttpCtx} ctx
 * @param {string} path
 * @param {RequestInit} [init]
 * @returns {Promise<Reply>}
 */
export async function request(ctx, path, init = {}) {
  /** @type {CollectError | null} */
  let last = null
  for (let i = 0; i <= IN_REQUEST_RETRY_MS.length; i++) {
    if (i > 0) await ctx.sleep(IN_REQUEST_RETRY_MS[i - 1])
    try {
      const res = await fetch(`${ctx.baseUrl}${path}`, {
        ...init,
        signal: AbortSignal.timeout(ctx.timeoutMs),
      })
      const text = await res.text()
      if (res.status >= 500) {
        last = new CollectError("http_5xx", { status: res.status })
        continue
      }
      /** @type {unknown} */
      let body = null
      try {
        body = text ? JSON.parse(text) : null
      } catch {
        throw new CollectError("invalid_response", { status: res.status })
      }
      // 요청 안 재시도로 넘어갔어도 그 페이지 기록에 오류 유형을 남긴다(REQ-10 — 8-J 잼: 사고 스위치 F03 · F05는 한 번만 나
      // 여기서 넘어가 사건 줄에 아무 흔적이 없었다. 호출 제한 · 인증 갱신과 같은 page 표시)
      if (last && !ctx.notes?.includes(last.type)) ctx.notes?.push(last.type)
      return { status: res.status, headers: res.headers, body }
    } catch (e) {
      if (e instanceof CollectError) throw e
      const name = /** @type {any} */ (e)?.name
      last = new CollectError(
        name === "TimeoutError" || name === "AbortError"
          ? "timeout"
          : "network",
      )
    }
  }
  throw /** @type {CollectError} */ (last)
}

/**
 * 데이터 요청: 429 기다림 · 401이면 인증을 한 번 새로. make(token)은 요청을 만든다(서명은 요청마다 새로)
 * @param {HttpCtx} ctx
 * @param {{ token: () => Promise<string | null>, renew: (stale: string | null) => Promise<string | null> } | null} auth
 * @param {(token: string | null) => { path: string, init?: RequestInit }} make
 * @returns {Promise<Reply & { notes: string[] }>}
 */
export async function send(ctx, auth, make) {
  /** @type {string[]} */
  const notes = []
  let waits = 0
  let renewed = false
  let token = auth ? await auth.token() : null
  for (;;) {
    const { path, init } = make(token)
    const r = await request(ctx, path, init)
    if (r.status === 429) {
      const ra = Math.max(1, Number(r.headers.get("retry-after")) || 1)
      if (
        ra <= RATE_WAIT_MAX_SEC &&
        waits < RATE_WAITS_PER_PAGE &&
        ctx.remainingMs() >= ra * 1000 + RATE_WAIT_MARGIN_MS
      ) {
        waits++
        if (!notes.includes("rate_limited")) notes.push("rate_limited")
        await ctx.sleep(ra * 1000)
        continue
      }
      throw new CollectError("rate_limited", { retryAfterSec: ra, status: 429 })
    }
    if (r.status === 401) {
      if (!auth)
        throw new CollectError("auth_invalid", { final: true, status: 401 })
      if (renewed) throw new CollectError("auth_expired", { status: 401 })
      renewed = true
      notes.push("auth_expired")
      token = await auth.renew(token)
      continue
    }
    ctx.notes?.push(...notes)
    return { ...r, notes }
  }
}

/**
 * 토큰 · 로그인 주소 요청: 데이터 요청과 같은 호출 제한(429) 규칙을 거친다. 401은 연결 정보가 틀림(재시도 없음 · E20)
 * @param {HttpCtx} ctx
 * @param {string} path
 * @param {RequestInit} init
 */
export async function tokenRequest(ctx, path, init) {
  return send(ctx, null, () => ({ path, init }))
}

/** 토큰 주소의 응답 확인: 401이면 연결 정보가 틀림(E20) · 그 밖의 실패는 응답 꼴 */
export function tokenReply(/** @type {Reply} */ r) {
  if (r.status === 401 || r.status === 400)
    throw new CollectError("auth_invalid", { final: true, status: r.status })
  if (r.status !== 200 || !r.body || typeof r.body !== "object")
    throw new CollectError("invalid_response", { status: r.status })
  return /** @type {Record<string, unknown>} */ (r.body)
}
