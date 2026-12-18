// SC-7 비용 · 목표 · SC-9 멤버 · SC-2 지표 칸의 쓰기 · 읽기(docs/spec/api.md 「Server Actions」 · data-model.md 「사람 · 세션」 「비용 · 목표」)
// - 세션의 DB만 쓴다(고객사 인자 없음 — 다른 고객사의 줄은 내 DB에 없다)
// - 바꾸는 것은 같은 트랜잭션에 사람 행동 기록(operator_action) 한 줄(결정 7-4 ①). 거절은 변경 0건 · 기록 0건
// - 역할 확인은 공용 문지기 action()이 한다(여기는 역할을 보지 않음 — 조회자도 되는 것은 saveTiles뿐)
import { randomBytes } from "node:crypto"
import type { Prisma, PrismaClient } from "@prisma/client"
import { hashToken, type Session } from "../auth/session-core"
import {
  INVITE_TTL_DAYS,
  parseCost,
  parseInvite,
  parseTarget,
  parseTiles,
  tilesOf,
  type FieldError,
  type Tile,
} from "./rules"

type Tx = Prisma.TransactionClient
type Who = Pick<Session, "db" | "operatorId" | "tenant">

export type WriteResult<T> =
  | { ok: true; data: T }
  | {
      ok: false
      code: "INVALID" | "NOT_FOUND" | "CONFLICT"
      reason?: "last_admin" | "demo_account"
      errors?: FieldError[]
    }

export const TILES_KEY = "sales.tiles"

const invalid = (errors: FieldError[]) =>
  ({ ok: false, code: "INVALID", errors }) as const

async function logAction(
  tx: Tx,
  who: Who,
  requestId: string,
  kind: string,
  detail: Record<string, unknown>,
) {
  await tx.$executeRaw`
    INSERT INTO operator_action (operator_id, occurred_at, request_id, kind, detail)
    VALUES (${who.operatorId}, clock_timestamp(), ${requestId}, ${kind}, ${JSON.stringify(detail)}::jsonb)`
}

