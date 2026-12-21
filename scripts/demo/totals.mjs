#!/usr/bin/env node
// 사람이 확인하는 「집계 = 지금 판」(먼저 순서 6 V14 · T-44): 모든 계정을 받은 뒤 판 사고를 모두 겪게 하고
// (며칠 뒤 바뀌는 정산 · 늦게 온 옛 판 · 같은 판 다른 내용 · 경계 밀림) 집계와 견줌 SQL이 0줄인지 본다. 실행 계획도 찍는다.
// 쓰는 법: pnpm demo:totals
import { TOTALS_DIFF_SQL } from "../../lib/collect/totals.mjs"
import { say, startDemo, table, windowAgo } from "./kit.mjs"

const d = await startDemo(3993)
let ok = false
try {
  say(
    `집계 견줌 확인 · ${new Date().toISOString()} · DB sss_demo_a(로컬 Docker) · 모의 서버 ${d.base}`,
  )
  const win = windowAgo(6, 1)
  const wide = windowAgo(10, 1)
  // 옛 판 사고(stale_read)는 「바뀌기 전 판」을 준다 — 그 판을 처음 보게 하려고 P · C · L · M은 고친 판부터 받는다(시험 V1과 같은 차례)
  for (const s of ["mall-p", "mall-c", "mall-l", "ad-m"])
    await d.fault(s, "revise_amounts")
  await d.enqueue("manual", wide)
  say(
    `\n1. 모든 계정 받기(열흘 · P · C · L · M은 며칠 뒤 바뀐 정산이 먼저 반영된 채): 끝 ${(await d.run()).done}`,
  )
  /** @type {[string, string, string | undefined, string, { from: Date, to: Date }][]} 사고 · 곳 · 값 · 다시 받는 꼴 · 기간 */
  const steps = []
  for (const s of ["mall-p", "mall-c", "mall-l", "ad-m"])
    steps.push(["stale_read", s, undefined, "recollect", win])
  for (const s of ["mall-p", "mall-c", "mall-o", "mall-l", "ad-g", "ad-m"])
    steps.push(["revise_amounts", s, undefined, "recollect", win])
  for (const s of ["mall-p", "ad-m"])
    steps.push(["same_rev_diff", s, undefined, "recollect", win])
  for (const s of ["mall-c", "mall-l"])
    steps.push(["same_time_diff", s, undefined, "recollect", win])
  steps.push(["shift_remove", "mall-o", undefined, "manual", wide])
  steps.push(["shift_insert", "mall-p", undefined, "manual", wide])
  say("2. 판 사고를 하나씩 켜고 다시 받음:")
  for (const [f, s, p, kind, w] of steps) {
    await d.fault(s, f, p)
    await d.enqueue(/** @type {"manual" | "recollect"} */ (kind), w, s)
    const r = await d.run()
    say(`    ${f} · ${s} → 끝 ${r.done} · 실패 ${r.failed_final}`)
  }
  const sumSql =
    "SELECT sum(fetched)::int AS fetched, sum(inserted)::int AS inserted, sum(deduped)::int AS deduped, sum(stale)::int AS stale, sum(conflicts)::int AS conflicts FROM collect_job"
  say(`\n3. 모든 작업의 건수(옛 판 · 충돌이 실제로 생겼는지):\n    ${sumSql}`)
  const sums = (await d.sql(sumSql))[0]
  table([sums])
  const countSql =
    "SELECT (SELECT count(*) FROM daily_total)::int AS total_rows, (SELECT count(*) FROM version_conflict)::int AS conflict_rows"
  table(await d.sql(countSql))
  say(`\n4. 집계와 견줌 SQL(0줄이어야 함):${TOTALS_DIFF_SQL}`)
  const diff = await d.sql(TOTALS_DIFF_SQL)
  table(diff)
  say("\n5. 실행 계획(EXPLAIN ANALYZE):")
  for (const r of await d.sql(
    `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) ${TOTALS_DIFF_SQL}`,
  ))
    say(`    ${r["QUERY PLAN"]}`)
  ok = diff.length === 0 && sums.stale > 0 && sums.conflicts > 0
  say("\n## 판정")
  say(
    `- 판 사고를 겪은 뒤에도 집계 = 지금 판(견줌 0줄): ${diff.length === 0 ? "예" : `🔴 아니오(${diff.length}줄)`}`,
  )
  say(
    `- 옛 판 · 충돌이 실제로 생김(stale ${sums.stale} · conflicts ${sums.conflicts}): ${sums.stale > 0 && sums.conflicts > 0 ? "예" : "🔴 아니오"}`,
  )
  say(
    "\n## 사람이 SQL로 다시 보기(터미널에 붙여 넣음 · 다음 demo:* 실행 전까지 — 실행마다 확인용 DB를 새로 만듦)",
  )
  say(
    `docker exec -i shop-sales-sync-postgres-1 psql -U postgres -d sss_demo_a <<'SQL'${TOTALS_DIFF_SQL};\nSQL`,
  )
} finally {
  await d.stop()
}
process.exit(ok ? 0 : 1)
