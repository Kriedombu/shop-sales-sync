// SC-7 비용 · 목표 · SC-9 멤버 · SC-2 지표 칸의 쓰기 · 읽기(docs/spec/api.md 「Server Actions」 · data-model.md 「사람 · 세션」 「비용 · 목표」)
// - 세션의 DB만 쓴다(고객사 인자 없음 — 다른 고객사의 줄은 내 DB에 없다)
// - 바꾸는 것은 같은 트랜잭션에 사람 행동 기록(operator_action) 한 줄(결정 7-4 ①). 거절은 변경 0건 · 기록 0건
// - 역할 확인은 공용 문지기 action()이 한다(여기는 역할을 보지 않음 — 조회자도 되는 것은 saveTiles뿐)
import { randomBytes } from "node:crypto"
import { Prisma, type PrismaClient } from "@prisma/client"
import { hashToken, type Session } from "../auth/session-core"
import {
  COST_ROWS_MAX,
  INVITE_TTL_DAYS,
  MEMBERS_PAGE,
  TARGET_METRICS,
  parseCost,
  parseInvite,
  parseTarget,
  parseTiles,
  tilesOf,
  type CostInput,
  type FieldError,
  type TargetInput,
  type TargetMetric,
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

/** 내보내기 한 번 — 사람 행동 기록 `export` 한 줄(REQ-46 · docs/spec/api.md 「내보내기 주소」). 조회자도 한다(읽기만) */
export async function recordExport(
  who: Who,
  requestId: string,
  detail: Record<string, unknown>,
) {
  await who.db.$transaction((tx) =>
    logAction(tx, who, requestId, "export", detail),
  )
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
    const id = await upsertCost(tx, who, c)
    await logAction(tx, who, requestId, "cost.set", { ...c })
    return { ok: true as const, data: { id } }
  })
}

type CostLine = Omit<CostInput, "kind">

/** 비용 한 줄 쓰기(넣기 또는 같은 종류 · 대상 · 적용 시작일 고침) — 대상은 코드로 이미 고른 것 */
async function upsertCost(tx: Tx, who: Who, c: CostInput) {
  const rows: { id: string }[] = await tx.$queryRaw`
    INSERT INTO cost_rate (kind, target, value, effective_from, created_by, created_at)
    VALUES (${c.kind}::cost_kind, ${c.target}, ${String(c.value)}::numeric, ${c.effectiveFrom}::date,
      ${who.operatorId}, clock_timestamp())
    ON CONFLICT (kind, target, effective_from) DO UPDATE
      SET value = EXCLUDED.value, created_by = EXCLUDED.created_by, created_at = EXCLUDED.created_at
    RETURNING id::text`
  return rows[0].id
}

/** 종류에 맞는 대상 — 코드 → 코드 · 이름 → 코드(수수료율은 판매 곳 · 원가율 · 배송비는 브랜드) */
async function targetsOf(tx: Tx, kind: CostInput["kind"]) {
  const rows: { code: string; name: string }[] =
    kind === "fee_rate"
      ? await tx.$queryRaw`SELECT code, display_name AS name FROM source WHERE kind = 'sales'`
      : await tx.$queryRaw`SELECT id AS code, name FROM brand`
  const m = new Map<string, string>()
  for (const r of rows) m.set(r.name, r.code)
  for (const r of rows) m.set(r.code, r.code)
  return m
}

/**
 * 비용 여러 줄을 한 트랜잭션에(SC-7 표의 저장 하나 · 엑셀 · CSV 넣기 — W7-2 · D-022). 대상은 코드나 이름.
 * 한 줄이라도 틀리면 하나도 넣지 않고 줄마다 까닭(row는 0부터). 행동 기록은 한 줄
 */
