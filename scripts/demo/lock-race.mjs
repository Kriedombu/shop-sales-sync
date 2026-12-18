#!/usr/bin/env node
// 사람이 확인하는 잠금 경쟁(먼저 순서 5 C14 · T-14): 연결 셋(옛 작업자 sss-w1 · 새 작업자 sss-w2 · 지켜보는 sss-obs) · READ COMMITTED.
// 옛 작업자가 임대가 끝난 뒤 페이지를 쓰려는 사이 새 작업자가 작업 행을 쥐고 페이지를 넣는 중이다.
// 옛 꼴(번호 확인 없음)과 새 꼴(writePage — 번호 · 만료 확인)을 작업 둘로 나눠 돌리고, 끝 상태를 지우지 않고 남긴다.
// 쓰는 법: pnpm demo:lock-race (scripts/demo-run.sh가 로컬 DB를 띄우고 결과 파일 · 알림을 남김)
import { prepareLocal } from "../db/local.mjs"
import { DEMO_TARGETS } from "./targets.mjs"
import {
  CLAIM_SQL,
  claim,
  enqueue,
  writePage,
} from "../../lib/collect/queue.mjs"
import { LeaseLost } from "../../lib/collect/errors.mjs"
import { PrismaClient } from "@prisma/client"
import pg from "pg"

const withApp = (/** @type {string} */ url, /** @type {string} */ name) => {
  const u = new URL(url)
  u.searchParams.set("application_name", name)
  return u.toString()
}
const pgc = async (/** @type {string} */ url, /** @type {string} */ name) => {
  const c = new pg.Client({ connectionString: withApp(url, name) })
  await c.connect()
  return c
}
const say = (/** @type {string} */ s) => console.log(s)
const table = (/** @type {Record<string, unknown>[]} */ rows) => {
  for (const r of rows) say(`    ${JSON.stringify(r)}`)
  if (rows.length === 0) say("    (0줄)")
}

const env = await prepareLocal({ targets: DEMO_TARGETS, fresh: true })
const URL_A = env.DATABASE_URL_A
const main = new PrismaClient({ datasourceUrl: withApp(URL_A, "sss-demo") })
const ctx = (/** @type {string} */ w) => ({
  tenant: "a",
  requestId: `demo-${w}`,
  workerId: w,
})

/**
 * @param {string} label
 * @param {string} source 계정(작업마다 다른 계정)
 * @param {(w1: PrismaClient, job: any) => Promise<unknown>} oldWrite
 */
async function race(label, source, oldWrite) {
  say(`\n## ${label}`)
  const acc = /** @type {{ id: string }[]} */ (
    await main.$queryRawUnsafe(
      "SELECT id::text FROM source_account WHERE brand_id = 'b1' AND source_code = $1",
      source,
    )
  )[0].id
  const now = Date.now()
  const { jobIds } = await enqueue(main, {
    kind: "manual",
    requestId: `demo-${source}`,
    accountIds: [acc],
    window: {
      from: new Date(now - 3 * 86400000),
      to: new Date(now - 86400000),
    },
  })
  const id = jobIds[0]
  const old = /** @type {any} */ (await claim(main, ctx("w1")))
  say(
    `1. 옛 작업자 sss-w1이 작업 ${id.slice(0, 8)}을 가져감(임대 번호 ${old.lease_no})`,
  )
  await main.$executeRawUnsafe(
    "UPDATE collect_job SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1::uuid",
    id,
  )
  say("2. 옛 작업자가 멈춘 사이 임대가 끝남(lease_until을 지난 시각으로)")
  const w2 = await pgc(URL_A, "sss-w2")
  const obs = await pgc(URL_A, "sss-obs")
  const w1 = new PrismaClient({ datasourceUrl: withApp(URL_A, "sss-w1") })
  try {
    const got = (await w2.query(CLAIM_SQL, ["w2", 360, 5])).rows[0]
    say(
      `3. 새 작업자 sss-w2가 가져감(임대 번호 ${got.lease_no} · 시도 ${got.attempts})`,
    )
    await w2.query("BEGIN")
    await w2.query(
      "SELECT lease_no FROM collect_job WHERE id = $1 FOR UPDATE",
      [id],
    )
    await w2.query(
      `INSERT INTO raw_record (account_id, external_id, revision, business_day, amount_won, metrics, content_hash, body, job_id, lease_no)
       SELECT account_id, 'new-1', 1, '2026-12-01', 500, '{}', '\\x01', '{}', id, $2 FROM collect_job WHERE id = $1`,
      [id, got.lease_no],
    )
    await w2.query(
      `UPDATE collect_job SET cursor = '{"by":"w2"}', pages_done = pages_done + 1 WHERE id = $1`,
      [id],
    )
    say(
      "4. 새 작업자가 작업 행을 쥐고(FOR UPDATE) 페이지를 넣는 중 — 아직 commit 안 함",
    )
    const writing = oldWrite(w1, old).then(
      () => "들어감",
      (e) =>
        e instanceof LeaseLost ? `거절(${e.reason})` : `오류 ${e?.code ?? e}`,
    )
    say("5. 옛 작업자가 페이지를 쓰려 함 → 작업 행 잠금을 기다림")
    const w2pid = (await w2.query("SELECT pg_backend_pid() AS p")).rows[0].p
    const sql = `SELECT pid, application_name, state, pg_blocking_pids(pid) AS blocked_by
  FROM pg_stat_activity WHERE application_name IN ('sss-w1', 'sss-w2', 'sss-obs') ORDER BY application_name`
    for (let i = 0; i < 200; i++) {
      const r = await obs.query(
        "SELECT 1 FROM pg_stat_activity WHERE application_name = 'sss-w1' AND $1 = ANY(pg_blocking_pids(pid))",
        [w2pid],
      )
      if (r.rows.length) break
      await new Promise((ok) => setTimeout(ok, 50))
    }
    say(
      `6. 지켜보는 연결 sss-obs가 본 것:\n    ${sql.replace(/\n/g, "\n    ")}`,
    )
    table((await obs.query(sql)).rows)
    say(
      `   격리 수준: ${(await obs.query("SHOW transaction_isolation")).rows[0].transaction_isolation}`,
    )
    await w2.query("COMMIT")
    say("7. 새 작업자 commit")
    say(`8. 옛 작업자의 쓰기: ${await writing}`)
    const after = `SELECT lease_no, cursor, pages_done FROM collect_job WHERE id = '${id}'`
    say(`9. 끝 상태:\n    ${after}`)
    table((await obs.query(after)).rows)
    const raws = `SELECT lease_no, count(*) FROM raw_record WHERE job_id = '${id}' GROUP BY 1 ORDER BY 1`
    say(`    ${raws}`)
    table((await obs.query(raws)).rows)
    const oldRows = (
      await obs.query(
        "SELECT count(*)::int AS n FROM raw_record WHERE job_id = $1 AND lease_no = $2",
        [id, old.lease_no],
      )
    ).rows[0].n
    const cursor = (
      await obs.query("SELECT cursor FROM collect_job WHERE id = $1", [id])
    ).rows[0].cursor
    return { id, oldRows, cursorBy: cursor.by }
  } finally {
    await w2.end()
    await obs.end()
    await w1.$disconnect()
  }
}

