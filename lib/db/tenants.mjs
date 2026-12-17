// 고객사 목록과 고객사마다의 DB 연결(docs/spec/data-model.md 「연결 구성」).
// 고객사는 환경 변수로만 정한다: TENANTS=a,b · DATABASE_URL_<X>(앱 실행 중) · DIRECT_URL_<X>(마이그레이션).
// PrismaClient는 요청마다 만들지 않고 고객사마다 하나를 만들어 함수 인스턴스가 사는 동안 다시 쓴다.
import { PrismaClient } from "@prisma/client"

const TENANT_ID = /^[a-z][a-z0-9]{0,15}$/

export class TenantConfigError extends Error {
  /** @param {string[]} problems 빠지거나 틀린 환경 변수 이름(값은 담지 않는다) */
  constructor(problems) {
    super(`고객사 설정 오류: ${problems.join(" · ")}`)
    this.name = "TenantConfigError"
    this.problems = problems
  }
}

/**
 * @typedef {{ id: string, databaseUrl: string, directUrl: string }} TenantConfig
 */

/**
 * 환경 변수에서 고객사 목록을 읽는다. 하나라도 빠지면 이름만 모아 던진다(값은 찍지 않는다).
 * @param {Record<string, string | undefined>} [env]
 * @returns {TenantConfig[]}
 */
export function readTenants(env = process.env) {
  /** @type {string[]} */
  const problems = []
  const ids = (env.TENANTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  if (ids.length === 0) problems.push("TENANTS가 비어 있음")
  for (const id of ids)
    if (!TENANT_ID.test(id))
      problems.push(`TENANTS의 「${id}」는 고객사 이름 꼴이 아님`)
  if (new Set(ids).size !== ids.length)
    problems.push("TENANTS에 같은 고객사가 두 번 있음")
  /** @type {TenantConfig[]} */
  const out = []
  for (const id of ids) {
    const key = id.toUpperCase()
    const databaseUrl = env[`DATABASE_URL_${key}`]
    const directUrl = env[`DIRECT_URL_${key}`]
    if (!databaseUrl) problems.push(`DATABASE_URL_${key}가 없음`)
    if (!directUrl) problems.push(`DIRECT_URL_${key}가 없음`)
    if (databaseUrl && directUrl) out.push({ id, databaseUrl, directUrl })
  }
  if (problems.length) throw new TenantConfigError(problems)
  return out
}

/** @type {{ __sssPrisma?: Map<string, PrismaClient> }} */
const g = /** @type {any} */ (globalThis)

/** @returns {Map<string, PrismaClient>} */
function clients() {
  if (!g.__sssPrisma) g.__sssPrisma = new Map()
  return g.__sssPrisma
}

/**
 * 고객사의 PrismaClient. 처음 부를 때 하나 만들고 다시 쓴다.
 * @param {string} tenantId
 * @param {Record<string, string | undefined>} [env]
 */
export function prismaFor(tenantId, env = process.env) {
  const cached = clients().get(tenantId)
  if (cached) return cached
  const t = readTenants(env).find((x) => x.id === tenantId)
  if (!t) throw new TenantConfigError([`모르는 고객사 「${tenantId}」`])
  const client = new PrismaClient({ datasourceUrl: t.databaseUrl })
  clients().set(tenantId, client)
  return client
}

/** 지금 만들어 둔 클라이언트 수(시험용) */
export function clientCount() {
  return clients().size
}

/** 만들어 둔 클라이언트를 모두 닫는다(시험 · 스크립트 끝에서) */
export async function disconnectAll() {
  for (const c of clients().values()) await c.$disconnect()
  clients().clear()
}
