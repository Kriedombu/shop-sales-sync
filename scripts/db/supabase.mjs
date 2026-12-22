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
// recollect-all(결정 7-1 ① · 먼저 순서 7-I): 모의 계약에 칸(상품 · 전환 매출)을 더해 내용 해시가 바뀌었으므로, 두 프로젝트의
//   수집 데이터(lib/db/tables.mjs CLEAR_COLLECTED_SQL — 연결 정보 · 계정 · 설정은 남김)를 비우고 모의 데이터 60일을 처음부터 다시 받는다.
//   모의 서버는 이 기계에서 빌드한 앱(next start)을 띄워 쓴다(배포 전). 판정: 큐가 다 비고 끝내 실패 0 · 충돌 0 · 집계 견줌 0줄
//   DB 쪽 한도  PostgreSQL 판 · 풀러를 거쳐 SET LOCAL idle_in_transaction_session_timeout(17 이상이면 transaction_timeout도)이
//              걸려 멈춘 트랜잭션의 세션이 끊기고, 끊긴 뒤 새 질의가 다시 됨(먼저 순서 5 · 결정 D-013 · C31)
import { spawn } from "node:child_process"
import { randomBytes, randomUUID } from "node:crypto"
import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import pg from "pg"
import { PrismaClient } from "@prisma/client"
import { seedTenant, DEMO_ACCOUNTS } from "../../lib/db/seed.mjs"
import { readTenants, TenantConfigError } from "../../lib/db/tenants.mjs"
import { migrateOne } from "./migrate.mjs"
import { enqueue } from "../../lib/collect/queue.mjs"
import { runContext, runTenant } from "../../lib/collect/run.mjs"
import { TOTALS_DIFF_SQL } from "../../lib/collect/totals.mjs"
import { CLEAR_COLLECTED_SQL } from "../../lib/db/tables.mjs"
import { runReconChecks } from "../deploy/recon-check.mjs"
import { assertPortFree } from "../lib/port-free.mjs"
import { stopProc } from "../lib/stop-proc.mjs"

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
  query(url, "select id from operator where kind <> 'system' order by id").then(
    (r) => r.map((x) => String(x.id)),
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

const RECOLLECT_PORT = 3994
const MOCK_DAYS = 60

/**
 * 켜진 사고 스위치를 끄는 함수(모의 서버 관리 API — 표를 직접 만지지 않음 · M15) — only가 있으면 그 곳들만 · 끈 수를 돌려줌
 * @param {string} base @param {string} adminKey
 * @returns {(tenant: string, only?: (source: string) => boolean) => Promise<number>}
 */
export function mockFaultsOff(base, adminKey) {
  return async (tenant, only) => {
    const h = { Authorization: `Bearer ${adminKey}` }
    const r = await fetch(`${base}/mock/_admin/faults?tenant=${tenant}`, {
      headers: h,
    })
    if (r.status !== 200) throw new Error(`사고 목록 ${r.status}`)
    const on = (await r.json()).faults.filter(
      (/** @type {any} */ f) => f.on && (!only || only(f.source)),
    )
    for (const f of on) {
      const off = await fetch(`${base}/mock/_admin/faults`, {
        method: "POST",
        headers: { ...h, "Content-Type": "application/json" },
        body: JSON.stringify({
          tenant,
          source: f.source,
          fault: f.fault,
          on: false,
          ...(f.param ? { param: f.param } : {}),
        }),
      })
      if (off.status !== 200) throw new Error(`사고 끄기 ${off.status}`)
    }
    return on.length
  }
}

/** 빌드한 앱을 모의 서버로 띄움(고객사 연결은 이 프로세스의 환경 변수 그대로) */
async function startMock() {
  if (!existsSync(join(ROOT, ".next/BUILD_ID")))
    throw new Error("빌드가 없음(pnpm build 뒤 다시)")
  await assertPortFree(RECOLLECT_PORT)
  const base = `http://127.0.0.1:${RECOLLECT_PORT}`
  const adminKey = randomBytes(24).toString("hex")
  const server = spawn(
    join(ROOT, "node_modules/.bin/next"),
    ["start", "-p", String(RECOLLECT_PORT), "-H", "127.0.0.1"],
    {
      cwd: ROOT,
      stdio: ["ignore", "ignore", "ignore"],
      env: {
        ...process.env,
        APP_ORIGIN: base,
        MOCK_ADMIN_KEY: adminKey,
        MOCK_BASE_URL: base,
      },
    },
  )
  const end = Date.now() + 60000
  for (;;) {
    if ((await fetch(`${base}/login`).catch(() => null))?.status === 200) break
    if (Date.now() > end) {
      await stopProc(server)
      throw new Error("60초 안에 모의 서버가 뜨지 않음")
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  const faultsOff = mockFaultsOff(base, adminKey)
  return { base, faultsOff, stop: () => stopProc(server) }
}

/** 수집 데이터의 크기 · 판정 재료 @param {string} url */
const collectedOf = async (url) =>
  (
    await query(
      url,
      `SELECT (SELECT count(*) FROM raw_record)::int AS raw,
         (SELECT count(*) FROM current_version)::int AS current,
         (SELECT count(*) FROM version_conflict)::int AS conflicts,
         (SELECT count(*) FROM daily_total)::int AS totals,
         (SELECT count(*) FROM collect_job WHERE status IN ('queued', 'running', 'retry_wait'))::int AS open_jobs,
         (SELECT count(*) FROM collect_job WHERE status = 'failed_final')::int AS failed`,
    )
  )[0]

/**
 * 고객사마다: 비우기 → 60일 작업 → 큐가 빌 때까지 실행 → 판정
 * @param {TenantConfig[]} tenants
 * @param {number} [now]
 */
export async function recollectAll(tenants, now = Date.now()) {
  const mock = await startMock()
  let failed = 0
  try {
    for (const t of tenants) {
      const before = await collectedOf(t.directUrl)
      console.log(
        `고객사 ${t.id}: 비우기 전 원본 ${before.raw} · 지금 판 ${before.current} · 충돌 ${before.conflicts} · 집계 ${before.totals}`,
      )
      await query(t.directUrl, CLEAR_COLLECTED_SQL)
      const faults = await mock.faultsOff(t.id)
      if (faults)
        console.log(`고객사 ${t.id}: 켜져 있던 모의 사고 ${faults}개를 끔`)
      const prisma = new PrismaClient({ datasourceUrl: t.databaseUrl })
      try {
        const requestId = `recollect-all-${randomUUID()}`
        // 모의 데이터가 있는 날(오늘 포함 60일 — 모의 계약)의 첫날 한국 0시
        const today = Date.parse(
          `${new Date(now + 9 * 3600000).toISOString().slice(0, 10)}T00:00:00Z`,
        )
        const from = new Date(today - (MOCK_DAYS - 1) * 86400000 - 9 * 3600000)

        const e = await enqueue(prisma, {
          kind: "manual",
          requestId,
          now,
          window: { from, to: new Date(now) },
        })
        let rounds = 0
        let r = { done: 0, waiting: 1 }
        while (r.waiting > 0 && rounds < 40) {
          r = await runTenant(
            runContext(prisma, t.id, `${requestId}-${++rounds}`, {
              baseUrl: mock.base,
            }),
          )
        }
        const after = await collectedOf(t.directUrl)
        const diff = (await query(t.directUrl, TOTALS_DIFF_SQL)).length
        const ok =
          after.open_jobs === 0 &&
          after.failed === 0 &&
          after.conflicts === 0 &&
          after.raw > 0 &&
          diff === 0
        if (!ok) failed++
        console.log(
          `${ok ? "통과" : "실패"} · 고객사 ${t.id}: 작업 ${e.enqueued}개 · 실행 ${rounds}번 · 남은 작업 ${after.open_jobs} · 끝내 실패 ${after.failed} · 원본 ${after.raw} · 지금 판 ${after.current} · 충돌 ${after.conflicts} · 집계 ${after.totals} · 집계 견줌 차이 ${diff}줄`,
        )
      } catch (e) {
        failed++
        console.log(`실패 · 고객사 ${t.id}: 오류 ${codeOf(e)}`)
      } finally {
        await prisma.$disconnect()
      }
    }
  } finally {
    await mock.stop()
  }
  return failed
}

/** 은행 · 정산서를 받는 날 수 — 대조 DB 시험(test/db/recon.test.mjs WIN · T-90 「안 맞음 0」)과 같은 62일. 모의 계약 60일보다 앞에서
 *  시작해야 창 첫머리에 발행된 정산서가 빠져 그 입금이 「정산서 없는 입금」이 되지 않는다 */
export const RECON_BACKFILL_DAYS = 62

/**
 * recollect-recon(뒤 순서 13-G): 마이그레이션 · 시드가 새로 만든 은행 · 정산서 계정만 모의 데이터 RECON_BACKFILL_DAYS(62)일을 받는다(비우지 않음).
 * 예약 수집은 지난 7일만 받으므로 그대로 두면 7일보다 앞서 발행돼 이번 주에 지급된 정산서가 없어 그 입금이 「정산서 없는 입금」으로
 * 잘못 뜬다(시험은 62일을 받고 안 맞음 0 — test/db/recon.test.mjs T-90). 다시 셈은 작업이 끝날 때마다 돌고, 끝에 배포 뒤 확인과
 * 같은 대조 검사(scripts/deploy/recon-check.mjs — 예약 줄은 뺌)로 판정한다. 은행 · 정산서 곳에 켜진 모의 사고만 끈다
 * @param {TenantConfig[]} tenants
 * @param {{ now?: number, days?: number, mock?: { base: string, faultsOff?: (tenant: string, only?: (s: string) => boolean) => Promise<number>, stop?: () => Promise<void> } }} [o]
 *   mock: 시험이 띄운 모의 서버(없으면 이 기계에서 빌드한 앱을 띄움) · days: 받는 날 수(시험의 위반 주입만 바꿈)
 */
export async function recollectRecon(tenants, o = {}) {
  const now = o.now ?? Date.now()
  const days = o.days ?? RECON_BACKFILL_DAYS
  const mock = o.mock ?? (await startMock())
  const recon = (/** @type {string} */ s) => /^(bank|settle)-/.test(s)
  let failed = 0
  try {
    for (const t of tenants) {
      const faults = mock.faultsOff ? await mock.faultsOff(t.id, recon) : 0
      if (faults)
        console.log(
          `고객사 ${t.id}: 은행 · 정산서에 켜져 있던 모의 사고 ${faults}개를 끔`,
        )
      const prisma = new PrismaClient({ datasourceUrl: t.databaseUrl })
      try {
        /** @type {{ id: string }[]} */
        const accounts = await prisma.$queryRaw`
          SELECT a.id::text FROM source_account a JOIN source s ON s.code = a.source_code
           WHERE s.kind IN ('bank', 'settlement') ORDER BY a.source_code, a.brand_id`
        const requestId = `recollect-recon-${randomUUID()}`
        const today = Date.parse(
          `${new Date(now + 9 * 3600000).toISOString().slice(0, 10)}T00:00:00Z`,
        )
        const from = new Date(today - days * 86400000 - 9 * 3600000)
        const e = await enqueue(prisma, {
          kind: "manual",
          requestId,
          now,
          accountIds: accounts.map((a) => a.id),
          window: { from, to: new Date(now) },
        })
        let rounds = 0
        let r = { done: 0, waiting: 1 }
        while (r.waiting > 0 && rounds < 40) {
          r = await runTenant(
            runContext(prisma, t.id, `${requestId}-${++rounds}`, {
              baseUrl: mock.base,
            }),
          )
        }
        /** @type {{ open: number, failed: number }[]} */
        const [jobs] = await prisma.$queryRaw`
          SELECT count(*) FILTER (WHERE status IN ('queued', 'running', 'retry_wait'))::int AS open,
                 count(*) FILTER (WHERE status = 'failed_final')::int AS failed
            FROM collect_job j JOIN trigger_log l ON l.id = j.trigger_id WHERE l.request_id = ${requestId}`
        const c = new pg.Client({ connectionString: t.directUrl })
        await c.connect()
        const checks = await runReconChecks(c, new Date(0)).finally(() =>
          c.end(),
        )
        const bad = checks.filter((k) => k.id !== "recon-cron" && !k.ok)
        // 사고를 끈 처음 받기 — 안 맞음은 0이어야 함(받는 날이 모자라면 창 첫머리 입금이 「정산서 없는 입금」으로 뜸)
        /** @type {{ n: number }[]} */
        const [open] = await prisma.$queryRaw`
          SELECT count(*)::int AS n FROM recon_case
           WHERE status IN ('missing', 'amount_diff', 'duplicate', 'ambiguous', 'no_statement') AND resolved_at IS NULL`
        const ok =
          accounts.length > 0 &&
          e.enqueued === accounts.length &&
          jobs.open === 0 &&
          jobs.failed === 0 &&
          open.n === 0 &&
          bad.length === 0
        if (!ok) failed++
        console.log(
          `${ok ? "통과" : "실패"} · 고객사 ${t.id}: 은행 · 정산서 계정 ${accounts.length}개 · 작업 ${e.enqueued}개 · 실행 ${rounds}번 · 남은 작업 ${jobs.open} · 끝내 실패 ${jobs.failed} · 안 맞음(처리 전) ${open.n}`,
        )
        for (const k of checks)
          if (k.id !== "recon-cron")
            console.log(`  ${k.ok ? "✓" : "✗"} ${k.label} — ${k.detail}`)
      } catch (e) {
        failed++
        console.log(`실패 · 고객사 ${t.id}: 오류 ${codeOf(e)}`)
      } finally {
        await prisma.$disconnect()
      }
    }
  } finally {
    if (!o.mock) await mock.stop?.()
  }
  return failed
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
  if (
    !["migrate", "check", "recollect-all", "recollect-recon"].includes(mode)
  ) {
    console.log(
      "쓰는 법: supabase.mjs migrate | check | recollect-all | recollect-recon",
    )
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
    `${
      {
        migrate: "마이그레이션 · 시드",
        check: "연결 확인",
        "recollect-all": "수집 데이터 비우고 처음부터 다시 받기(60일)",
        "recollect-recon": `은행 · 정산서 계정만 ${RECON_BACKFILL_DAYS}일 받기(비우지 않음) · 입금 대조 검사`,
      }[mode]
    } — 고객사 ${tenants.map((t) => t.id).join(" · ")}`,
  )
  if (mode === "migrate") process.exit((await migrateAll(tenants)) ? 1 : 0)
  if (mode === "recollect-all" || mode === "recollect-recon") {
    const n = await (mode === "recollect-all" ? recollectAll : recollectRecon)(
      tenants,
    )
    console.log(n ? `실패 ${n}건` : "모두 통과")
    process.exit(n ? 1 : 0)
  }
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