say(`잠금 경쟁 확인 · ${new Date().toISOString()} · DB sss_demo_a(로컬 Docker)`)
const a = await race("옛 꼴 — 번호 확인 없이 쓰기", "mall-p", (w1, old) =>
  w1.$transaction(async (tx) => {
    await tx.$queryRawUnsafe(
      "SELECT id FROM collect_job WHERE id = $1::uuid FOR UPDATE",
      old.id,
    )
    await tx.$executeRawUnsafe(
      `INSERT INTO raw_record (account_id, external_id, revision, business_day, amount_won, metrics, content_hash, body, job_id, lease_no)
       SELECT account_id, 'old-1', 1, '2026-12-01', 900, '{}', '\\x02', '{}', id, $2 FROM collect_job WHERE id = $1::uuid`,
      old.id,
      old.lease_no,
    )
    await tx.$executeRawUnsafe(
      `UPDATE collect_job SET cursor = '{"by":"w1"}' WHERE id = $1::uuid`,
      old.id,
    )
  }),
)
const b = await race(
  "새 꼴 — writePage(번호 · 만료 확인)",
  "mall-c",
  (w1, old) =>
    writePage(w1, ctx("w1"), old, {
      rows: [],
      cursorBefore: {},
      cursorAfter: { by: "w1" },
      notes: [],
    }),
)
const oldBad = a.oldRows > 0 && a.cursorBy === "w1"
const newOk = b.oldRows === 0 && b.cursorBy === "w2"
say("\n## 판정")
say(
  `- 옛 꼴: ${oldBad ? "빨강(옛 작업자의 줄이 들어가고 커서를 덮음 — 막아야 할 일)" : "예상과 다름"}`,
)
say(
  `- 새 꼴: ${newOk ? "초록(옛 작업자 거절 · 옛 번호 줄 0 · 커서는 새 작업자의 것)" : "🔴 실패"}`,
)
say("\n## 사람이 SQL로 다시 보기(터미널에 붙여 넣음)")
say(
  `docker exec -i shop-sales-sync-postgres-1 psql -U postgres -d sss_demo_a -c "SELECT left(id::text, 8) AS job, lease_no, cursor FROM collect_job ORDER BY created_at" -c "SELECT left(job_id::text, 8) AS job, lease_no, external_id FROM raw_record ORDER BY job_id, lease_no" -c "SELECT left(job_id::text, 8) AS job, type, error_type, lease_no FROM job_event WHERE type = 'stale_write_rejected'"`,
)
await main.$disconnect()
process.exitCode = oldBad && newOk ? 0 : 1
