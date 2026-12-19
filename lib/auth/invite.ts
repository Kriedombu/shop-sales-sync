// 초대 링크로 들어오기(docs/spec/api.md 「POST /api/session/invite」 · 예외 E27)
// - 링크 값은 <고객사>.<토큰>(세션 쿠키와 같은 꼴). 고객사 표시는 어느 DB를 볼지에만 쓰고 그 DB에 해시가 없으면 거절
// - 한 트랜잭션: 초대 행 잠금 → 만료 · 사용 확인 → 담당자(kind invited) → used_at · operator_id → 새 세션
import { randomBytes, randomUUID } from "node:crypto"
import { prismaFor } from "../db/tenants.mjs"
import {
  hashToken,
  isKnownTenant,
  parseCookieValue,
  SESSION_TTL_SECONDS,
  type Role,
} from "./session-core"

export type InviteView = { tenant: string; name: string; role: Role }

type InviteRow = {
  id: string
  display_name: string
  role: Role
  expires_at: Date
  used_at: Date | null
  revoked_at: Date | null
}

/** 쓸 수 있는 초대: 쓰지 않음 · 거두지 않음 · 만료 전 */
const usable = (r: InviteRow | undefined, now: Date): r is InviteRow =>
  Boolean(r) && !r!.used_at && !r!.revoked_at && r!.expires_at > now

/** 초대 화면이 보일 것 — 쓸 수 없으면 null(없음 · 만료 · 이미 씀을 가리지 않음) */
export async function readInvite(
  value: string | undefined,
  now = new Date(),
): Promise<InviteView | null> {
  const parsed = parseCookieValue(value)
  if (!parsed || !isKnownTenant(parsed.tenant)) return null
  const rows: InviteRow[] = await prismaFor(parsed.tenant).$queryRaw`
    SELECT id::text, display_name, role::text AS role, expires_at, used_at, revoked_at
    FROM invite WHERE token_hash = ${hashToken(parsed.token)}`
  const r = rows[0]
  if (!usable(r, now)) return null
  return { tenant: parsed.tenant, name: r.display_name, role: r.role }
}

/** 초대를 받아 멤버와 세션을 만든다. 쓸 수 없으면 null(E27 — 멤버 · 세션 0건) */
export async function acceptInvite(
  value: string | undefined,
  now = new Date(),
): Promise<{ value: string; operatorId: string } | null> {
  const parsed = parseCookieValue(value)
  if (!parsed || !isKnownTenant(parsed.tenant)) return null
  const db = prismaFor(parsed.tenant)
  return db.$transaction(async (tx) => {
    const rows: InviteRow[] = await tx.$queryRaw`
      SELECT id::text, display_name, role::text AS role, expires_at, used_at, revoked_at
      FROM invite WHERE token_hash = ${hashToken(parsed.token)} FOR UPDATE`
    const r = rows[0]
    if (!usable(r, now)) return null
    const operatorId = `inv-${randomUUID()}`
    await tx.$executeRaw`
      INSERT INTO operator (id, display_name, role, kind, created_at, last_seen_at)
      VALUES (${operatorId}, ${r.display_name}, ${r.role}::operator_role, 'invited', ${now}, ${now})`
    await tx.$executeRaw`
      UPDATE invite SET used_at = ${now}, operator_id = ${operatorId} WHERE id = ${r.id}::uuid`
    const token = randomBytes(32).toString("base64url")
    const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000)
    await tx.$executeRaw`
      INSERT INTO session (token_hash, operator_id, expires_at)
      VALUES (${hashToken(token)}, ${operatorId}, ${expiresAt})`
    return { value: `${parsed.tenant}.${token}`, operatorId }
  })
}
