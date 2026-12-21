// 사람이 돌리는 확인 실행기(먼저 순서 6 demo:shift · demo:recollect · demo:totals)의 공용 도구.
// 로컬 Docker의 확인용 DB(sss_demo_a)를 새로 만들고 빌드한 앱(next start)을 모의 서버로 띄운 뒤, 수집기를 이 프로세스 안에서 돌린다
import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { PrismaClient } from "@prisma/client"
import pg from "pg"
import { enqueue } from "../../lib/collect/queue.mjs"
import { runContext, runTenant } from "../../lib/collect/run.mjs"
import { prepareLocal } from "../db/local.mjs"
import { DEMO_TARGETS } from "./targets.mjs"
import { assertPortFree } from "../lib/port-free.mjs"

const ROOT = join(import.meta.dirname, "../..")
const DAY = 86400000

export const say = (/** @type {string} */ s) => console.log(s)
export const table = (/** @type {Record<string, unknown>[]} */ rows) => {
  for (const r of rows) say(`    ${JSON.stringify(r)}`)
  if (rows.length === 0) say("    (0줄)")
}

/** 한국 날짜로 a일 전 00:00 ~ b일 전 00:00 */
export function windowAgo(/** @type {number} */ a, /** @type {number} */ b) {
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
  const mid = Date.parse(`${today}T00:00:00Z`) - 9 * 3600000
  return { from: new Date(mid - a * DAY), to: new Date(mid - b * DAY) }
}

/**
 * 확인용 DB를 새로 만들고 모의 서버를 띄움. 끝나면 stop()
 * @param {number} port
 */
export async function startDemo(port) {
  const env = await prepareLocal({ targets: DEMO_TARGETS, fresh: true })
  const URL_A = env.DATABASE_URL_A
  const adminKey = randomBytes(24).toString("hex")
  const base = `http://127.0.0.1:${port}`
  await assertPortFree(port)
  const server = spawn(
    join(ROOT, "node_modules/.bin/next"),
    ["start", "-p", String(port), "-H", "127.0.0.1"],
    {
      cwd: ROOT,
      stdio: ["ignore", "ignore", "ignore"],
      env: {
        ...process.env,
        ...env,
        APP_ORIGIN: base,
        MOCK_ADMIN_KEY: adminKey,
        MOCK_BASE_URL: base,
      },
    },
  )
  const pgc = new pg.Client({ connectionString: URL_A })
  await pgc.connect()
  const db = new PrismaClient({ datasourceUrl: URL_A })
  const end = Date.now() + 60000
  for (;;) {
    if ((await fetch(`${base}/login`).catch(() => null))?.status === 200) break
    if (Date.now() > end) throw new Error("60초 안에 모의 서버가 뜨지 않음")
    await new Promise((r) => setTimeout(r, 200))
  }
  let runNo = 0
  const sql = async (
    /** @type {string} */ text,
    /** @type {unknown[]} */ params = [],
  ) => (await pgc.query(text, params)).rows
  const accountId = async (/** @type {string} */ source) =>
    /** @type {string} */ (
      (
        await sql(
          "SELECT id::text FROM source_account WHERE brand_id = 'b1' AND source_code = $1",
          [source],
        )
      )[0].id
    )
  return {
    base,
    db,
    sql,
    accountId,
    /** 사고 손잡이(고객사 A) */
    async fault(
      /** @type {string} */ source,
      /** @type {string} */ name,
      /** @type {string | undefined} */ param = undefined,
    ) {
      const r = await fetch(`${base}/mock/_admin/faults`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          tenant: "a",
          source,
          fault: name,
          on: true,
          param,
        }),
      })
      if (r.status !== 200) throw new Error(`사고 켜기 실패 ${r.status}`)
    },
    /** 작업을 넣음(source를 주면 브랜드 b1의 그 곳만 · 없으면 모든 계정) */
    async enqueue(
      /** @type {"manual" | "recollect"} */ kind,
      /** @type {{ from: Date, to: Date }} */ win,
      /** @type {string | undefined} */ source = undefined,
    ) {
      const r = await enqueue(db, {
        kind,
        requestId: `demo-${kind}-${source ?? "all"}-${randomBytes(4).toString("hex")}`,
        ...(source ? { accountIds: [await accountId(source)] } : {}),
        window: win,
      })
      return r.jobIds
    },
    /** 한 실행 — pages를 주면 그 쪽 수만 처리하고 예산이 끝난 것으로 함(끊김) */
    async run(/** @type {{ pages?: number }} */ o = {}) {
      const c = runContext(db, "a", `demo-run-${++runNo}`, {
        baseUrl: base,
        sleep: async () => {},
      })
      if (o.pages !== undefined) {
        let reads = 0
        const n = o.pages
        Object.defineProperty(c, "pageStartAt", {
          get: () => (reads++ <= n ? Number.POSITIVE_INFINITY : 0),
        })
      }
      return runTenant(c)
    },
    async stop() {
      server.kill("SIGTERM")
      await pgc.end()
      await db.$disconnect()
    },
  }
}

/** 사람이 SQL로 다시 보는 한 줄(터미널에 붙여 넣음) */
export const psqlLine = (/** @type {string[]} */ sqls) =>
  `docker exec -i shop-sales-sync-postgres-1 psql -U postgres -d sss_demo_a ${sqls
    .map((s) => `-c "${s.replace(/\s+/g, " ").replace(/"/g, '\\"')}"`)
    .join(" ")}`

/** 빌드의 Server Action 목록(test/e2e/auth.test.mjs와 같은 읽기) */
export function buildActions() {
  const path = join(ROOT, ".next/server/server-reference-manifest.json")
  if (!existsSync(path)) throw new Error("빌드가 없음(pnpm build 뒤 다시)")
  const manifest = JSON.parse(readFileSync(path, "utf8"))
  return Object.keys(manifest.node ?? {}).map((id) => {
    const worker = Object.keys(manifest.node[id].workers ?? {})[0] ?? "app/page"
    const page =
      worker
        .replace(/^app/, "")
        .replace(/\/\([^)]+\)/g, "")
        .replace(/\/page$/, "") || "/"
    return {
      id,
      name: /** @type {string} */ (manifest.node[id].exportedName ?? ""),
      page,
    }
  })
}

/** @param {string} base @param {string} account 세션 쿠키 「__Host-sid=…」 */
export async function login(base, account) {
  const res = await fetch(`${base}/api/session`, {
    method: "POST",
    redirect: "manual",
    headers: {
      Origin: base,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ account }),
  })
  return (
    res.headers
      .getSetCookie()
      .find((c) => c.startsWith("__Host-sid="))
      ?.split(";")[0] ?? ""
  )
}

/**
 * Server Action을 직접 부름(인자는 JSON 배열 — 화면이 보내는 꼴)
 * @param {string} base @param {{ id: string, page: string }} a @param {unknown[]} args @param {string} cookie
 */
export async function callAction(base, a, args, cookie) {
  const r = await fetch(`${base}${a.page}`, {
    method: "POST",
    headers: {
      Origin: base,
      "Next-Action": a.id,
      "Content-Type": "text/plain;charset=UTF-8",
      Cookie: cookie,
    },
    body: JSON.stringify(args),
  })
  return r.text()
}
