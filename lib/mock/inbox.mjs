// 모의 수신함(먼저 순서 8 · 결정 8-4 ① · docs/spec/api.md 「모의 수신함」): 앱이 보낸 웹훅을 쌓고 주소를 아는 사람에게 보인다.
// 키 `<고객사>-<난수 22자>` — DB에는 SHA-256 해시만(mock.inbox_key). 같은 Idempotency-Key는 한 번만 쌓는다.
// 앱은 이 파일 · mock 표를 읽지 않고 HTTP로만 부른다(M15)
import { randomBytes } from "node:crypto"
import { prismaFor, readTenants } from "../db/tenants.mjs"
import { fail, json, sha256 } from "./util.mjs"

/** 받는 본문 한도 */
export const INBOX_MAX_BYTES = 64_000
/** 보기 목록 길이 */
export const INBOX_LIST = 50
/** 머리글 중 남기지 않는 것(자격 증명이 될 수 있음) */
const DROP_HEADERS = new Set(["cookie", "authorization", "proxy-authorization"])

const KEY_RE = /^([a-z][a-z0-9]{0,15})-([A-Za-z0-9_-]{22})$/

/** 키 → 고객사 DB(모르는 꼴 · 고객사면 null) */
function dbOfKey(/** @type {string} */ key) {
  const m = KEY_RE.exec(key)
  if (!m) return null
  try {
    if (!readTenants().some((t) => t.id === m[1])) return null
  } catch {
    return null
  }
  return prismaFor(m[1])
}

/** 키가 만들어진 것인지 */
async function known(
  /** @type {import("@prisma/client").PrismaClient} */ db,
  /** @type {Buffer} */ hash,
) {
  /** @type {{ n: number }[]} */
  const r =
    await db.$queryRaw`SELECT count(*)::int AS n FROM mock.inbox_key WHERE key_hash = ${hash}`
  return r[0].n > 0
}

/** 관리 주소: 새 수신함(고객사 이름은 관리 키를 확인한 뒤 router가 넘김) */
export async function createInbox(/** @type {string} */ tenant) {
  const key = `${tenant}-${randomBytes(16).toString("base64url").slice(0, 22)}`
  await prismaFor(tenant).$executeRaw`
    INSERT INTO mock.inbox_key (key_hash) VALUES (${sha256(key)})`
  return key
}

const isStr = (/** @type {unknown} */ v) => typeof v === "string"

/**
 * POST /mock/inbox/<키> — 201 처음 · 200 같은 키 · 404 모르는 키 · 400 꼴이 다름 · 413 너무 큼
 * @param {Request} req
 * @param {string} key
 */
export async function receive(req, key) {
  const db = dbOfKey(key)
  if (!db) return fail(404, "not_found")
  const hash = sha256(key)
  if (!(await known(db, hash))) return fail(404, "not_found")
  const idem = req.headers.get("idempotency-key") ?? ""
  if (idem === "" || idem.length > 200)
    return fail(400, "idempotency_key_required")
  const text = await req.text()
  if (Buffer.byteLength(text) > INBOX_MAX_BYTES)
    return fail(413, "payload_too_large")
  /** @type {any} */
  let b
  try {
    b = JSON.parse(text)
  } catch {
    return fail(400, "invalid_body")
  }
  if (
    !b ||
    typeof b !== "object" ||
    !isStr(b.kind) ||
    !isStr(b.title) ||
    !isStr(b.body) ||
    !isStr(b.created_at) ||
    !b.subject ||
    typeof b.subject !== "object"
  )
    return fail(400, "invalid_body")
  /** @type {Record<string, string>} */
  const headers = {}
  req.headers.forEach((v, k) => {
    if (!DROP_HEADERS.has(k)) headers[k] = v
  })
  /** @type {{ id: string }[]} */
  const r = await db.$queryRaw`
    INSERT INTO mock.inbox (key_hash, idem_key, headers, body)
    VALUES (${hash}, ${idem}, ${JSON.stringify(headers)}::jsonb, ${JSON.stringify(b)}::jsonb)
    ON CONFLICT (key_hash, idem_key) DO NOTHING RETURNING id::text`
  return json(r[0] ? 201 : 200, { stored: Boolean(r[0]) })
}

/**
 * GET /mock/inbox/<키>[?id=N] — 최근 50개 · id를 주면 그 하나의 머리글 · 본문
 * @param {Request} req
 * @param {string} key
 */
export async function view(req, key) {
  const db = dbOfKey(key)
  if (!db) return fail(404, "not_found")
  const hash = sha256(key)
  if (!(await known(db, hash))) return fail(404, "not_found")
  const id = new URL(req.url).searchParams.get("id")
  if (id !== null) {
    if (!/^\d{1,18}$/.test(id)) return fail(404, "not_found")
    /** @type {{ id: string, idem_key: string, headers: unknown, body: unknown, received_at: Date }[]} */
    const one = await db.$queryRaw`
      SELECT id::text, idem_key, headers, body, received_at FROM mock.inbox
      WHERE key_hash = ${hash} AND id = ${id}::bigint`
    if (!one[0]) return fail(404, "not_found")
    return json(200, {
      item: { ...one[0], received_at: one[0].received_at.toISOString() },
    })
  }
  /** @type {{ id: string, idem_key: string, kind: string, title: string, received_at: Date }[]} */
  const rows = await db.$queryRaw`
    SELECT id::text, idem_key, body->>'kind' AS kind, body->>'title' AS title, received_at FROM mock.inbox
    WHERE key_hash = ${hash} ORDER BY received_at DESC, id DESC LIMIT ${INBOX_LIST}`
  return json(200, {
    items: rows.map((r) => ({
      ...r,
      received_at: r.received_at.toISOString(),
    })),
  })
}
