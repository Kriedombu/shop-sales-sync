// 서버 컴포넌트 · Server Action의 공용 문지기. 고객사는 세션에서만 정한다(docs/spec/api.md 「공통 규칙」)
// 모든 Server Action은 action()으로 감싼다 — POST(Next가 강제) · Origin 필수 · 세션
import { randomUUID } from "node:crypto"
import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { COPY } from "@/app/copy"
import {
  loadSession,
  originAllowed,
  safeNextPath,
  SESSION_COOKIE,
  type Session,
} from "./session-core"
import { REQUEST_PATH_HEADER } from "./request-path"

export type ActionCode =
  | "UNAUTHENTICATED"
  | "ORIGIN_REJECTED"
  | "INVALID"
  | "NOT_FOUND"
  | "CONFLICT"
  | "FORBIDDEN"
  /** 서버에 닿지 못함 — 브라우저 쪽 감싸개(lib/client/safe-action.ts)만 만든다 */
  | "NETWORK"

export type ActionResult<T> =
  | { ok: true; data: T; requestId: string }
  | { ok: false; code: ActionCode; message: string; requestId: string }

export async function readSession(): Promise<Session | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value
  return value ? loadSession(value) : null
}

/**
 * 화면용: 세션이 없으면 로그인으로(돌아올 주소를 붙임). 돌아올 주소는 proxy.ts가 넘긴 **요청 경로**가 먼저 —
 * 윗 layout이 먼저 넘겨도 아래 화면의 주소로 돌아온다(T-45 · test/e2e/states.test.mjs). 넘긴 값이 없으면 fallback
 */
export async function requireSession(fallback: string): Promise<Session> {
  const s = await readSession()
  if (!s) {
    const asked = (await headers()).get(REQUEST_PATH_HEADER)
    const next = asked ? safeNextPath(asked) : fallback
    redirect(`/login?next=${encodeURIComponent(next)}`)
  }
  return s
}

/**
 * Server Action 감싸개. 감싼 함수는 세션과 요청 ID를 첫 인자로 받고, 입력에 고객사가 없다.
 * **기본은 관리자만**(조회자는 FORBIDDEN · E26). 조회자도 되는 것은 `{ viewer: true }`로 밝힌다 —
 * 허용 목록은 test/roles-kit.mjs · 정적 검사는 test/unit/roles.test.mjs(지금은 saveTiles 하나)
 */
export function action<A extends unknown[], T>(
  fn: (s: Session, requestId: string, ...args: A) => Promise<ActionResult<T>>,
  opts: { viewer?: true } = {},
): (...args: A) => Promise<ActionResult<T>> {
  return async (...args: A) => {
    const h = await headers()
    const requestId = h.get("x-request-id") ?? randomUUID()
    if (!originAllowed(h))
      return {
        ok: false,
        code: "ORIGIN_REJECTED",
        message: COPY.error.origin,
        requestId,
      }
    const s = await readSession()
    if (!s)
      return {
        ok: false,
        code: "UNAUTHENTICATED",
        message: COPY.error.unauthenticated,
        requestId,
      }
    if (s.role !== "admin" && !opts.viewer)
      return {
        ok: false,
        code: "FORBIDDEN",
        message: COPY.error.forbidden,
        requestId,
      }
    return fn(s, requestId, ...args)
  }
}
