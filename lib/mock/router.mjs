// /mock/* 한 곳에서 받는다(app/mock/[...path]/route.ts). 곳마다의 처리는 handlers.mjs, 사고 손잡이는 여기.
// 관리 주소는 서버끼리만 부른다: MOCK_ADMIN_KEY(없으면 모두 거절) · CORS 허용 머리글을 내지 않는다
import { prismaFor, readTenants } from "../db/tenants.mjs"
import { ROUTES, budgetRoute } from "./handlers.mjs"
import { createInbox, receive, view } from "./inbox.mjs"
import { RECON_ROUTES } from "./recon-handlers.mjs"
import { faultOf, sourceOf } from "./sources.mjs"
import { listFaults, rotateSecret, setFault, supports } from "./store.mjs"
import { MockReply, fail, json, sameBytes, sha256 } from "./util.mjs"

/** 관리 키 확인 */
function adminOk(/** @type {Request} */ req) {
  const want = process.env.MOCK_ADMIN_KEY ?? ""
  const h = req.headers.get("authorization") ?? ""
  const got = h.startsWith("Bearer ") ? h.slice(7) : ""
  return want.length >= 16 && sameBytes(sha256(got), sha256(want))
}

function knownTenant(/** @type {unknown} */ id) {
  try {
    return typeof id === "string" && readTenants().some((t) => t.id === id)
  } catch {
    return false
  }
}

/**
 * POST /mock/_admin/faults { tenant, source, fault, on, param? } · GET /mock/_admin/faults?tenant=
 * @param {Request} req
 */
async function admin(req) {
  if (!adminOk(req)) return fail(401, "unauthorized")
  if (req.method === "GET") {
    const tenant = new URL(req.url).searchParams.get("tenant")
    if (!knownTenant(tenant)) return fail(400, "invalid_request")
    return json(200, {
      faults: await listFaults(prismaFor(/** @type {string} */ (tenant))),
    })
  }
  /** @type {any} */
  let b
  try {
    b = await req.json()
  } catch {
    return fail(400, "invalid_request")
  }
  const f = faultOf(String(b?.fault ?? ""))
  const param =
    b?.param === undefined || b?.param === null ? null : String(b.param)
  if (
    !knownTenant(b?.tenant) ||
    !sourceOf(String(b?.source ?? "")) ||
    !f ||
    typeof b?.on !== "boolean" ||
    (param !== null && !f.params.includes(param))
  )
    return fail(400, "invalid_request")
  if (!supports(b.source, f.code)) return fail(400, "unsupported_fault")
  const db = prismaFor(b.tenant)
  await setFault(db, b.source, f.code, b.on, param)
  return json(200, { faults: await listFaults(db) })
}

/** POST /mock/_admin/inbox { tenant } → { key } (모의 수신함 만들기 — 먼저 순서 8) */
async function adminInbox(/** @type {Request} */ req) {
  if (!adminOk(req)) return fail(401, "unauthorized")
  if (req.method !== "POST") return fail(404, "not_found")
  /** @type {any} */
  let b
  try {
    b = await req.json()
  } catch {
    return fail(400, "invalid_request")
  }
  if (!knownTenant(b?.tenant)) return fail(400, "invalid_request")
  return json(201, { key: await createInbox(b.tenant) })
}

/**
 * POST /mock/_admin/credentials { tenant, clientId } → { clientId, secret }
 * 판매자 센터 「비밀 다시 만들기」 — 앞 비밀은 바로 못 씀(먼저 순서 8-G · 다시 연결 데모). 그 고객사에 없는 클라이언트 ID는 404
 */
async function adminCredentials(/** @type {Request} */ req) {
  if (!adminOk(req)) return fail(401, "unauthorized")
  if (req.method !== "POST") return fail(404, "not_found")
  /** @type {any} */
  let b
  try {
    b = await req.json()
  } catch {
    return fail(400, "invalid_request")
  }
  if (
    !knownTenant(b?.tenant) ||
    typeof b?.clientId !== "string" ||
    b.clientId.length === 0 ||
    b.clientId.length > 200
  )
    return fail(400, "invalid_request")
  const secret = await rotateSecret(prismaFor(b.tenant), b.clientId)
  if (secret === null) return fail(404, "not_found")
  return json(200, { clientId: b.clientId, secret })
}

/**
 * @param {Request} req
 * @param {string[]} path /mock/ 뒤의 경로 조각
 */
export async function handleMock(req, path) {
  try {
    if (path[0] === "_admin" && path[1] === "faults" && path.length === 2)
      return await admin(req)
    if (path[0] === "_admin" && path[1] === "inbox" && path.length === 2)
      return await adminInbox(req)
    if (path[0] === "_admin" && path[1] === "credentials" && path.length === 2)
      return await adminCredentials(req)
    if (path[0] === "inbox" && path.length === 2) {
      if (req.method === "POST") return await receive(req, path[1])
      if (req.method === "GET") return await view(req, path[1])
      return fail(404, "not_found")
    }
    const bud = budgetRoute(req, path)
    if (bud) return await bud()
    const route = `${req.method} ${path.join("/")}`
    const fn =
      ROUTES[route] ??
      RECON_ROUTES[/** @type {keyof typeof RECON_ROUTES} */ (route)]
    if (!fn) return fail(404, "not_found")
    return await fn(req)
  } catch (e) {
    if (e instanceof MockReply) return e.res
    // 고객사 DB에 닿지 못함 등 — 오류 코드만 남김(주소 · 문장은 찍지 않음)
    const code =
      /** @type {any} */ (e)?.code ?? /** @type {any} */ (e)?.name ?? "unknown"
    console.error(`mock 오류 ${path[0] ?? "-"} ${code}`)
    return fail(503, "unavailable")
  }
}
