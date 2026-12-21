// 모의 서버의 상태(고객사 DB의 mock 스키마): 계정 확인 · 토큰 · 커서 · 바뀜 · 사고 스위치.
// 고객사는 자격 증명 앞머리의 고객사 표시로 고르고(결정 4-1 ①), 그 DB의 해시로 확인한다 — 표시만 바꾸면 해시가 없어 거절.
import { randomBytes } from "node:crypto"
import { prismaFor, readTenants } from "../db/tenants.mjs"
import { FAULT_TTL_SEC, faultOf, sourceOf } from "./sources.mjs"
import { reject, sameBytes, sha256, token } from "./util.mjs"

/** @typedef {import("@prisma/client").PrismaClient} Db */
/** @typedef {import("./data.mjs").Change} Change */

/**
 * client_id "<고객사>-<브랜드>-<곳>"을 나눈다. 은행은 고객사에 하나라 "<고객사>-bank-k"(브랜드 없음 — 뒤 순서 13)
 * @param {string} clientId
 * @returns {{ tenant: string, brand: string, source: string } | null} 은행은 brand ""
 */
export function parseClientId(clientId) {
  const m = /^([a-z][a-z0-9]{0,15})-(b\d+)-((?:mall|ad|settle)-[a-z])$/.exec(
    clientId,
  )
  if (m) return { tenant: m[1], brand: m[2], source: m[3] }
  const b = /^([a-z][a-z0-9]{0,15})-(bank-[a-z])$/.exec(clientId)
  if (b) return { tenant: b[1], brand: "", source: b[2] }
  return null
}

/** 토큰 "<client_id>.<무작위>"의 앞머리 */
export function clientIdOfToken(/** @type {string} */ tok) {
  const i = tok.indexOf(".")
  return i > 0 ? tok.slice(0, i) : ""
}

/**
 * 자격 증명이 가리키는 고객사 DB. 모르는 고객사 · 다른 곳의 자격이면 401
 * @param {string} clientId
 * @param {string} source 지금 부른 곳
 * @param {string} error 401 본문의 오류 이름
 */
export function dbFor(clientId, source, error) {
  const p = parseClientId(clientId)
  if (!p || p.source !== source) throw reject(401, error)
  let known = false
  try {
    known = readTenants().some((t) => t.id === p.tenant)
  } catch {
    known = false
  }
  if (!known) throw reject(401, error)
  return { db: prismaFor(p.tenant), ...p }
}

/**
 * 계정 비밀 확인
 * @param {Db} db
 * @param {string} clientId
 * @param {string} secret
 */
export async function verifySecret(db, clientId, secret) {
  const acc = await db.mock_account.findUnique({
    where: { client_id: clientId },
  })
  return !!acc && sameBytes(acc.secret_hash, sha256(secret))
}

/**
 * 판매자 센터의 「비밀 다시 만들기」(먼저 순서 8-G — 다시 연결을 데모에서 끝까지 해 보게).
 * 앞 비밀은 바로 못 쓰고(시험 연결 · 새 토큰이 401), 새 비밀은 이 응답에서 한 번만 준다. 없는 계정은 null
 * @param {Db} db
 * @param {string} clientId
 */
export async function rotateSecret(db, clientId) {
  const acc = await db.mock_account.findUnique({
    where: { client_id: clientId },
  })
  if (!acc) return null
  const secret = randomBytes(24).toString("hex")
  await db.mock_account.update({
    where: { client_id: clientId },
    data: {
      secret_hash: sha256(secret),
      hmac_secret: HMAC_SOURCES.includes(acc.source_code) ? secret : null,
    },
  })
  return secret
}

/** HMAC 서명으로 부르는 곳(모의몰 O · 정산서 O) — 비밀 자체를 둔다 */
export const HMAC_SOURCES = ["mall-o", "settle-o"]

/** 모의몰 O · 정산서 O의 HMAC 비밀 */
export async function hmacSecret(
  /** @type {Db} */ db,
  /** @type {string} */ clientId,
) {
  const acc = await db.mock_account.findUnique({
    where: { client_id: clientId },
  })
  return acc?.hmac_secret ?? null
}

/**
 * 토큰 발급
 * @param {Db} db
 * @param {string} clientId
 * @param {"access" | "refresh"} kind
 * @param {number | null} ttlSec null이면 만료 없음
 */
export async function issueToken(db, clientId, kind, ttlSec) {
  const tok = token(clientId)
  const expires_at =
    ttlSec === null ? null : new Date(Date.now() + ttlSec * 1000)
  await db.mock_token.create({
    data: { token_hash: sha256(tok), client_id: clientId, kind, expires_at },
  })
  return { token: tok, expires_at }
}

/**
 * 베어러 토큰 확인 → client_id. 없거나 무효면 401 invalid · 만료면 401 expired
 * @param {Db} db
 * @param {string} tok
 * @param {{ invalid: () => Error, expired: () => Error }} errors
 */
