#!/usr/bin/env node
// 사람이 확인하는 「넣은 직후 프로세스가 죽음」(먼저 순서 5 C7 · T-07): 수집을 자식 프로세스(scripts/collect-once.mjs)로 띄우고,
// 첫 페이지가 commit된 것을 DB에서 본 직후 SIGKILL → 커서와 원본이 맞는지 → 임대가 끝난 뒤 다시 돌려 끝까지 →
// 원본이 두 번 들어간 줄 0 · 같은 기간을 다시 받아 새로 들어간 건 0. 모의 서버는 빌드한 앱(next start)을 띄워 쓴다.
// 쓰는 법: pnpm demo:crash-after-commit (scripts/demo-run.sh가 로컬 DB를 띄우고 빌드가 없으면 빌드 · 결과 파일 · 알림)
import { spawn } from "node:child_process"
import { join } from "node:path"
import pg from "pg"
import { prepareLocal } from "../db/local.mjs"
import { DEMO_TARGETS } from "./targets.mjs"
import { assertPortFree } from "../lib/port-free.mjs"

const ROOT = join(import.meta.dirname, "../..")
const PORT = 3990
const BASE = `http://127.0.0.1:${PORT}`
const say = (/** @type {string} */ s) => console.log(s)
const table = (/** @type {Record<string, unknown>[]} */ rows) => {
  for (const r of rows) say(`    ${JSON.stringify(r)}`)
  if (rows.length === 0) say("    (0줄)")
}

const env = await prepareLocal({ targets: DEMO_TARGETS, fresh: true })
const URL_A = env.DATABASE_URL_A
const db = new pg.Client({ connectionString: URL_A })
await db.connect()
const childUrl = (() => {
  const u = new URL(URL_A)
  u.searchParams.set("application_name", "sss-demo-child")
  return u.toString()
})()
const sql = async (
  /** @type {string} */ text,
  /** @type {unknown[]} */ params = [],
) => (await db.query(text, params)).rows

/** @param {Record<string, string>} extra */
function child(extra = {}) {
  const p = spawn(
    process.execPath,
    ["scripts/collect-once.mjs", "a", "demo-child"],
    {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        ...env,
        DATABASE_URL_A: childUrl,
        MOCK_BASE_URL: BASE,
        ...extra,
      },
    },
  )
  let out = ""
  p.stdout?.on("data", (d) => (out += String(d)))
  p.stderr?.on("data", (d) => (out += String(d)))
  const exited = new Promise((ok) =>
    p.on("exit", (code, signal) => ok({ code, signal, out })),
  )
  return {
    p,
    exited:
      /** @type {Promise<{ code: number | null, signal: string | null, out: string }>} */ (
        exited
      ),
  }
}

