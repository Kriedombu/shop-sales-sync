#!/usr/bin/env node
// Supabase 프로젝트 둘(고객사마다 하나)에 마이그레이션 · 시드를 넣고(migrate), 연결 구성을 확인한다(check).
// 사람이 `pnpm db:migrate:supabase` · `pnpm check:supabase`로 돌린다(scripts/supabase-run.sh가 레포 밖 비밀 파일을
// node --env-file로 넘김 — 이 스크립트도 세션도 그 파일을 열지 않는다). 연결 문자열 · 호스트 · 오류 문장은 찍지 않고
// 「고객사 · 판정 · 오류 코드」만 찍는다. 종료 코드: 0 모두 통과 · 1 하나라도 실패 · 2 설정 오류
//
// check가 보는 것(먼저 순서 3 판정 표 D14 · data-model.md 「연결 구성」)
//   설정 꼴   DATABASE_URL_<X>는 트랜잭션 풀러(6543 · pgbouncer=true · connection_limit=1) · DIRECT_URL_<X>는 세션 풀러(5432)
//   마이그레이션  고객사 DB마다 따로 적용됨(_prisma_migrations가 레포의 마이그레이션 목록과 같음)
//   고객사 표지  각 연결로 보이는 담당자가 그 고객사의 것뿐
//   격리      X의 사용자 · 비밀번호로 Y의 호스트 · DB에 붙으면 거절되거나 X의 데이터만 보임 · Y의 사용자 이름에 X의 비밀번호는 거절
//   한 연결   트랜잭션 풀러를 거친 인터랙티브 트랜잭션이 끝까지 한 물리 연결(pg_backend_pid 같음 · SET LOCAL 값이 이어짐)
//   잠금 끊기  풀러를 거쳐 SET LOCAL lock_timeout이 걸림(잠긴 줄을 기다리다 55P03으로 끊김)
//   DB 쪽 한도  PostgreSQL 판 · 풀러를 거쳐 SET LOCAL idle_in_transaction_session_timeout(17 이상이면 transaction_timeout도)이
//              걸려 멈춘 트랜잭션의 세션이 끊기고, 끊긴 뒤 새 질의가 다시 됨(먼저 순서 5 · 결정 D-013 · C31)
import { readdirSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import pg from "pg"
import { PrismaClient } from "@prisma/client"
import { seedTenant, DEMO_ACCOUNTS } from "../../lib/db/seed.mjs"
import { readTenants, TenantConfigError } from "../../lib/db/tenants.mjs"
import { migrateOne } from "./migrate.mjs"

const ROOT = join(import.meta.dirname, "../..")

/** @typedef {import("../../lib/db/tenants.mjs").TenantConfig} TenantConfig */
/** @typedef {{ name: string, ok: boolean | null, detail: string }} Verdict */

/** 오류에서 코드만(SQLSTATE · Node 오류 코드 · Prisma 코드). 문장에는 호스트가 섞일 수 있어 버린다 */
export function codeOf(/** @type {any} */ e) {
  const meta = e?.meta?.code ?? e?.meta?.driverAdapterError?.cause?.originalCode
  if (typeof meta === "string" && meta !== "N/A") return meta
  if (typeof e?.code === "string") return e.code
  const m = /\b(55P03|28P01|28000|3D000|42501|P\d{4})\b/.exec(
    String(e?.message),
  )
  return m ? m[1] : (e?.name ?? "알 수 없음")
}

/** @param {string} url */
async function query(url, /** @type {string} */ sql) {
  const c = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 10000,
  })
  await c.connect()
  try {
    return (await c.query(sql)).rows
  } finally {
    await c.end()
  }
}

/** 이 고객사의 담당자 ID들(고객사 표지) */
const operatorsOf = (/** @type {string} */ url) =>
  query(url, "select id from operator order by id").then((r) =>
    r.map((x) => String(x.id)),
  )

/** @param {string} tenant */
const expectedOperators = (tenant) =>
  Object.values(DEMO_ACCOUNTS)
    .filter((a) => a.tenant === tenant)
    .map((a) => a.operatorId)
    .sort()