export async function checkAccess(db, tok, errors) {
  const row = await db.mock_token.findUnique({
    where: { token_hash: sha256(tok) },
  })
  if (!row || row.kind !== "access" || row.revoked_at) throw errors.invalid()
  if (row.expires_at && row.expires_at.getTime() <= Date.now())
    throw errors.expired()
  return row.client_id
}

/** 토큰을 지금 만료시킴(사고 F01) */
export async function expireNow(
  /** @type {Db} */ db,
  /** @type {string} */ tok,
) {
  await db.mock_token.updateMany({
    where: { token_hash: sha256(tok) },
    data: { expires_at: new Date() },
  })
}

/**
 * 갱신 토큰이 그 클라이언트의 살아 있는 것인지만 본다(RFC 7662 토큰 조회 — 회전하지 않음 · 시험 연결 먼저 순서 8)
 * @param {import("@prisma/client").PrismaClient} db
 * @param {string} clientId
 * @param {string} refresh
 */
export async function refreshActive(db, clientId, refresh) {
  /** @type {{ n: number }[]} */
  const r = await db.$queryRaw`
    SELECT count(*)::int AS n FROM mock.token
    WHERE token_hash = ${sha256(refresh)} AND client_id = ${clientId} AND kind = 'refresh' AND revoked_at IS NULL`
  return r[0].n > 0
}

/**
 * 갱신 토큰 회전(매체 G): 쓴 갱신 토큰은 바로 무효 · 같은 갱신 토큰으로 동시에 와도 한 번만(행 잠금)
 * @param {Db} db
 * @param {string} refresh
 * @param {number} accessTtlSec
 */
export async function rotateRefresh(db, refresh, accessTtlSec) {
  const hash = sha256(refresh)
  return db.$transaction(
    async (tx) => {
      /** @type {{ client_id: string, revoked_at: Date | null, kind: string }[]} */
      const rows =
        await tx.$queryRaw`SELECT client_id, revoked_at, kind::text AS kind FROM mock.token WHERE token_hash = ${hash} FOR UPDATE`
      const row = rows[0]
      if (!row || row.kind !== "refresh" || row.revoked_at) return null
      await tx.$executeRaw`UPDATE mock.token SET revoked_at = clock_timestamp() WHERE token_hash = ${hash}`
      const access = token(row.client_id)
      const next = token(row.client_id)
      await tx.mock_token.create({
        data: {
          token_hash: sha256(access),
          client_id: row.client_id,
          kind: "access",
          expires_at: new Date(Date.now() + accessTtlSec * 1000),
        },
      })
      await tx.mock_token.create({
        data: {
          token_hash: sha256(next),
          client_id: row.client_id,
          kind: "refresh",
        },
      })
      return { access, refresh: next }
    },
    { timeout: 15000, maxWait: 5000 },
  )
}

/**
 * 한 계정의 바뀜(날짜별 · 먼저 생긴 것부터)
 * @param {Db} db
 * @param {string} clientId
 * @returns {Promise<Map<string, Change[]>>}
 */
export async function changesOf(db, clientId) {
  const rows = await db.mock_change.findMany({
    where: { client_id: clientId },
    orderBy: { id: "asc" },
  })
  /** @type {Map<string, Change[]>} */
  const m = new Map()
  for (const r of rows) {
    const list = m.get(r.day) ?? []
    list.push({
      day: r.day,
      external_id: r.external_id,
      kind: r.kind,
      item: /** @type {any} */ (r.item),
      prev: /** @type {any} */ (r.prev),
    })
    m.set(r.day, list)
  }
  return m
}

/**
 * 바뀜을 더함
 * @param {Db} db
 * @param {string} clientId
 * @param {Change[]} list
 */
export async function addChanges(db, clientId, list) {
  if (list.length === 0) return
  await db.mock_change.createMany({
    data: list.map((c) => ({
      client_id: clientId,
      day: c.day,
      external_id: c.external_id,
      kind: c.kind,
      item: /** @type {any} */ (c.item ?? undefined),
      prev: /** @type {any} */ (c.prev ?? undefined),
    })),
  })
}

/** 이 곳의 모의 계정들(사고 F07은 (고객사, 곳)의 모든 브랜드에 걸림) */
export async function accountsOf(
  /** @type {Db} */ db,
  /** @type {string} */ source,
) {
  return db.mock_account.findMany({
    where: { source_code: source },
    orderBy: { client_id: "asc" },
  })
}

// ── 모의몰 C 커서 ──

/**
 * @param {Db} db
 * @param {{ client_id: string, since: Date, until: Date, cover_end: Date, after_id: bigint }} c
 */
export async function newCursor(db, c) {
  const id = randomBytes(18).toString("base64url")
  await db.mock_cursor.create({ data: { id, ...c } })
  return id
}

export async function getCursor(
  /** @type {Db} */ db,
  /** @type {string} */ id,
) {
  return db.mock_cursor.findUnique({ where: { id } })
}

// ── 사고 스위치 ──

/**
 * @typedef {{ source_code: string, fault: string, param: string | null, remaining: number, fired: number, state: any, expires_at: Date }} FaultRow
 */