export async function setCosts(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<WriteResult<{ count: number }>> {
  const x = (input ?? {}) as Record<string, unknown>
  const head: FieldError[] = []
  if (x.via !== "table" && x.via !== "file")
    head.push({ field: "via", code: "unknown" })
  const kind = x.kind
  if (
    !parseCost({ kind, target: "x", value: 0, effectiveFrom: "2000-01-01" }).ok
  )
    head.push({ field: "kind", code: "unknown" })
  const lines = Array.isArray(x.rows) ? (x.rows as unknown[]) : null
  if (!lines || lines.length === 0)
    head.push({ field: "rows", code: "required" })
  else if (lines.length > COST_ROWS_MAX)
    head.push({ field: "rows", code: "range" })
  if (head.length) return invalid(head)
  const via = x.via as "table" | "file"
  return who.db.$transaction(async (tx) => {
    const known = await targetsOf(tx, kind as CostInput["kind"])
    const errors: FieldError[] = []
    const ok: CostInput[] = []
    const seen = new Set<string>()
    lines!.forEach((line, row) => {
      const l = (line ?? {}) as Record<string, unknown>
      const p = parseCost({ ...l, kind })
      if (!p.ok) {
        for (const e of p.errors) errors.push({ row, ...e })
        return
      }
      const code = known.get(p.value.target.trim())
      if (!code) {
        errors.push({ row, field: "target", code: "unknown" })
        return
      }
      const key = `${code} ${p.value.effectiveFrom}`
      if (seen.has(key)) {
        errors.push({ row, field: "target", code: "duplicate" })
        return
      }
      seen.add(key)
      ok.push({ ...p.value, target: code })
    })
    if (errors.length) return invalid(errors)
    for (const c of ok) await upsertCost(tx, who, c)
    await logAction(tx, who, requestId, "cost.set", {
      kind,
      via,
      rows: ok.map(({ target, value, effectiveFrom }): CostLine => ({
        target,
        value,
        effectiveFrom,
      })),
    })
    return { ok: true as const, data: { count: ok.length } }
  })
}

async function writeTarget(tx: Tx, who: Who, t: TargetInput) {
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
    await writeTarget(tx, who, t)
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
 * 한 브랜드 · 달의 세 목표를 한 트랜잭션에(SC-7 목표 넣기 양식 — 칸을 비우면 그 목표를 지움).
 * 한 칸이라도 틀리면 하나도 저장하지 않는다 — 틀린 칸의 field는 지표 이름(sales · ad_cost · roas)
 */
export async function setTargets(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<WriteResult<{ ok: true }>> {
  const x = (input ?? {}) as Record<string, unknown>
  const values = (x.values ?? {}) as Record<string, unknown>
  const errors: FieldError[] = []
  const ok: TargetInput[] = []
  for (const metric of TARGET_METRICS) {
    const p = parseTarget({
      brand: x.brand,
      month: x.month,
      metric,
      value: values[metric] ?? null,
    })
    if (p.ok) ok.push(p.value)
    else
      for (const e of p.errors)
        if (
          !errors.some(
            (d) => d.field === (e.field === "value" ? metric : e.field),
          )
        )
          errors.push(e.field === "value" ? { ...e, field: metric } : e)
  }
  if (errors.length) return invalid(errors)
  return who.db.$transaction(async (tx) => {
    const known: { n: number }[] =
      await tx.$queryRaw`SELECT count(*)::int AS n FROM brand WHERE id = ${ok[0].brand}`
    if (known[0].n === 0) return invalid([{ field: "brand", code: "unknown" }])
    for (const t of ok) await writeTarget(tx, who, t)
    await logAction(tx, who, requestId, "target.set", {
      brand: ok[0].brand,
      month: ok[0].month.slice(0, 7),
      values: Object.fromEntries(ok.map((t) => [t.metric, t.value])) as Record<
        TargetMetric,
        number | null
      >,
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
      data: { url: inviteUrl(who, token), expiresAt: expiresAt.toISOString() },
    }
  })
}

const inviteUrl = (who: Who, token: string) =>
  `${process.env.APP_ORIGIN ?? ""}/invite/${who.tenant}.${token}`

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** 대기 중 초대 한 줄을 잠근다 — 쓰지 않고 거두지 않은 것만(만료는 새 링크로 되살릴 수 있음) */
async function lockPending(
  tx: Tx,
  inviteId: unknown,
): Promise<"INVALID" | "NOT_FOUND" | { id: string }> {
  if (typeof inviteId !== "string" || !UUID.test(inviteId)) return "INVALID"
  const rows: { id: string }[] = await tx.$queryRaw`
    SELECT id::text FROM invite
    WHERE id = ${inviteId}::uuid AND used_at IS NULL AND revoked_at IS NULL
    FOR UPDATE`
  return rows[0] ?? "NOT_FOUND"
}

/**
 * 새 링크 만들기 — 같은 초대에 새 토큰 · 만료 7일 다시. 앞 링크는 해시가 바뀌어 못 쓴다(W7 시안 판정 D-023).
 * 링크는 만든 때만 보인다(행동 기록에도 토큰 없음)
 */
export async function renewInvite(
  who: Who,
  requestId: string,
  input: unknown,
  now = new Date(),
): Promise<WriteResult<{ url: string; expiresAt: string }>> {
  const x = (input ?? {}) as Record<string, unknown>
  return who.db.$transaction(async (tx) => {
    const r = await lockPending(tx, x.inviteId)
    if (r === "INVALID") return invalid([{ field: "inviteId", code: "format" }])
    if (r === "NOT_FOUND") return { ok: false as const, code: r }
    const token = randomBytes(32).toString("base64url")
    const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * 86_400_000)
    await tx.$executeRaw`
      UPDATE invite SET token_hash = ${hashToken(token)}, expires_at = ${expiresAt}
      WHERE id = ${r.id}::uuid`
    await logAction(tx, who, requestId, "member.invite.renew", {
      inviteId: r.id,
      expiresAt: expiresAt.toISOString(),
    })
    return {
      ok: true as const,
      data: { url: inviteUrl(who, token), expiresAt: expiresAt.toISOString() },
    }
  })
}

/** 초대 거두기 — 그 링크로 들어올 수 없다. 줄은 지우지 않음(기록이 가리킴) */
export async function revokeInvite(
  who: Who,
  requestId: string,
  input: unknown,
): Promise<WriteResult<{ ok: true }>> {
  const x = (input ?? {}) as Record<string, unknown>
  return who.db.$transaction(async (tx) => {
    const r = await lockPending(tx, x.inviteId)
    if (r === "INVALID") return invalid([{ field: "inviteId", code: "format" }])
    if (r === "NOT_FOUND") return { ok: false as const, code: r }
    await tx.$executeRaw`UPDATE invite SET revoked_at = clock_timestamp() WHERE id = ${r.id}::uuid`
    await logAction(tx, who, requestId, "member.invite.revoke", {
      inviteId: r.id,
    })
    return { ok: true as const, data: { ok: true as const } }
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

/** 멤버 목록(뺀 멤버 빼고) — 관리자 먼저 · 이름 차례. 한 쪽 20줄 · 이름 검색(글자 그대로) · 역할 거르기 */
export async function listMembers(
  db: PrismaClient,
  page = 1,
  filter: { q?: string; role?: "admin" | "viewer" } = {},
): Promise<{ rows: MemberRow[]; total: number }> {
  const q = filter.q?.trim() ?? ""
  const where = Prisma.sql`removed_at IS NULL AND kind <> 'system'
    AND (${q} = '' OR strpos(lower(display_name), lower(${q})) > 0)
    AND (${filter.role ?? ""} = '' OR role::text = ${filter.role ?? ""})`
  const rows: MemberRow[] = await db.$queryRaw`
    SELECT id, display_name AS name, role::text AS role, kind::text AS kind,
      last_seen_at AS "lastSeenAt", created_at AS "createdAt"
    FROM operator WHERE ${where}
    ORDER BY role, display_name, id
    LIMIT ${MEMBERS_PAGE} OFFSET ${(Math.max(1, page) - 1) * MEMBERS_PAGE}`
  const total: { n: number }[] =
    await db.$queryRaw`SELECT count(*)::int AS n FROM operator WHERE ${where}`
  return { rows, total: total[0].n }
}

export type InviteRow = {
  id: string
  name: string
  role: "admin" | "viewer"
  createdBy: string
  createdAt: Date
  expiresAt: Date
  expired: boolean
}

/** 대기 중 초대(쓰지 않고 거두지 않은 것 · 만료 포함 — 새 링크로 되살림) — 늦게 만든 것부터 */
export async function listInvites(
  db: PrismaClient,
  now = new Date(),
): Promise<InviteRow[]> {
  return db.$queryRaw`
    SELECT i.id::text, i.display_name AS name, i.role::text AS role,
      coalesce(o.display_name, i.created_by) AS "createdBy", i.created_at AS "createdAt",
      i.expires_at AS "expiresAt", i.expires_at <= ${now} AS expired
    FROM invite i LEFT JOIN operator o ON o.id = i.created_by
    WHERE i.used_at IS NULL AND i.revoked_at IS NULL
    ORDER BY i.created_at DESC, i.id
    LIMIT 100`
}