/** 레포의 마이그레이션 이름 */
export function repoMigrations() {
  return readdirSync(join(ROOT, "prisma/migrations"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
}

/** @param {string} url @param {(u: URL) => void} edit */
function withUrl(url, edit) {
  const u = new URL(url)
  edit(u)
  return u.toString()
}

/**
 * @param {TenantConfig[]} tenants
 * @param {{ expectPooler?: boolean }} [opts] expectPooler: 풀러 포트 · 옵션을 본다(로컬 PostgreSQL에서는 끔)
 * @returns {Promise<Verdict[]>}
 */
export async function checkSupabase(tenants, { expectPooler = true } = {}) {
  /** @type {Verdict[]} */
  const out = []
  const push = (/** @type {Verdict} */ v) => out.push(v)

  // 설정 꼴
  for (const t of tenants) {
    if (!expectPooler) {
      push({
        name: `설정 꼴 · 고객사 ${t.id}`,
        ok: null,
        detail: "건너뜀(로컬)",
      })
      continue
    }
    const run = new URL(t.databaseUrl)
    const mig = new URL(t.directUrl)
    const bad = []
    if (run.port !== "6543") bad.push("DATABASE_URL 포트가 6543 아님")
    if (run.searchParams.get("pgbouncer") !== "true")
      bad.push("DATABASE_URL에 pgbouncer=true 없음")
    if (run.searchParams.get("connection_limit") !== "1")
      bad.push("DATABASE_URL에 connection_limit=1 없음")
    if (mig.port !== "5432") bad.push("DIRECT_URL 포트가 5432 아님")
    push({
      name: `설정 꼴 · 고객사 ${t.id}`,
      ok: bad.length === 0,
      detail: bad.join(" · ") || "트랜잭션 풀러 6543 · 세션 풀러 5432",
    })
  }

  // 마이그레이션 따로
  const want = repoMigrations()
  for (const t of tenants) {
    try {
      const rows = await query(
        t.directUrl,
        "select migration_name from _prisma_migrations where finished_at is not null and rolled_back_at is null order by migration_name",
      )
      const got = rows.map((r) => String(r.migration_name))
      const same = JSON.stringify(got) === JSON.stringify(want)
      push({
        name: `마이그레이션 · 고객사 ${t.id}`,
        ok: same,
        detail: same
          ? `${got.length}개 모두 적용`
          : `레포 ${want.length}개 중 적용 ${want.filter((w) => got.includes(w)).length}개 · 레포에 없는 것 ${got.filter((g) => !want.includes(g)).length}개`,
      })
    } catch (e) {
      push({
        name: `마이그레이션 · 고객사 ${t.id}`,
        ok: false,
        detail: `오류 ${codeOf(e)}`,
      })
    }
  }

  // 고객사 표지(실행 연결 · 마이그레이션 연결 모두)
  for (const t of tenants)
    for (const [kind, url] of /** @type {const} */ ([
      ["실행 연결", t.databaseUrl],
      ["마이그레이션 연결", t.directUrl],
    ])) {
      const name = `고객사 표지 · 고객사 ${t.id} · ${kind}`
      try {
        const got = await operatorsOf(url)
        const same =
          JSON.stringify(got) === JSON.stringify(expectedOperators(t.id))
        push({
          name,
          ok: same,
          detail: same
            ? "이 고객사 담당자만 보임"
            : `담당자가 다름(${got.length}명)`,
        })
      } catch (e) {
        push({ name, ok: false, detail: `오류 ${codeOf(e)}` })
      }
    }

  // 격리
  for (const x of tenants)
    for (const y of tenants) {
      if (x.id === y.id) continue
      const xu = new URL(x.directUrl)
      const yu = new URL(y.directUrl)
      // X의 사용자 · 비밀번호 + Y의 호스트 · 포트 · DB
      const crossHost = withUrl(y.directUrl, (u) => {
        u.username = xu.username
        u.password = xu.password
      })
      let name = `격리 · ${x.id}의 자격으로 ${y.id}의 호스트 · DB`
      try {
        const got = await operatorsOf(crossHost)
        const mine =
          JSON.stringify(got) === JSON.stringify(expectedOperators(x.id))
        push({
          name,
          ok: mine,
          detail: mine
            ? `붙었지만 ${x.id}의 데이터만 보임`
            : `${y.id}의 데이터가 보임`,
        })
      } catch (e) {
        push({ name, ok: true, detail: `거절(${codeOf(e)})` })
      }
      // Y의 사용자 이름 + X의 비밀번호
      const wrongPass = withUrl(y.directUrl, (u) => {
        u.password = xu.password
      })
      name = `격리 · ${y.id}의 사용자 이름에 ${x.id}의 비밀번호`
      if (xu.password === yu.password) {
        push({ name, ok: false, detail: "두 고객사의 비밀번호가 같음" })
        continue
      }
      try {
        await operatorsOf(wrongPass)
        push({ name, ok: false, detail: "붙음" })
      } catch (e) {
        push({ name, ok: true, detail: `거절(${codeOf(e)})` })
      }
    }

  // 한 연결 · 잠금 끊기 — 실행 연결(트랜잭션 풀러)로
  for (const t of tenants) {
    out.push(await sameBackend(t))
    out.push(await lockTimeout(t))
    out.push(await dbLimits(t))
  }
  return out
}

/** 인터랙티브 트랜잭션 셋을 동시에 — 저마다 처음 · 끝 pg_backend_pid가 같고 SET LOCAL 값이 이어지는지 */
async function sameBackend(/** @type {TenantConfig} */ t) {
  const name = `한 연결 · 고객사 ${t.id}`
  const clients = [0, 1, 2].map(
    () => new PrismaClient({ datasourceUrl: t.databaseUrl }),
  )
  try {
    // allSettled: 하나가 먼저 실패해도 셋이 모두 끝난 뒤에 끊는다 — 연결을 시작하는 중인 클라이언트의 $disconnect()는
    // 그 시작의 오류(로그인 실패 등)를 다시 던져 check 전체가 죽는다(2026-12-18 08:44)
    const settled = await Promise.allSettled(
      clients.map((p) =>
        p.$transaction(
          async (tx) => {
            const a = await tx.$queryRawUnsafe("select pg_backend_pid() as pid")
            await tx.$executeRawUnsafe("set local lock_timeout = '1s'")
            await tx.$executeRawUnsafe("select pg_sleep(0.3)")
            const b = await tx.$queryRawUnsafe(
              "select pg_backend_pid() as pid, current_setting('lock_timeout') as lt",
            )
            const first = /** @type {any[]} */ (a)[0]
            const last = /** @type {any[]} */ (b)[0]
            return { same: first.pid === last.pid, lt: String(last.lt) }
          },
          { timeout: 15000, maxWait: 5000 },
        ),
      ),
    )
    const failed = settled.find((r) => r.status === "rejected")
    if (failed) throw failed.reason
    const rounds = settled.map(
      (r) =>
        /** @type {PromiseFulfilledResult<{ same: boolean, lt: string }>} */ (r)
          .value,
    )
    const ok = rounds.every((r) => r.same && r.lt === "1s")
    return {
      name,
      ok,
      detail: ok
        ? "트랜잭션 3개 모두 처음 · 끝 연결 같음 · SET LOCAL 이어짐"
        : `연결 바뀜 ${rounds.filter((r) => !r.same).length} · SET LOCAL 끊김 ${rounds.filter((r) => r.lt !== "1s").length}`,
    }
  } catch (e) {
    return { name, ok: false, detail: `오류 ${codeOf(e)}` }
  } finally {
    await Promise.all(clients.map((c) => c.$disconnect()))
  }
}

/**
 * DB 쪽 트랜잭션 한도(결정 D-013): 클라이언트가 멈춘 트랜잭션을 DB가 끊는가 · 끊긴 뒤 다시 되는가.
 * 멈춤은 트랜잭션 안에서 클라이언트가 질의를 보내지 않고 기다리는 것으로 흉내 낸다
 * @param {TenantConfig} t
 * @returns {Promise<Verdict>}
 */
export async function dbLimits(t) {
  const name = `판 · DB 쪽 한도 · 고객사 ${t.id}`
  const c = new PrismaClient({ datasourceUrl: t.databaseUrl })
  /** 멈춘 트랜잭션 하나: 한도를 걸고 → 클라이언트가 2.5초 놂 → 다음 질의 */
  const stall = async (/** @type {string} */ setting) => {
    const started = Date.now()
    try {
      await c.$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe(`set local ${setting} = '1s'`)
          await new Promise((r) => setTimeout(r, 2500))
          await tx.$queryRawUnsafe("select 1")
        },
        { timeout: 15000, maxWait: 5000 },
      )
      return { cut: false, code: "끊기지 않음", ms: Date.now() - started }
    } catch (e) {
      return { cut: true, code: codeOf(e), ms: Date.now() - started }
    }
  }
  /** 끊긴 뒤 다시 되는가(몇 번째 질의에서) */
  const again = async () => {
    for (let i = 1; i <= 3; i++) {
      try {
        await c.$queryRawUnsafe("select 1")
        return i
      } catch {
        // 끊긴 연결을 버리고 새로 붙음
      }
    }
    return 0
  }
  try {
    /** @type {{ v: number, s: string }[]} */
    const v = await c.$queryRawUnsafe(
      "select current_setting('server_version_num')::int as v, current_setting('server_version') as s",
    )
    const pg17 = v[0].v >= 170000
    const idle = await stall("idle_in_transaction_session_timeout")
    const idleAgain = await again()
    const tx = pg17 ? await stall("transaction_timeout") : null
    const txAgain = pg17 ? await again() : null
    const ok =
      idle.cut &&
      idleAgain > 0 &&
      (!pg17 || (tx?.cut === true && (txAgain ?? 0) > 0))
    const part = (
      /** @type {string} */ label,
      /** @type {any} */ r,
      /** @type {number | null} */ n,
    ) =>
      `${label} ${r.cut ? `끊김(${r.code} · ${(r.ms / 1000).toFixed(1)}초)` : "끊기지 않음"} · 다시 ${n ? `${n}번째 질의에 됨` : "안 됨"}`
    return {
      name,
      ok,
      detail: [
        `PostgreSQL ${v[0].s.split(" ")[0]}`,
        part("idle_in_transaction_session_timeout", idle, idleAgain),
        tx
          ? part("transaction_timeout", tx, txAgain)
          : "transaction_timeout 없음(17 미만 — idle 한도만 씀)",
      ].join(" · "),
    }
  } catch (e) {
    return { name, ok: false, detail: `오류 ${codeOf(e)}` }
  } finally {
    await c.$disconnect()
  }
}

