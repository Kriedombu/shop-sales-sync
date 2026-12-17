// 서버 컴포넌트 · Server Action의 공용 문지기. 고객사는 세션에서만 정한다(docs/spec/api.md 「공통 규칙」)
// 모든 Server Action은 action()으로 감싼다 — POST(Next가 강제) · Origin 필수 · 세션
import { randomUUID } from "node:crypto"
import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { COPY } from "@/app/copy"
import {
  loadSession,
  originAllowed,
  SESSION_COOKIE,
  type Session,
} from "./session-core"

export type ActionCode =
  "UNAUTHENTICATED" | "ORIGIN_REJECTED" | "INVALID" | "NOT_FOUND" | "CONFLICT"

export type ActionResult<T> =
  | { ok: true; data: T; requestId: string }
  | { ok: false; code: ActionCode; message: string; requestId: string }

export async function readSession(): Promise<Session | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value
  return value ? loadSession(value) : null
}

/** 화면용: 세션이 없으면 로그인으로(돌아올 주소를 붙임) */
export async function requireSession(nextPath: string): Promise<Session> {
  const s = await readSession()
  if (!s) redirect(`/login?next=${encodeURIComponent(nextPath)}`)
  return s
}

/**
 * Server Action 감싸개. 감싼 함수는 세션과 요청 ID를 첫 인자로 받고, 입력에 고객사가 없다
 */
export function action<A extends unknown[], T>(
  fn: (s: Session, requestId: string, ...args: A) => Promise<ActionResult<T>>,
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
    return fn(s, requestId, ...args)
  }
}
