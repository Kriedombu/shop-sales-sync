// 수집의 오류 유형(docs/spec/exceptions.md 「오류 유형」 칸)

/**
 * @typedef {"auth_expired" | "rate_limited" | "http_5xx" | "timeout" | "network" | "duplicate_page"
 *   | "cursor_expired" | "auth_invalid" | "invalid_response" | "db_unavailable" | "budget_exhausted"} ErrorType
 */

export class CollectError extends Error {
  /**
   * @param {ErrorType} type
   * @param {{ retryAfterSec?: number, final?: boolean, status?: number }} [opts]
   *   final: 다시 해도 같음 → 재시도 없이 끝내 실패(E20) · retryAfterSec: 호출 제한을 길게 미룸(시도 횟수 그대로)
   */
  constructor(type, opts = {}) {
    super(type)
    this.name = "CollectError"
    this.type = type
    this.retryAfterSec = opts.retryAfterSec
    this.final = opts.final ?? false
    this.status = opts.status
  }
}

/** 임대 확인에서 걸림 — 그 트랜잭션은 모두 되돌림(E08 · E09) */
export class LeaseLost extends Error {
  /** @param {"stale_lease" | "lease_expired"} reason */
  constructor(reason) {
    super(reason)
    this.name = "LeaseLost"
    this.reason = reason
  }
}

/** 취소가 걸려 그 트랜잭션에서 cancelled로 끝냄 — 넣은 것 없음(결정 8-2 ① · E32) */
export class JobCancelled extends Error {
  constructor() {
    super("cancelled")
    this.name = "JobCancelled"
  }
}

/** 고른 곳이 모두 멈춤 — 작업을 넣지 않고 거절(E33) */
export class AllPaused extends Error {
  constructor() {
    super("all_paused")
    this.name = "AllPaused"
  }
}

/** 같은 종류가 이미 돌고 있음 — 새 작업 0건(다시 받기 E40) */
export class AlreadyRunning extends Error {
  constructor() {
    super("already_running")
    this.name = "AlreadyRunning"
  }
}

/** DB에 닿지 못함(연결 · 세션 끊김 · 잠금 기다림 한도)인지 */
export function isDbUnavailable(/** @type {unknown} */ e) {
  const err = /** @type {any} */ (e)
  const code = String(err?.code ?? err?.errorCode ?? "")
  const name = String(err?.name ?? "")
  const msg = String(err?.message ?? "")
  return (
    name === "PrismaClientInitializationError" ||
    /^P10(01|02|08|17)$/.test(code) ||
    /^(08|57P|25P0[34])/.test(code) ||
    /ECONNREFUSED|ECONNRESET|terminat|Server has closed the connection|Can't reach database/i.test(
      msg,
    )
  )
}