/** 한 트랜잭션이 담당자 줄을 잠근 채 기다리고, 다른 트랜잭션이 SET LOCAL lock_timeout '1s'로 같은 줄을 잠그려 함 → 55P03 */
async function lockTimeout(/** @type {TenantConfig} */ t) {
  const name = `잠금 끊기 · 고객사 ${t.id}`
  const holder = new PrismaClient({ datasourceUrl: t.databaseUrl })
  const waiter = new PrismaClient({ datasourceUrl: t.databaseUrl })
  const id = expectedOperators(t.id)[0]
  /** @type {() => void} */ let locked = () => {}
  const isLocked = new Promise((r) => (locked = () => r(undefined)))
  try {
    const hold = holder.$transaction(
      async (tx) => {
        await tx.$queryRawUnsafe(
          "select id from operator where id = $1 for update",
          id,
        )
        locked()
        await tx.$executeRawUnsafe("select pg_sleep(4)")
      },
      { timeout: 15000, maxWait: 5000 },
    )
    // hold가 잠그기 전에 실패하면(로그인 실패 등) 그 거절을 여기서 받는다 — isLocked만 기다리면 아무도 받지 않은 거절로 프로세스가 죽는다
    await Promise.race([isLocked, hold])
    const started = Date.now()
    /** @type {string} */ let result
    try {
      await waiter.$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe("set local lock_timeout = '1s'")
          await tx.$queryRawUnsafe(
            "select id from operator where id = $1 for update",
            id,
          )
        },
        { timeout: 15000, maxWait: 5000 },
      )
      result = "잠금을 얻음(끊기지 않음)"
    } catch (e) {
      result = codeOf(e)
    }
    const waited = Date.now() - started
    await hold
    const ok = result === "55P03" && waited < 3500
    return {
      name,
      ok,
      detail: ok
        ? `${(waited / 1000).toFixed(1)}초 만에 55P03으로 끊김`
        : `${result} · ${(waited / 1000).toFixed(1)}초`,
    }
  } catch (e) {
    return { name, ok: false, detail: `오류 ${codeOf(e)}` }
  } finally {
    await holder.$disconnect()
    await waiter.$disconnect()
  }
}

