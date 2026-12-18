#!/usr/bin/env node
// 사람이 확인하는 「다시 받기」(먼저 순서 6 V12 · V13 · T-22 · T-48):
// 1) 열두 계정을 받은 뒤 같은 기간을 처음부터 다시(recollect) → 원본 · 지금 판 · 집계 차이 0
// 2) 모의몰 P 작업을 2쪽 뒤에서 끊고, 그 사이 새 주문 5건이 앞에 끼어든 뒤 이어 받음 → 다시 가져간 첫 요청이 1쪽 앞(k−1) · 옛 건 누락 0 · 중복 반영 0
// 쓰는 법: pnpm demo:recollect
import { psqlLine, say, startDemo, table, windowAgo } from "./kit.mjs"

const d = await startDemo(3992)
let ok = false
try {
  say(
    `다시 받기 확인 · ${new Date().toISOString()} · DB sss_demo_a(로컬 Docker) · 모의 서버 ${d.base}`,
  )
  const snapSql = `SELECT (SELECT count(*) FROM raw_record)::int AS raw_rows,
    (SELECT count(*) FROM current_version)::int AS current_rows,
    (SELECT coalesce(sum(amount_won), 0) FROM current_version)::text AS current_sum,
    (SELECT count(*) FROM daily_total)::int AS total_rows,
    (SELECT coalesce(sum(amount_won), 0) FROM daily_total)::text AS total_sum,
    (SELECT md5(coalesce(string_agg(account_id::text || business_day || amount_won || item_count, ',' ORDER BY account_id, business_day), '')) FROM daily_total) AS total_md5`
  const win = windowAgo(3, 1)
  await d.enqueue("manual", win)
  const r1 = await d.run()
  const before = (await d.sql(snapSql))[0]
  say(`\n1. 열두 계정 받기: 끝 ${r1.done}`)
  table([before])
  await d.enqueue("recollect", win)
  const r2 = await d.run()
  const after = (await d.sql(snapSql))[0]
  const jobsSql =
    "SELECT sum(fetched)::int AS fetched, sum(inserted)::int AS inserted, sum(stale)::int AS stale, sum(conflicts)::int AS conflicts FROM collect_job WHERE kind = 'recollect'"
  const jobs = (await d.sql(jobsSql))[0]
  say(
    `   같은 기간을 처음부터 다시: 끝 ${r2.done} · 새로 들어간 건 · 옛 판 · 충돌(모두 0이어야 함):\n    ${jobsSql}`,
  )
  table([jobs])
  say("   다시 받은 뒤(위 줄과 같아야 함):")
  table([after])
  const same = JSON.stringify(before) === JSON.stringify(after)

  // 2) P 끊고 이어 받기
  const wide = windowAgo(10, 1)
  const acc = await d.accountId("mall-p")
  const [job] = await d.enqueue("manual", wide, "mall-p")
  await d.run({ pages: 2 })
  const cur = (
    await d.sql("SELECT cursor FROM collect_job WHERE id = $1", [job])
  )[0].cursor
  const cred = (
    await d.sql(
      "SELECT client_id, secret FROM source_credential WHERE account_id = $1",
      [acc],
    )
  )[0]
  const t = await fetch(`${d.base}/mock/mall-p/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: cred.client_id,
      client_secret: cred.secret,
    }),
  })
  const tok = /** @type {any} */ (await t.json()).access_token
  // 끼어든 새 주문은 모의 서버 표를 읽지 않고 HTTP 목록을 사고 앞뒤로 견줘 찾는다(M15 — 모의 서버는 HTTP로만)
  const page = (/** @type {number} */ n) =>
    fetch(
      `${d.base}/mock/mall-p/v1/orders?from=${cur.from}&to=${cur.to}&page=${n}&size=50`,
      { headers: { Authorization: `Bearer ${tok}` } },
    ).then((r) => /** @type {Promise<any>} */ (r.json()))
  const allOrders = async () => {
    /** @type {Set<string>} */
    const ids = new Set()
    for (let n = 1; ; n++) {
      const b = await page(n)
      for (const x of b.items) ids.add(String(x.order_no))
      if (n * b.size >= b.total) return ids
    }
  }
  const beforeIds = await allOrders()
  await d.fault("mall-p", "shift_insert")
  await page(1)
  const added = [...(await allOrders())].filter((x) => !beforeIds.has(x)).sort()
  await d.run()
  const evSql = `SELECT type, detail->'before'->>'page' AS page, detail->>'inserted' AS inserted, detail->>'deduped' AS deduped FROM job_event WHERE job_id = '${job}' AND type IN ('claimed', 'page_done', 'yielded') ORDER BY occurred_at, id`
  const ev = await d.sql(evSql)
  say(
    `\n2. 모의몰 P를 2쪽 뒤에서 끊음(저장 커서 ${cur.page}쪽) → 끼어든 새 주문 ${added.length}건 → 이어 받음. 사건 기록:\n    ${evSql}`,
  )
  table(ev)
  const y = ev.findIndex((e) => e.type === "yielded")
  const first = ev.slice(y).find((e) => e.type === "page_done")
  const rawBefore = new Set(
    (
      await d.sql("SELECT external_id FROM raw_record WHERE account_id = $1", [
        acc,
      ])
    ).map((r) => r.external_id),
  )
  await d.enqueue("recollect", wide, "mall-p")
  await d.run()
  const fresh = (
    await d.sql("SELECT external_id FROM raw_record WHERE account_id = $1", [
      acc,
    ])
  )
    .map((r) => r.external_id)
    .filter((x) => !rawBefore.has(x))
    .sort()
  say(
    `   같은 기간을 다시 받아 새로 들어간 건(끼어든 새 주문 ${added.length}건뿐이어야 함): ${JSON.stringify(fresh)}`,
  )
  const dupSql =
    "SELECT account_id, external_id, content_hash, count(*) FROM raw_record GROUP BY 1, 2, 3 HAVING count(*) > 1"
  const dups = await d.sql(dupSql)
  say(`   원본이 두 번 들어간 줄(0줄이어야 함):\n    ${dupSql}`)
  table(dups)

  const k1 = Number(first?.page) === Number(cur.page) - 1
  const onlyNew = JSON.stringify(fresh) === JSON.stringify(added)
  ok =
    r1.done === 12 &&
    r2.done === 12 &&
    same &&
    jobs.inserted === 0 &&
    jobs.stale === 0 &&
    jobs.conflicts === 0 &&
    k1 &&
    onlyNew &&
    dups.length === 0
  say("\n## 판정")
  say(
    `- 처음부터 다시 받아도 원본 · 지금 판 · 집계 차이 0: ${same && jobs.inserted === 0 ? "예" : "🔴 아니오"}`,
  )
  say(
    `- 이어 받은 첫 요청이 k−1쪽(${first?.page}쪽): ${k1 ? "예" : "🔴 아니오"}`,
  )
  say(
    `- 옛 건 누락 0(다시 받아 새로 들어간 것은 끼어든 새 주문뿐) · 중복 반영 0: ${onlyNew && dups.length === 0 ? "예" : "🔴 아니오"}`,
  )
  say(
    "\n## 사람이 SQL로 다시 보기(터미널에 붙여 넣음 · 다음 demo:* 실행 전까지 — 실행마다 확인용 DB를 새로 만듦)",
  )
  say(psqlLine([snapSql, jobsSql, evSql, dupSql]))
} finally {
  await d.stop()
}
process.exit(ok ? 0 : 1)