await assertPortFree(PORT)
const server = spawn(
  join(ROOT, "node_modules/.bin/next"),
  ["start", "-p", String(PORT), "-H", "127.0.0.1"],
  {
    cwd: ROOT,
    stdio: ["ignore", "ignore", "ignore"],
    env: { ...process.env, ...env, APP_ORIGIN: BASE },
  },
)
const until = async (
  /** @type {() => Promise<unknown>} */ f,
  /** @type {string} */ what,
  ms = 60000,
) => {
  const end = Date.now() + ms
  for (;;) {
    if (await f()) return
    if (Date.now() > end) throw new Error(`${ms}ms 안에 ${what}이 되지 않음`)
    await new Promise((r) => setTimeout(r, 100))
  }
}
let ok = false
try {
  await until(
    async () =>
      (await fetch(`${BASE}/login`).catch(() => null))?.status === 200,
    "모의 서버가 뜸",
  )
  say(
    `넣은 직후 죽음 확인 · ${new Date().toISOString()} · DB sss_demo_a(로컬 Docker) · 모의 서버 ${BASE}`,
  )
  const acc = (
    await sql(
      "SELECT id::text FROM source_account WHERE brand_id = 'b1' AND source_code = 'mall-p'",
    )
  )[0].id
  const day = 86400000
  const kstMidnight =
    Date.parse(
      `${new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)}T00:00:00Z`,
    ) -
    9 * 3600000
  const from = new Date(kstMidnight - 6 * day)
  const to = new Date(kstMidnight - day)
  const trig = (
    await sql(
      "INSERT INTO trigger_log (request_id, kind) VALUES ('demo-crash', 'manual') RETURNING id",
    )
  )[0].id
  const job = (
    await sql(
      `INSERT INTO collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to)
       VALUES ($1, $2, 'manual', $5, $3, $4) RETURNING id::text`,
      [acc, trig, from, to, `manual:demo-crash:${acc}`],
    )
  )[0].id
  say(
    `\n1. 모의몰 P 작업 하나(${job.slice(0, 8)} · 5일)를 넣고 자식 프로세스로 수집 시작`,
  )
  const c1 = child()
  await until(
    async () =>
      (
        await sql(
          "SELECT 1 FROM job_event WHERE job_id = $1 AND type = 'page_done'",
          [job],
        )
      ).length > 0,
    "첫 페이지 commit",
  )
  c1.p.kill("SIGKILL")
  const e1 = await c1.exited
  say(
    `2. 첫 페이지 commit(page_done 사건)을 본 직후 SIGKILL → 자식 끝(${e1.signal})`,
  )
  await until(
    async () =>
      (
        await sql(
          "SELECT 1 FROM pg_stat_activity WHERE application_name = 'sss-demo-child'",
        )
      ).length === 0,
    "자식 연결이 닫힘",
  )
  const check = `SELECT j.status, j.lease_no, j.pages_done, j.fetched, j.inserted, j.cursor->>'page' AS next_page,
  (SELECT count(*) FROM raw_record r WHERE r.job_id = j.id) AS raw_rows FROM collect_job j WHERE j.id = '${job}'`
  say(
    `3. 죽은 직후 상태 — 커서와 원본이 맞아야 함(raw_rows = fetched = inserted · next_page = pages_done + 1):\n    ${check.replace(/\n/g, "\n    ")}`,
  )
  const s1 = (await sql(check))[0]
  table([s1])
  const consistent =
    Number(s1.raw_rows) === s1.fetched &&
    s1.fetched === s1.inserted &&
    Number(s1.next_page) === s1.pages_done + 1
  await sql(
    "UPDATE collect_job SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1",
    [job],
  )
  say(
    "4. 임대가 끝난 것으로(lease_until을 지난 시각으로) → 다른 작업자가 다시 돎",
  )
  const e2 = await child().exited
  say(`   자식 결과: ${e2.out.trim()}`)
  const s2 = (await sql(check))[0]
  table([s2])
  const dupSql =
    "SELECT account_id, external_id, content_hash, count(*) FROM raw_record GROUP BY 1, 2, 3 HAVING count(*) > 1"
  const dups = await sql(dupSql)
  say(`5. 원본이 두 번 들어간 줄(0줄이어야 함):\n    ${dupSql}`)
  table(dups)
  await sql(
    `INSERT INTO collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to)
     VALUES ($1, $2, 'recollect', $5, $3, $4)`,
    [acc, trig, from, to, `recollect:demo-crash:${acc}`],
  )
  const e3 = await child().exited
  const catchUp = (
    await sql(
      "SELECT status, fetched, inserted FROM collect_job WHERE kind = 'recollect' AND account_id = $1",
      [acc],
    )
  )[0]
  say(
    `6. 같은 기간을 다시 받기(빠짐이 없으면 새로 들어간 건 0): ${e3.out.trim()}`,
  )
  table([catchUp])
  const events = await sql(
    "SELECT type, error_type, lease_no, attempts FROM job_event WHERE job_id = $1 ORDER BY occurred_at, id",
    [job],
  )
  say("7. 사건 기록:")
  table(events)
  ok =
    consistent &&
    s2.status === "done" &&
    dups.length === 0 &&
    catchUp.status === "done" &&
    catchUp.inserted === 0 &&
    events.some((e) => e.type === "lease_expired")
  say("\n## 판정")
  say(`- 죽은 직후 커서와 원본이 맞음: ${consistent ? "예" : "🔴 아니오"}`)
  say(
    `- 다시 돌아 끝남 · 시도 +1 · lease_expired: ${s2.status === "done" ? `예(시도 ${events.at(-1)?.attempts})` : "🔴 아니오"}`,
  )
  say(
    `- 원본 두 번 0건 · 다시 받아 새로 들어간 건 0: ${dups.length === 0 && catchUp.inserted === 0 ? "예" : "🔴 아니오"}`,
  )
  say("\n## 사람이 SQL로 다시 보기(터미널에 붙여 넣음)")
  say(
    `docker exec -i shop-sales-sync-postgres-1 psql -U postgres -d sss_demo_a -c "SELECT kind, status, attempts, pages_done, fetched, inserted, deduped FROM collect_job ORDER BY created_at" -c "${dupSql}"`,
  )
} finally {
  server.kill("SIGTERM")
  await db.end()
}
process.exitCode = ok ? 0 : 1