/** @param {TenantConfig[]} tenants */
async function migrateAll(tenants) {
  let failed = 0
  for (const t of tenants) {
    const r = migrateOne(t.directUrl)
    if (!r.ok) {
      failed++
      const code = /\bP\d{4}\b/.exec(r.output)?.[0] ?? "알 수 없음"
      console.log(`고객사 ${t.id}: 마이그레이션 실패(${code})`)
      continue
    }
    const prisma = new PrismaClient({ datasourceUrl: t.directUrl })
    try {
      await seedTenant(prisma, t.id)
      console.log(
        `고객사 ${t.id}: 마이그레이션 적용 ${r.applied < 0 ? "?" : r.applied}건 · 시드 끝`,
      )
    } catch (e) {
      failed++
      console.log(`고객사 ${t.id}: 시드 실패(${codeOf(e)})`)
    } finally {
      await prisma.$disconnect()
    }
  }
  return failed
}

async function main() {
  const mode = process.argv[2]
  if (mode !== "migrate" && mode !== "check") {
    console.log("쓰는 법: supabase.mjs migrate | check")
    process.exit(2)
  }
  let tenants
  try {
    tenants = readTenants()
  } catch (e) {
    if (e instanceof TenantConfigError) {
      console.log(e.message)
      process.exit(2)
    }
    throw e
  }
  console.log(
    `${mode === "migrate" ? "마이그레이션 · 시드" : "연결 확인"} — 고객사 ${tenants.map((t) => t.id).join(" · ")}`,
  )
  if (mode === "migrate") process.exit((await migrateAll(tenants)) ? 1 : 0)
  const verdicts = await checkSupabase(tenants)
  for (const v of verdicts)
    console.log(
      `${v.ok === null ? "—" : v.ok ? "통과" : "실패"} · ${v.name} · ${v.detail}`,
    )
  const failed = verdicts.filter((v) => v.ok === false).length
  console.log(failed ? `실패 ${failed}건` : "모두 통과")
  process.exit(failed ? 1 : 0)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main()
