#!/usr/bin/env node
// 로컬 Docker PostgreSQL에 고객사 DB와 역할을 만든다. 시험 준비(test/setup/db.mjs)와 pnpm dev:local이 쓴다.
//
// 고객사마다: 역할 하나(로그인 · 비밀번호는 돌릴 때마다 무작위) · DB 하나(그 역할이 주인) · PUBLIC의 CONNECT 회수.
// 그래서 고객사 A의 역할로는 B의 DB에 붙지 못한다 — Supabase에서 프로젝트를 나눈 것을 로컬에서 흉내 낸다.
//
// 관리자 연결: DATABASE_URL_TEST(로컬 기본: compose의 127.0.0.1:55432 · CI: 서비스 컨테이너)
import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import pg from "pg"
import { PrismaClient } from "@prisma/client"
import { seedTenant } from "../../lib/db/seed.mjs"
import { migrateOne } from "./migrate.mjs"

const ROOT = join(import.meta.dirname, "../..")
export const LOCAL_ADMIN_URL =
  "postgresql://postgres:postgres@127.0.0.1:55432/sss_test"
const NAME = /^[a-z_][a-z0-9_]{0,62}$/

/**
 * @typedef {{ tenant: string, db: string, role: string }} LocalTarget
 */

/**
 * @param {string} name
 */
function ident(name) {
  if (!NAME.test(name)) throw new Error(`이름 꼴이 아님: ${name}`)
  return `"${name}"`
}

/**
 * 역할 · DB를 만들고(있으면 그대로) 비밀번호를 새로 정한 뒤 마이그레이션 · 시드를 넣는다.
 * @param {{ adminUrl?: string, targets: LocalTarget[], fresh?: boolean, seed?: boolean }} opts
 * @returns {Promise<Record<string, string>>} 고객사 환경 변수(TENANTS · DATABASE_URL_<X> · DIRECT_URL_<X>)
 */
export async function prepareLocal({
  adminUrl = process.env.DATABASE_URL_TEST || LOCAL_ADMIN_URL,
  targets,
  fresh = false,
  seed = true,
}) {
  const admin = new pg.Client({ connectionString: adminUrl })
  await admin.connect()
  /** @type {Record<string, string>} */
  const env = { TENANTS: targets.map((t) => t.tenant).join(",") }
  const base = new URL(adminUrl)
  try {
    for (const t of targets) {
      const password = randomBytes(18).toString("hex")
      await admin.query(
        `DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${t.role}') THEN CREATE ROLE ${ident(t.role)} LOGIN; END IF; END $$`,
      )
      await admin.query(
        `ALTER ROLE ${ident(t.role)} WITH LOGIN PASSWORD '${password}'`,
      )
      if (fresh)
        await admin.query(`DROP DATABASE IF EXISTS ${ident(t.db)} WITH (FORCE)`)
      const exists = await admin.query(
        "SELECT 1 FROM pg_database WHERE datname = $1",
        [t.db],
      )
      if (exists.rowCount === 0)
        await admin.query(
          `CREATE DATABASE ${ident(t.db)} OWNER ${ident(t.role)}`,
        )
      await admin.query(`REVOKE CONNECT ON DATABASE ${ident(t.db)} FROM PUBLIC`)
      const u = new URL(base)
      u.username = t.role
      u.password = password
      u.pathname = `/${t.db}`
      const key = t.tenant.toUpperCase()
      env[`DATABASE_URL_${key}`] = u.toString()
      env[`DIRECT_URL_${key}`] = u.toString()
    }
  } finally {
    await admin.end()
  }
  for (const t of targets) {
    const url = env[`DIRECT_URL_${t.tenant.toUpperCase()}`]
    const r = migrateOne(url)
    if (!r.ok) throw new Error(`고객사 ${t.tenant} 마이그레이션 실패`)
    if (seed) {
      const prisma = new PrismaClient({ datasourceUrl: url })
      try {
        await seedTenant(prisma, t.tenant)
      } finally {
        await prisma.$disconnect()
      }
    }
  }
  return env
}

export const DEV_TARGETS = [
  { tenant: "a", db: "sss_a", role: "sss_a_app" },
  { tenant: "b", db: "sss_b", role: "sss_b_app" },
]
export const TEST_TARGETS = [
  { tenant: "a", db: "sss_test_a", role: "sss_test_a_app" },
  { tenant: "b", db: "sss_test_b", role: "sss_test_b_app" },
]

/**
 * next dev에 넘길 환경 — 앱 출처 · 같은 앱의 모의 서버 주소(결정 D-012) · 모의 관리 키(실행마다 무작위 — 사고 스위치 화면이 씀).
 * 이미 주어진 값(셸 환경)은 그대로 둔다. 예약 비밀(CRON_SECRET)은 넣지 않는다 — 로컬에서는 「지금 수집」으로 돌린다(재현 R-070)
 * @param {Record<string, string | undefined>} base @param {Record<string, string>} db @param {string} port
 * @returns {Record<string, string | undefined>}
 */
export function devEnv(base, db, port) {
  const origin = `http://localhost:${port}`
  return {
    ...base,
    ...db,
    APP_ORIGIN: origin,
    MOCK_BASE_URL: base.MOCK_BASE_URL ?? origin,
    MOCK_ADMIN_KEY: base.MOCK_ADMIN_KEY ?? randomBytes(24).toString("hex"),
  }
}

// pnpm dev:local — 개발 DB를 준비하고(이어 쓰기) 그 연결로 next dev를 띄운다. 비밀번호는 이 실행에서만 쓴다
async function main() {
  const env = await prepareLocal({
    adminUrl: LOCAL_ADMIN_URL,
    targets: DEV_TARGETS,
  })
  const port = process.env.PORT ?? "3000"
  console.log(
    `개발 DB 준비 끝(고객사 ${env.TENANTS}) · http://localhost:${port}`,
  )
  const child = spawn(
    join(ROOT, "node_modules/.bin/next"),
    ["dev", "-p", port],
    {
      cwd: ROOT,
      stdio: "inherit",
      env: /** @type {NodeJS.ProcessEnv} */ (devEnv(process.env, env, port)),
    },
  )
  child.on("exit", (code) => process.exit(code ?? 0))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main()
