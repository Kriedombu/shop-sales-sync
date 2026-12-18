#!/usr/bin/env node
// 사람이 확인하는 「페이지 경계 밀림 — 빠짐」(먼저 순서 6 V9 · V10 · T-21): 모의몰 O에서 첫 페이지를 준 뒤 정산 5건이 취소되어 목록이 당겨진다.
// 1) 겹치지 않는 옛 꼴(offset + 100)으로 받으면 누락 5건 → 2) 이 앱의 수집기(겹침 20)는 누락 0 · 중복 반영 0
// → 3) 30건이 빠지면 겹침으로 못 막음 → 「빠졌을 수 있음」(possible_gap) 사건. 누락 · 중복은 DB에서 SQL로 센다.
// 쓰는 법: pnpm demo:shift (scripts/demo-run.sh가 로컬 DB를 띄우고 빌드가 없으면 빌드 · 결과 파일 · 알림)
import { createHmac } from "node:crypto"
import { psqlLine, say, startDemo, table, windowAgo } from "./kit.mjs"

const d = await startDemo(3991)
let ok = false
try {
  say(
    `경계 밀림 — 빠짐 확인 · ${new Date().toISOString()} · DB sss_demo_a(로컬 Docker) · 모의 서버 ${d.base}`,
  )
  const acc = await d.accountId("mall-o")
  const cred = (
    await d.sql(
      "SELECT client_id, secret FROM source_credential WHERE account_id = $1",
      [acc],
    )
  )[0]
  const kst = (/** @type {Date} */ t) =>
    new Date(t.getTime() + 9 * 3600000).toISOString().slice(0, 10)
  /** 겹치지 않고 offset + 100으로 끝까지(옛 꼴 · 판 규칙 없음) */
  async function pagerNoOverlap(/** @type {{ from: Date, to: Date }} */ win) {
    const q = `date_from=${kst(win.from)}&date_to=${kst(new Date(win.to.getTime() - 86400000))}`
    /** @type {string[]} */
    const ids = []
    for (let offset = 0; ; offset += 100) {
      const query = `${q}&offset=${offset}&limit=100`
      const path = "/mock/mall-o/settlements"
      const ts = Math.floor(Date.now() / 1000)
      const sig = createHmac("sha256", cred.secret)
        .update(`${ts}\nGET\n${path}\n${query}`)
        .digest("hex")
      const r = await fetch(`${d.base}${path}?${query}`, {
        headers: {
          "X-Mo-Key": cred.client_id,
          "X-Mo-Timestamp": String(ts),
          "X-Mo-Signature": sig,
        },
      })
      if (r.status !== 200) throw new Error(`모의몰 O ${r.status}`)
      const b = /** @type {any} */ (await r.json())
      ids.push(...b.rows.map((/** @type {any} */ x) => String(x.settle_no)))
      if (offset + 100 >= b.total) return ids
    }
  }
  const keep = async (
    /** @type {string} */ name,
    /** @type {string[]} */ ids,
  ) => {
    await d.sql(`CREATE TABLE ${name} (external_id text PRIMARY KEY)`)
    await d.sql(`INSERT INTO ${name} SELECT DISTINCT unnest($1::text[])`, [ids])
  }

  // 1) 옛 꼴
  const w1 = windowAgo(42, 39)
  await d.fault("mall-o", "shift_remove")
  await keep("demo_old_pager", await pagerNoOverlap(w1))
  await keep("demo_final_1", await pagerNoOverlap(w1))
  const missOldSql =
    "SELECT f.external_id FROM demo_final_1 f LEFT JOIN demo_old_pager o USING (external_id) WHERE o.external_id IS NULL ORDER BY 1"
  const missOld = await d.sql(missOldSql)
  say(
    `\n1. 겹치지 않는 옛 꼴(offset + 100) — 끝난 뒤 목록에 있는데 받지 못한 건(5줄이어야 함):\n    ${missOldSql}`,
  )
  table(missOld)

  // 2) 이 앱의 수집기(겹침 20)
  const w2 = windowAgo(46, 43)
  await d.fault("mall-o", "shift_remove")
  const [job] = await d.enqueue("manual", w2, "mall-o")
  await d.run()
  await keep("demo_final_2", await pagerNoOverlap(w2))
  const j = (
    await d.sql(
      "SELECT status, pages_done, fetched, inserted, deduped FROM collect_job WHERE id = $1",
      [job],
    )
  )[0]
  say("\n2. 이 앱의 수집기(다음 오프셋 offset + 100 − 20):")
  table([j])
  const missNewSql = `SELECT f.external_id FROM demo_final_2 f LEFT JOIN raw_record r ON r.account_id = '${acc}' AND r.external_id = f.external_id WHERE r.id IS NULL ORDER BY 1`
  const missNew = await d.sql(missNewSql)
  say(`   누락(0줄이어야 함):\n    ${missNewSql}`)
  table(missNew)
  const dupSql =
    "SELECT account_id, external_id, content_hash, count(*) FROM raw_record GROUP BY 1, 2, 3 HAVING count(*) > 1"
  const dups = await d.sql(dupSql)
  say(`   원본이 두 번 들어간 줄(0줄이어야 함):\n    ${dupSql}`)
  table(dups)
  const cvSql = `SELECT count(*)::int AS current_rows, count(DISTINCT external_id)::int AS external_ids FROM current_version WHERE account_id = '${acc}'`
  const cv = (await d.sql(cvSql))[0]
  say(`   지금 판은 외부 ID마다 한 줄(두 수가 같아야 함):\n    ${cvSql}`)
  table([cv])

  // 3) 30건 — 겹침으로 못 막음
  const w3 = windowAgo(50, 47)
  await d.fault("mall-o", "shift_remove", "many")
  const [job3] = await d.enqueue("manual", w3, "mall-o")
  await d.run()
  const gapSql = `SELECT type, error_type, detail FROM job_event WHERE job_id = '${job3}' AND type = 'possible_gap'`
  const gap = await d.sql(gapSql)
  say(
    `\n3. 30건이 빠짐 — 「빠졌을 수 있음」 사건(1줄 · 첫/끝 total 차이 30이어야 함):\n    ${gapSql}`,
  )
  table(gap)

  const drop = gap[0]
    ? gap[0].detail.first_total - gap[0].detail.last_total
    : null
  ok =
    missOld.length === 5 &&
    j.status === "done" &&
    missNew.length === 0 &&
    dups.length === 0 &&
    cv.current_rows === cv.external_ids &&
    gap.length === 1 &&
    drop === 30
  say("\n## 판정")
  say(
    `- 옛 꼴 누락 5건: ${missOld.length === 5 ? "예" : `🔴 아니오(${missOld.length})`}`,
  )
  say(
    `- 이 앱의 수집기 누락 0 · 중복 반영 0: ${missNew.length === 0 && dups.length === 0 && cv.current_rows === cv.external_ids ? "예" : "🔴 아니오"}`,
  )
  say(
    `- 30건 빠짐은 「빠졌을 수 있음」으로 알림: ${gap.length === 1 && drop === 30 ? "예" : "🔴 아니오"}`,
  )
  say(
    "\n## 사람이 SQL로 다시 보기(터미널에 붙여 넣음 · 다음 demo:* 실행 전까지 — 실행마다 확인용 DB를 새로 만듦)",
  )
  say(psqlLine([missOldSql, missNewSql, dupSql, gapSql]))
} finally {
  await d.stop()
}
process.exit(ok ? 0 : 1)