/** 비용 한 줄을 넣거나(같은 종류 · 대상 · 적용 시작일이면) 고친다. 대상: 수수료율은 판매 곳 · 원가율 · 배송비는 브랜드 */
export async function setCost(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<WriteResult<{ id: string }>> {
  const p = parseCost(input)
  if (!p.ok) return invalid(p.errors)
  const c = p.value
  return who.db.$transaction(async (tx) => {
    const known: { n: number }[] =
      c.kind === "fee_rate"
        ? await tx.$queryRaw`SELECT count(*)::int AS n FROM source WHERE code = ${c.target} AND kind = 'sales'`
        : await tx.$queryRaw`SELECT count(*)::int AS n FROM brand WHERE id = ${c.target}`
    if (known[0].n === 0) return invalid([{ field: "target", code: "unknown" }])
    const rows: { id: string }[] = await tx.$queryRaw`
      INSERT INTO cost_rate (kind, target, value, effective_from, created_by, created_at)
      VALUES (${c.kind}::cost_kind, ${c.target}, ${String(c.value)}::numeric, ${c.effectiveFrom}::date,
        ${who.operatorId}, clock_timestamp())
      ON CONFLICT (kind, target, effective_from) DO UPDATE
        SET value = EXCLUDED.value, created_by = EXCLUDED.created_by, created_at = EXCLUDED.created_at
      RETURNING id::text`
    await logAction(tx, who, requestId, "cost.set", { ...c })
    return { ok: true as const, data: { id: rows[0].id } }
  })
}

/** 목표를 넣거나 고친다 · value null이면 지운다 */
export async function setTarget(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<WriteResult<{ ok: true }>> {
  const p = parseTarget(input)
  if (!p.ok) return invalid(p.errors)
  const t = p.value
  return who.db.$transaction(async (tx) => {
    const known: { n: number }[] =
      await tx.$queryRaw`SELECT count(*)::int AS n FROM brand WHERE id = ${t.brand}`
    if (known[0].n === 0) return invalid([{ field: "brand", code: "unknown" }])
    if (t.value === null)
      await tx.$executeRaw`
        DELETE FROM sales_target
        WHERE brand_id = ${t.brand} AND month = ${t.month}::date AND metric = ${t.metric}::target_metric`
    else
      await tx.$executeRaw`
        INSERT INTO sales_target (brand_id, month, metric, value, updated_by, updated_at)
        VALUES (${t.brand}, ${t.month}::date, ${t.metric}::target_metric, ${String(t.value)}::numeric,
          ${who.operatorId}, clock_timestamp())
        ON CONFLICT (brand_id, month, metric) DO UPDATE
          SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`
    await logAction(tx, who, requestId, "target.set", {
      brand: t.brand,
      month: t.month.slice(0, 7),
      metric: t.metric,
      value: t.value,
    })
    return { ok: true as const, data: { ok: true as const } }
  })
}

/**
 * 초대 링크를 만든다(7일 · 한 번). 토큰은 암호용 난수 32바이트 · DB에는 해시만.
 * 링크는 화면에만 보이고 메일은 보내지 않는다 — 행동 기록에도 토큰을 남기지 않는다
 */
export async function inviteMember(
  who: Who,
  requestId: string,
  input: unknown,
  now = new Date(),
): Promise<WriteResult<{ url: string; expiresAt: string }>> {
  const p = parseInvite(input)
  if (!p.ok) return invalid(p.errors)
  const token = randomBytes(32).toString("base64url")
  const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * 86_400_000)
  return who.db.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO invite (token_hash, display_name, role, created_by, created_at, expires_at)
      VALUES (${hashToken(token)}, ${p.value.name}, ${p.value.role}::operator_role, ${who.operatorId},
        ${now}, ${expiresAt})`
    await logAction(tx, who, requestId, "member.invite", {
      name: p.value.name,
      role: p.value.role,
      expiresAt: expiresAt.toISOString(),
    })
    return {
      ok: true as const,
      data: {
        url: `${process.env.APP_ORIGIN ?? ""}/invite/${who.tenant}.${token}`,
        expiresAt: expiresAt.toISOString(),
      },
    }
  })
}

type Locked = { id: string; role: "admin" | "viewer"; kind: "demo" | "invited" }

/**
 * 대상 담당자와 남은 관리자 행을 id 차례로 잠근다(두 관리자를 동시에 바꿔 관리자가 0이 되는 경합 막기 · E28).
 * 대상이 없거나 이미 뺐으면 NOT_FOUND · 체험 계정이면 CONFLICT(E29)
 */
async function lockMember(
  tx: Tx,
  operatorId: unknown,
): Promise<
  | { ok: true; target: Locked; admins: string[] }
  | {
      ok: false
      code: "NOT_FOUND" | "CONFLICT" | "INVALID"
      reason?: "demo_account"
    }
> {
  if (typeof operatorId !== "string" || operatorId === "")
    return { ok: false, code: "INVALID" }
  const rows: Locked[] = await tx.$queryRaw`
    SELECT id, role::text AS role, kind::text AS kind FROM operator
    WHERE removed_at IS NULL AND (id = ${operatorId} OR role = 'admin')
    ORDER BY id FOR UPDATE`
  const target = rows.find((r) => r.id === operatorId)
  if (!target) return { ok: false, code: "NOT_FOUND" }
  if (target.kind === "demo")
    return { ok: false, code: "CONFLICT", reason: "demo_account" }
  return {
    ok: true,
    target,
    admins: rows.filter((r) => r.role === "admin").map((r) => r.id),
  }
}

const lastAdmin = (admins: string[], id: string) =>
  admins.filter((a) => a !== id).length === 0

/** 역할을 바꾼다. 마지막 관리자를 조회자로(E28) · 체험 계정(E29)은 CONFLICT */
export async function setMemberRole(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<WriteResult<{ ok: true }>> {
  const x = (input ?? {}) as Record<string, unknown>
  if (x.role !== "admin" && x.role !== "viewer")
    return invalid([{ field: "role", code: "unknown" }])
  const role = x.role
  return who.db.$transaction(async (tx) => {
    const m = await lockMember(tx, x.operatorId)
    if (!m.ok)
      return m.code === "INVALID"
        ? invalid([{ field: "operatorId", code: "required" }])
        : { ok: false as const, code: m.code, reason: m.reason }
    if (m.target.role === role)
      return { ok: true as const, data: { ok: true as const } }
    if (role === "viewer" && lastAdmin(m.admins, m.target.id))
      return {
        ok: false as const,
        code: "CONFLICT" as const,
        reason: "last_admin" as const,
      }
    await tx.$executeRaw`UPDATE operator SET role = ${role}::operator_role WHERE id = ${m.target.id}`
    await logAction(tx, who, requestId, "member.role", {
      operatorId: m.target.id,
      from: m.target.role,
      to: role,
    })
    return { ok: true as const, data: { ok: true as const } }
  })
}

/** 멤버에서 뺀다: removed_at · 그 담당자의 세션 모두 없앰. 줄은 지우지 않음(기록이 가리킴) */
export async function removeMember(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<WriteResult<{ ok: true }>> {
  const x = (input ?? {}) as Record<string, unknown>
  return who.db.$transaction(async (tx) => {
    const m = await lockMember(tx, x.operatorId)
    if (!m.ok)
      return m.code === "INVALID"
        ? invalid([{ field: "operatorId", code: "required" }])
        : { ok: false as const, code: m.code, reason: m.reason }
    if (m.target.role === "admin" && lastAdmin(m.admins, m.target.id))
      return {
        ok: false as const,
        code: "CONFLICT" as const,
        reason: "last_admin" as const,
      }
    await tx.$executeRaw`UPDATE operator SET removed_at = clock_timestamp() WHERE id = ${m.target.id}`
    await tx.$executeRaw`
      UPDATE session SET revoked_at = clock_timestamp()
      WHERE operator_id = ${m.target.id} AND revoked_at IS NULL`
    await logAction(tx, who, requestId, "member.remove", {
      operatorId: m.target.id,
    })
    return { ok: true as const, data: { ok: true as const } }
  })
}

/** 내 지표 칸을 저장(조회자도 — 고객사 데이터가 아니라 내 설정이라 행동 기록을 남기지 않음) */
export async function saveTiles(
  who: Who,
  input: unknown,
): Promise<WriteResult<{ ok: true }>> {
  const p = parseTiles(input)
  if (!p.ok) return invalid(p.errors)
  await who.db.$executeRaw`
    INSERT INTO operator_pref (operator_id, key, value, updated_at)
    VALUES (${who.operatorId}, ${TILES_KEY}, ${JSON.stringify(p.value)}::jsonb, clock_timestamp())
    ON CONFLICT (operator_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`
  return { ok: true, data: { ok: true } }
}

/** 내 지표 칸(고른 적 없으면 기본) */
export async function readTiles(
  who: Pick<Session, "db" | "operatorId">,
): Promise<Tile[]> {
  const rows: { value: unknown }[] = await who.db.$queryRaw`
    SELECT value FROM operator_pref WHERE operator_id = ${who.operatorId} AND key = ${TILES_KEY}`
  return tilesOf(rows[0]?.value)
}

// ── SC-7 · SC-9 읽기 ──

export type CostRow = {
  kind: "fee_rate" | "cogs_rate" | "shipping_won"
  target: string
  value: string
  effectiveFrom: string
  createdBy: string
  createdAt: Date
}

/** 비용 줄 전체(종류 · 대상 · 적용 시작일 늦은 것부터) — 화면이 (종류, 대상)마다 지금 값과 바뀐 내역으로 나눈다 */
export async function listCosts(db: PrismaClient): Promise<CostRow[]> {
  return db.$queryRaw`
    SELECT c.kind::text AS kind, c.target, c.value::text AS value, c.effective_from::text AS "effectiveFrom",
      coalesce(o.display_name, c.created_by) AS "createdBy", c.created_at AS "createdAt"
    FROM cost_rate c LEFT JOIN operator o ON o.id = c.created_by
    ORDER BY c.kind, c.target, c.effective_from DESC`
}

export type TargetRow = {
  brand: string
  month: string
  metric: "sales" | "ad_cost" | "roas"
  value: string
}

/** 목표(달 · 브랜드 · 지표) — from 달부터 n달 */
export async function listTargets(
  db: PrismaClient,
  fromMonth: string,
  months: number,
): Promise<TargetRow[]> {
  return db.$queryRaw`
    SELECT brand_id AS brand, to_char(month, 'YYYY-MM') AS month, metric::text AS metric, value::text AS value
    FROM sales_target
    WHERE month >= ${fromMonth}::date AND month < (${fromMonth}::date + make_interval(months => ${months}::int))
    ORDER BY month, brand_id, metric`
}

export type MemberRow = {
  id: string
  name: string
  role: "admin" | "viewer"
  kind: "demo" | "invited"
  lastSeenAt: Date | null
  createdAt: Date
}

/** 멤버 목록(뺀 멤버 빼고) — 관리자 먼저 · 이름 차례. 한 쪽 20줄 */
export async function listMembers(
  db: PrismaClient,
  page = 1,
): Promise<{ rows: MemberRow[]; total: number }> {
  const rows: MemberRow[] = await db.$queryRaw`
    SELECT id, display_name AS name, role::text AS role, kind::text AS kind,
      last_seen_at AS "lastSeenAt", created_at AS "createdAt"
    FROM operator WHERE removed_at IS NULL
    ORDER BY role, display_name, id
    LIMIT 20 OFFSET ${(Math.max(1, page) - 1) * 20}`
  const total: { n: number }[] =
    await db.$queryRaw`SELECT count(*)::int AS n FROM operator WHERE removed_at IS NULL`
  return { rows, total: total[0].n }
}
