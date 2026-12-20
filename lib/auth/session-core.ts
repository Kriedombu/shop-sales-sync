// 세션의 핵심(Next에 묶이지 않음 — 시험에서도 그대로 부른다). docs/spec/api.md 「로그인 · 로그아웃」
// - 토큰: 암호용 난수 32바이트(base64url). DB에는 SHA-256 해시만 둔다
// - 쿠키 값: <고객사>.<토큰>. 고객사 표시는 어느 DB를 볼지에만 쓰고, 그 DB에 해시가 없으면 거절한다
import { createHash, randomBytes } from "node:crypto"
import type { PrismaClient } from "@prisma/client"
import { prismaFor, readTenants } from "../db/tenants.mjs"

export const SESSION_COOKIE = "__Host-sid"
export const SESSION_TTL_SECONDS = 12 * 60 * 60

const TOKEN = /^[A-Za-z0-9_-]{43}$/
const TENANT = /^[a-z][a-z0-9]{0,15}$/

export type Role = "admin" | "viewer"

export type Session = {
  tenant: string
  operatorId: string
  operatorName: string
  /** 담당자 행에서 매 요청 읽음(세션에 복사하지 않음 — 바꾸면 다음 요청부터) */
  role: Role
  sessionId: string
  db: PrismaClient
}

/** Prisma 6의 Bytes 칸은 Uint8Array<ArrayBuffer>를 받는다 */
export function hashToken(token: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHash("sha256").update(token).digest())
}

export function parseCookieValue(
  value: string | undefined,
): { tenant: string; token: string } | null {
  if (!value) return null
  const dot = value.indexOf(".")
  if (dot < 0) return null
  const tenant = value.slice(0, dot)
  const token = value.slice(dot + 1)
  if (!TENANT.test(tenant) || !TOKEN.test(token)) return null
  return { tenant, token }
}

export function isKnownTenant(tenant: string): boolean {
  try {
    return readTenants().some((t) => t.id === tenant)
  } catch {
    return false
  }
}

/** 새 세션을 만든다 — 로그인할 때마다 새 토큰 · 담당자의 마지막 접속을 고침(SC-9) */
export async function createSession(
  tenant: string,
  operatorId: string,
  now = new Date(),
): Promise<{ value: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url")
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000)
  const db = prismaFor(tenant)
  await db.session.create({
    data: {
      token_hash: hashToken(token),
      operator_id: operatorId,
      expires_at: expiresAt,
    },
  })
  await db.operator.update({
    where: { id: operatorId },
    data: { last_seen_at: now },
  })
  return { value: `${tenant}.${token}`, expiresAt }
}

/** 쿠키 값으로 세션을 찾는다. 없거나 로그아웃 · 만료면 null */
export async function loadSession(
  value: string | undefined,
  now = new Date(),
): Promise<Session | null> {
  const parsed = parseCookieValue(value)
  if (!parsed || !isKnownTenant(parsed.tenant)) return null
  const db = prismaFor(parsed.tenant)
  const row = await db.session.findUnique({
    where: { token_hash: hashToken(parsed.token) },
    include: { operator: true },
  })
  if (!row || row.revoked_at || row.expires_at <= now) return null
  // 뺀 멤버는 세션을 모두 없애지만, 그 사이 경합에 대비해 여기서도 막는다
  if (row.operator.removed_at) return null
  return {
    tenant: parsed.tenant,
    operatorId: row.operator_id,
    operatorName: row.operator.display_name,
    role: row.operator.role,
    sessionId: row.id,
    db,
  }
}

/** 이 세션만 없앤다(체험 계정은 여럿이 쓴다) */
export async function revokeSession(
  value: string | undefined,
): Promise<boolean> {
  const parsed = parseCookieValue(value)
  if (!parsed || !isKnownTenant(parsed.tenant)) return false
  const r = await prismaFor(parsed.tenant).session.updateMany({
    where: { token_hash: hashToken(parsed.token), revoked_at: null },
    data: { revoked_at: new Date() },
  })
  return r.count > 0
}

export function sessionCookie(value: string): string {
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; Secure; SameSite=Lax`
}

export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`
}

/** 상태를 바꾸는 요청의 Origin 확인: 있고 앱 출처(APP_ORIGIN)와 같아야 한다. 앱 출처가 없으면 모두 거절 */
export function originAllowed(headers: Headers): boolean {
  const expected = process.env.APP_ORIGIN
  const got = headers.get("origin")
  return Boolean(expected) && got === expected
}

/**
 * 브라우저가 화면 폼으로 보낸 요청인가(Sec-Fetch-Mode: navigate) — 그러면 거절 · 실패도 JSON이 아니라 화면으로 돌려보낸다
 * (상태 명세 SC-1 오류 · 초대 받기 E27). 스크립트 · 시험의 fetch는 그대로 400 JSON
 */
export function formNavigation(headers: Headers): boolean {
  return headers.get("sec-fetch-mode") === "navigate"
}

/** 화면 폼으로 돌려보내기 — 303(다시 보내지 않음) */
export function seeOther(location: string): Response {
  return new Response(null, { status: 303, headers: { Location: location } })
}

/** 로그인 뒤 돌아갈 주소 — 앱 안 경로만 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string") return "/"
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\")
  )
    return "/"
  return value
}