/**
 * 켜져 있는 사고(꺼지는 시각 전) — 남은 횟수가 0이어도 상태가 남은 것(F04)은 돌려줌
 * @param {Db} db
 * @param {string} source
 * @returns {Promise<Map<string, FaultRow>>}
 */
export async function faultsOn(db, source) {
  const rows = await db.mock_fault.findMany({
    where: { source_code: source, expires_at: { gt: new Date() } },
  })
  return new Map(rows.map((r) => [r.fault, /** @type {FaultRow} */ (r)]))
}

/**
 * 사고 한 번 일으킴(남은 횟수를 하나 줄임 — 한 문장이라 동시에 와도 횟수를 넘지 않음)
 * @param {Db} db
 * @param {string} source
 * @param {string} fault
 * @returns {Promise<{ param: string | null, remaining: number } | null>}
 */
export async function fire(db, source, fault) {
  /** @type {{ param: string | null, remaining: number }[]} */
  const rows =
    await db.$queryRaw`UPDATE mock.fault SET remaining = remaining - 1, fired = fired + 1
    WHERE source_code = ${source} AND fault = ${fault} AND remaining > 0 AND expires_at > clock_timestamp()
    RETURNING param, remaining`
  return rows[0] ?? null
}

/**
 * 켠 뒤 이 사고가 본 요청 수를 하나 올리고 돌려줌(매체 G의 「두 번째 페이지 요청」)
 * @param {Db} db
 * @param {string} source
 * @param {string} fault
 */
export async function tick(db, source, fault) {
  /** @type {{ seen: number }[]} */
  const rows = await db.$queryRaw`UPDATE mock.fault
    SET state = jsonb_set(state, '{seen}', to_jsonb(COALESCE((state->>'seen')::int, 0) + 1))
    WHERE source_code = ${source} AND fault = ${fault} AND expires_at > clock_timestamp()
    RETURNING COALESCE((state->>'seen')::int, 0) AS seen`
  return rows[0]?.seen ?? 0
}

/**
 * 일부 구간만 응답(사고 F04): 켠 뒤 처음 온 기간에 덮은 끝을 정하고, 그 기간의 모든 페이지가 같은 끝을 받는다.
 * 다른 기간의 요청이 오면 끝난다
 * @param {Db} db
 * @param {string} source
 * @param {string} key 기간을 가리키는 문자열
 * @param {() => string | null} compute 덮은 끝(줄일 수 없으면 null — 이번에는 일으키지 않음)
 * @returns {Promise<string | null>}
 */
export async function partialEnd(db, source, key, compute) {
  const row = (await faultsOn(db, source)).get("partial_range")
  if (!row) return null
  if (row.state?.key === key) return String(row.state.end)
  if (row.remaining > 0) {
    const end = compute()
    if (end === null) return null
    const n = await db.mock_fault.updateMany({
      where: {
        source_code: source,
        fault: "partial_range",
        remaining: { gt: 0 },
      },
      data: { remaining: 0, fired: { increment: 1 }, state: { key, end } },
    })
    return n.count === 1 ? end : partialEnd(db, source, key, compute)
  }
  await db.mock_fault.deleteMany({
    where: { source_code: source, fault: "partial_range" },
  })
  return null
}

/**
 * 사고 켜고 끄기(관리 주소)
 * @param {Db} db
 * @param {string} source
 * @param {string} fault
 * @param {boolean} on
 * @param {string | null} param
 */
export async function setFault(db, source, fault, on, param) {
  const f = faultOf(fault)
  if (!f) throw new Error("모르는 사고")
  if (!on) {
    await db.mock_fault.deleteMany({ where: { source_code: source, fault } })
    return null
  }
  const data = {
    param,
    remaining: f.count(param),
    fired: 0,
    state: {},
    expires_at: new Date(Date.now() + FAULT_TTL_SEC * 1000),
  }
  return db.mock_fault.upsert({
    where: { source_code_fault: { source_code: source, fault } },
    create: { source_code: source, fault, ...data },
    update: data,
  })
}

/** 이 고객사의 사고 스위치 전부(화면용) */
export async function listFaults(/** @type {Db} */ db) {
  const rows = await db.mock_fault.findMany({
    orderBy: [{ source_code: "asc" }, { fault: "asc" }],
  })
  const now = Date.now()
  return rows.map((r) => ({
    source: r.source_code,
    fault: r.fault,
    id: faultOf(r.fault)?.id ?? null,
    param: r.param,
    on: r.expires_at.getTime() > now && r.remaining > 0,
    remaining: r.remaining,
    fired: r.fired,
    expires_at: r.expires_at.toISOString(),
  }))
}

/** 곳 코드가 사고를 지원하는지(은행 · 정산서 사고는 그 종류의 곳만 — 정산서 P와 모의몰 P는 글자가 같음) */
export function supports(
  /** @type {string} */ source,
  /** @type {string} */ fault,
) {
  const s = sourceOf(source)
  const f = faultOf(fault)
  if (!s || !f || !f.sources.includes(s.letter)) return false
  return f.kind ? f.kind === s.kind : s.kind === "sales" || s.kind === "ad"
}
