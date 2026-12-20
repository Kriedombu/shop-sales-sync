#!/usr/bin/env node
// 사람이 확인하는 「화면 숫자 = 직접 쓴 SQL」(먼저 순서 7-I · T-41 · T-49 · T-50 · T-52 · T-54 · T-57 · T-58 · T-62 · T-63 · T-64):
// 모의 서버에서 열두 계정을 실제로 받고(5주), 관리자 액션으로 비용 · 목표를 넣은 뒤, 빌드한 앱의 SC-2 화면을 브라우저로 열어
// 지표 칸 · 표의 숫자를 읽고, 지금 판(current_version ⋈ raw_record)에서 따로 쓴 SQL과 견준다. 화면 코드 · 읽기 함수는 쓰지 않는다.
// 쓰는 법: pnpm demo:sales
import puppeteer from "puppeteer"
import {
  buildActions,
  callAction,
  login,
  psqlLine,
  say,
  startDemo,
  table,
} from "./kit.mjs"

const DAY = 86400000
const kst = (/** @type {number} */ ms) =>
  new Date(ms + 9 * 3600000).toISOString().slice(0, 10)
const addDays = (/** @type {string} */ d, /** @type {number} */ n) =>
  kst(Date.parse(`${d}T00:00:00Z`) - 9 * 3600000 + n * DAY)

const d = await startDemo(3996)
const browser = await puppeteer.launch({ headless: true })
/** @type {{ id: string, ok: boolean, screen: unknown, sql: unknown }[]} */
const verdicts = []
/** @param {string} id @param {unknown} screen @param {unknown} sql */
const check = (id, screen, sql) => {
  const ok = JSON.stringify(screen) === JSON.stringify(sql)
  verdicts.push({ id, ok, screen, sql })
  say(`    ${ok ? "같음" : "다름"} · ${id}`)
  if (!ok && Array.isArray(screen) && Array.isArray(sql)) {
    const i = screen.findIndex(
      (x, k) => JSON.stringify(x) !== JSON.stringify(sql[k]),
    )
    say(
      `      ${i}번째 줄 — 화면 ${JSON.stringify(screen[i])} · SQL ${JSON.stringify(sql[i])} (줄 수 ${screen.length} · ${sql.length})`,
    )
  } else if (!ok)
    say(`      화면 ${JSON.stringify(screen)} · SQL ${JSON.stringify(sql)}`)
  return ok
}
/** 화면 글의 숫자(「1,234원」 · 「−5,000」 · 「4.23배」 · 「26.7%」) @param {string | undefined} s */
const n = (s) => {
  if (s === undefined || s.trim() === "—") return null
  const m = /[−-]?[\d,]+(\.\d+)?/.exec(s.replace(/−/g, "-"))
  return m ? Number(m[0].replace(/,/g, "")) : null
}

let ok = false
try {
  const today = kst(Date.now())
  const from = addDays(today, -7)
  const to = addDays(today, -1)
  const pFrom = addDays(today, -14)
  const pTo = addDays(today, -8)
  const month = `${to.slice(0, 7)}-01`
  say(
    `화면 숫자 확인 · ${new Date().toISOString()} · DB sss_demo_a(로컬 Docker) · 앱 ${d.base}\n기간 ${from} ~ ${to} · 비교(바로 앞 같은 길이) ${pFrom} ~ ${pTo}`,
  )

  // 1. 받기 — 5주(목표 진도의 달 1일 · 비교 기간을 덮음)
  const start = Date.parse(`${addDays(today, -35)}T00:00:00Z`) - 9 * 3600000
  await d.enqueue("manual", { from: new Date(start), to: new Date() })
  let r = await d.run()
  for (let i = 0; r.waiting > 0 && i < 20; i++) r = await d.run()
  const [got] = await d.sql(
    "SELECT count(*)::int AS raw, (SELECT count(*) FROM collect_job WHERE status <> 'done')::int AS not_done FROM raw_record",
  )
  say(
    `\n1. 열두 계정 받기(5주): 원본 ${got.raw}줄 · 끝나지 않은 작업 ${got.not_done}`,
  )

  // 2. 비용 · 목표 — 관리자 화면이 부르는 액션 그대로(수수료 mall-p는 기간 중간부터 · b2 원가율은 넣지 않음)
  const admin = await login(d.base, "demo-a")
  const actions = buildActions()
  const act = (/** @type {string} */ name, /** @type {unknown} */ input) => {
    const a = actions.find((x) => x.name === name)
    if (!a) throw new Error(`빌드에 ${name} 없음`)
    return callAction(d.base, a, [input], admin)
  }
  const old = addDays(today, -60)
  const mid = addDays(from, 3)
  const costs = [
    { kind: "fee_rate", target: "mall-p", value: 10, effectiveFrom: mid },
    { kind: "fee_rate", target: "mall-c", value: 5, effectiveFrom: old },
    { kind: "fee_rate", target: "mall-o", value: 7.5, effectiveFrom: old },
    { kind: "fee_rate", target: "mall-l", value: 6, effectiveFrom: old },
    { kind: "cogs_rate", target: "b1", value: 40, effectiveFrom: old },
    { kind: "shipping_won", target: "b1", value: 3000, effectiveFrom: old },
    { kind: "shipping_won", target: "b2", value: 2500, effectiveFrom: old },
  ]
  for (const c of costs) {
    const res = await act("setCosts", {
      kind: c.kind,
      via: "table",
      rows: [
        { target: c.target, value: c.value, effectiveFrom: c.effectiveFrom },
      ],
    })
    if (!res.includes('"ok":true'))
      throw new Error(`비용 넣기 실패 ${c.kind} ${c.target}`)
  }
  for (const [brand, sales] of [
    ["b1", 900000000],
    ["b2", 700000000],
  ]) {
    const res = await act("setTargets", {
      brand,
      month: month.slice(0, 7),
      values: { sales, ad_cost: null, roas: null },
    })
    if (!res.includes('"ok":true')) throw new Error(`목표 넣기 실패 ${brand}`)
  }
  say(
    `2. 관리자 액션으로 비용 ${costs.length}줄 · 목표 2줄(b1 · b2 매출 ${month.slice(0, 7)})`,
  )
  // 2-1. 파일로 넣는 매출 곳(b1) + 손 입력 두 줄 — 채널별 표의 「API 곳은 늘 · 파일 곳은 연결했을 때만」과
  //   주문 수 정의(파일 줄의 「주문 수」 칸 · 없으면 줄 하나 = 주문 하나 — 배송비 · 상품별 「상품 정보 없음」에도)를 함께 견준다(2026-12-20 H-4)
  const fileRes = await act("addFile", {
    kind: "sales",
    brand: "b1",
    name: "오프라인 행사 매출",
  })
  const fileAccount = /"accountId":"([^"]+)"/.exec(fileRes)?.[1]
  if (!fileAccount)
    throw new Error(`파일 곳 만들기 실패 ${fileRes.slice(0, 300)}`)
  const manualRows = [
    { day: addDays(from, 1), key: "행사 A", amountWon: 1234500, orders: 7 },
    { day: addDays(from, 2), amountWon: 500000 },
  ]
  const manualRes = await act("addRows", {
    accountId: fileAccount,
    rows: manualRows,
  })
  if (!manualRes.includes('"ok":true'))
    throw new Error(`손 입력 실패 ${manualRes.slice(0, 300)}`)
  say(
    `   파일로 넣는 매출 곳(b1) · 손 입력 ${manualRows.length}줄(주문 수 칸 7 · 칸 없음)`,
  )

  // 화면 열기
  const sid = admin.split("=").slice(1).join("=")
  /** @param {Record<string, string>} params */
  const open = async (params) => {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.setCookie({
      name: "__Host-sid",
      value: sid,
      domain: "127.0.0.1",
      path: "/",
      secure: true,
      httpOnly: true,
    })
    await page.goto(`${d.base}/?${new URLSearchParams(params)}`, {
      waitUntil: "networkidle0",
    })
    const tiles = await page.$$eval('[data-slot="stat-tiles"] li', (els) =>
      els.map((e) =>
        /** @type {HTMLElement} */ (e).innerText
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    )
    /** @param {string} label */
    const rows = (label) =>
      page
        .$eval(`[aria-label="${label}"]`, (t) =>
          [...t.querySelectorAll('[role="row"]')]
            .slice(1)
            .map((r) =>
              [
                ...r.querySelectorAll(
                  '[role="rowheader"],[role="gridcell"],[role="cell"]',
                ),
              ].map((c) => /** @type {HTMLElement} */ (c).innerText.trim()),
            ),
        )
        .catch(() => /** @type {string[][]} */ ([]))
    const out = {
      /** @param {string} name */
      tile: (name) => {
        const t = tiles.find((x) => x.includes(name))
        return t?.slice(t.indexOf(name))
      },
      channels: await rows("채널별 매출"),
      ads: await rows("매체별 광고비"),
      products: await rows("상품별 매출"),
      trend: await rows(
        `${{ day: "일", week: "주", month: "월" }[params.group ?? "day"]}별 매출과 광고비`,
      ),
    }
    await page.close()
    return out
  }

  // 직접 쓴 SQL 조각: 지금 판의 건마다(곳 종류 · 브랜드 · 한국 날짜)
  /** 건 하나의 주문 수(명세 data-model · 파일 줄은 「주문 수」 칸 · 없으면 1) */
  const ORDERS = `coalesce((r.metrics->>'orders')::int, 1)`
  const BASE = `FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
    JOIN source_account a ON a.id = cv.account_id JOIN source s ON s.code = a.source_code`
  /** @param {string} f @param {string} t @param {string} [more] */
  const sumsSql = (f, t, more = "") =>
    `SELECT coalesce(sum(cv.amount_won) FILTER (WHERE s.kind = 'sales'), 0)::text AS sales,
       coalesce(sum(cv.amount_won) FILTER (WHERE s.kind = 'ad'), 0)::text AS ad
     ${BASE} WHERE cv.business_day BETWEEN '${f}' AND '${t}' ${more}`
  const one = async (/** @type {string} */ sql) => (await d.sql(sql))[0]
  const big = (/** @type {string} */ x) => BigInt(x)
  const r2 = (/** @type {bigint} */ a, /** @type {bigint} */ b) =>
    b <= 0n ? null : Number(((a * 200n + b) / (b * 2n)).toString()) / 100
  const pct1 = (/** @type {bigint} */ a, /** @type {bigint} */ b) => {
    if (b === 0n) return null
    const x = ((a - b) * 2000n + (a >= b ? b : -b)) / (b * 2n)
    return Number(x.toString()) / 10
  }
  const vat = (/** @type {bigint} */ v) => (v * 20n + 11n) / 22n

  const sqls = []
  say("\n3. 지표 칸 · 표 견주기(화면 ↔ SQL)")
  const main = await open({ from, to, compare: "prev" })
  const cur = await one(sumsSql(from, to))
  const prev = await one(sumsSql(pFrom, pTo))
  sqls.push(sumsSql(from, to))
  const S = big(cur.sales)
  const A = big(cur.ad)
  // T-41 지표 넷(매출 · 광고비 · 광고 대비 매출 · 간이 손익)
  check("T-41 매출", n(main.tile("매출")?.[1]), Number(S))
  check("T-41 광고비", n(main.tile("광고비")?.[1]), Number(A))
  check("T-41 광고 대비 매출", n(main.tile("광고 대비 매출")?.[1]), r2(S, A))
  check("T-41 간이 손익", n(main.tile("간이 손익")?.[1]), Number(S - A))
  // T-49 비교 증감(바로 앞 같은 길이)
  const ch = main.tile("매출")?.find((x) => /[▲▼]/.test(x)) ?? ""
  const shown = /([▲▼])\s*([\d.]+)%/.exec(ch)
  check(
    "T-49 매출 증감(%)",
    shown ? (shown[1] === "▼" ? -1 : 1) * Number(shown[2]) : null,
    pct1(S, big(prev.sales)),
  )

  // T-50 비용 — 그날 적용 값(적용 시작일이 그날 이하인 가장 늦은 값) · 배송비는 취소 아닌 주문마다
  const costSql = `WITH x AS (
      SELECT cv.business_day d, a.brand_id b, a.source_code src, cv.amount_won amt,
        (r.groups->0->>'status') = 'cancelled' AS cancelled, ${ORDERS} AS orders
      ${BASE} WHERE s.kind = 'sales' AND cv.business_day BETWEEN '${from}' AND '${to}'),
    rate AS (SELECT x.*,
      (SELECT value FROM cost_rate c WHERE c.kind = 'cogs_rate' AND c.target = x.b AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) cogs,
      (SELECT value FROM cost_rate c WHERE c.kind = 'fee_rate' AND c.target = x.src AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) fee,
      (SELECT value FROM cost_rate c WHERE c.kind = 'shipping_won' AND c.target = x.b AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) ship
      FROM x)
    SELECT round(sum(amt * coalesce(cogs, 0) / 100))::text AS cogs, round(sum(amt * coalesce(fee, 0) / 100))::text AS fee,
      round(sum(CASE WHEN cancelled THEN 0 ELSE orders * coalesce(ship, 0) END))::text AS shipping FROM rate`
  sqls.push(costSql)
  const c = await one(costSql)
  const contribution = S - big(c.cogs) - big(c.fee) - big(c.shipping)
  check("T-50 공헌이익", n(main.tile("공헌이익")?.[1]), Number(contribution))
  check("T-50 순이익", n(main.tile("순이익")?.[1]), Number(contribution - A))
  check(
    "T-50 손익분기 광고 대비 매출",
    n(main.tile("손익분기 광고 대비 매출")?.[1]),
    r2(S, contribution),
  )

  // T-63 목표 진도 — 달 1일부터 기간 끝까지 · 두 브랜드 목표가 모두 있으므로 전체 = 합
  const tgSql = `SELECT (SELECT coalesce(sum(cv.amount_won), 0) ${BASE} WHERE s.kind = 'sales' AND cv.business_day BETWEEN '${month}' AND '${to}')::text AS actual,
      (SELECT sum(value) FROM sales_target WHERE month = '${month}' AND metric = 'sales')::text AS target`
  sqls.push(tgSql)
  const tg = await one(tgSql)
  const tgPct = (() => {
    const a = big(tg.actual)
    const t = big(tg.target.split(".")[0])
    return Number(((a * 2000n + t) / (t * 2n)).toString()) / 10
  })()
  check("T-63 목표 대비(%)", n(main.tile("목표 대비")?.[1]), tgPct)

  // T-62 채널별 · T-58 매체별(매체 보고 광고 대비 매출) — 곳 이름 · 금액
  // 줄: API 곳은 데이터가 없어도 늘(0원) · 파일 곳은 그 고객사가 연결했을 때만(원천 목록에 있다고 줄이 생기지 않음 — 2026-12-20 H-4)
  const shownSql = `(s.transport = 'api' OR EXISTS (SELECT 1 FROM source_account a2 WHERE a2.source_code = s.code))`
  const chSql = `SELECT s.display_name AS name, coalesce(sum(x.amt), 0)::text AS sales, coalesce(sum(x.orders), 0)::int AS orders
     FROM source s LEFT JOIN (SELECT a.source_code, cv.amount_won AS amt, ${ORDERS} AS orders ${BASE}
       WHERE cv.business_day BETWEEN '${from}' AND '${to}') x ON x.source_code = s.code
     WHERE s.kind = 'sales' AND ${shownSql} GROUP BY s.display_name ORDER BY sum(x.amt) DESC NULLS LAST`
  sqls.push(chSql)
  check(
    "T-62 채널별 매출 · 주문 수",
    main.channels.map((x) => [x[0].replace(/\(.*\)$/, ""), n(x[1]), n(x[2])]),
    (await d.sql(chSql)).map((x) => [x.name, Number(x.sales), x.orders]),
  )
  const stSql = `SELECT a.source_code, (SELECT j.status FROM collect_job j WHERE j.account_id = a.id ORDER BY j.created_at DESC LIMIT 1) AS last
     FROM source_account a ORDER BY 1, 2`
  sqls.push(stSql)
  const allDone = (await d.sql(stSql)).every((x) => x.last === "done")
  check(
    "T-62 곳 상태(모든 계정의 마지막 작업이 끝남 → 모두 「정상」)",
    [...main.channels, ...main.ads].every((x) => x.includes("정상")),
    allDone,
  )
  const adSql = `SELECT s.display_name AS name, coalesce(sum(x.amt), 0)::text AS ad,
       coalesce(sum(x.imp), 0)::text AS imp, coalesce(sum(x.clicks), 0)::text AS clicks,
       coalesce(sum(x.reported), 0)::text AS reported
     FROM source s LEFT JOIN (SELECT a.source_code, cv.amount_won AS amt,
         (SELECT sum((g->>'impressions')::bigint) FROM jsonb_array_elements(r.groups) g) AS imp,
         (SELECT sum((g->>'clicks')::bigint) FROM jsonb_array_elements(r.groups) g) AS clicks,
         (SELECT sum((g->>'reported_value_won')::bigint) FROM jsonb_array_elements(r.groups) g) AS reported
       ${BASE} WHERE cv.business_day BETWEEN '${from}' AND '${to}') x ON x.source_code = s.code
     WHERE s.kind = 'ad' AND ${shownSql} GROUP BY s.display_name ORDER BY sum(x.amt) DESC NULLS LAST`
  sqls.push(adSql)
  check(
    "T-58 매체별 광고비 · 노출 · 클릭 · 매체 보고 광고 대비 매출",
    main.ads.map((x) => [
      x[0].replace(/\(.*\)$/, ""),
      n(x[1]),
      n(x[2]),
      n(x[3]),
      n(x[4]),
    ]),
    (await d.sql(adSql)).map((x) => [
      x.name,
      Number(x.ad),
      Number(x.imp),
      Number(x.clicks),
      r2(big(x.reported), big(x.ad)),
    ]),
  )

  // T-52 상품별 — 묶음 줄(상품 · 상품 정보 없음) · 합 = 채널 합
  const pdSql = `SELECT CASE WHEN g->>'kind' = 'product' THEN g->>'name' ELSE '상품 정보 없음' END AS name,
       sum((g->>'amount_won')::bigint)::text AS sales,
       (count(DISTINCT cv.raw_id) FILTER (WHERE r.metrics->>'orders' IS NULL)
         + coalesce(sum((r.metrics->>'orders')::int) FILTER (WHERE r.metrics->>'orders' IS NOT NULL), 0))::int AS orders, -- 주문 수 칸이 있는 줄(파일)은 묶음 하나뿐
       CASE WHEN min(g->>'kind') = 'product' THEN sum((g->>'qty')::int)::int END AS qty -- 상품 정보 없음은 수량을 모름(화면 「—」)
     ${BASE}, LATERAL (SELECT jsonb_array_elements(r.groups) g) e
     WHERE s.kind = 'sales' AND cv.business_day BETWEEN '${from}' AND '${to}'
     GROUP BY 1 ORDER BY (min(g->>'kind') <> 'product'), sum((g->>'amount_won')::bigint) DESC, 1`
  sqls.push(pdSql)
  const pd = await d.sql(pdSql)
  check(
    "T-52 상품별 매출 · 주문 수 · 수량(화면 첫 쪽)",
    main.products.map((x) => [x[0], n(x[1]), n(x[2]), n(x[3])]),
    pd
      .slice(0, main.products.length)
      .map((x) => [x.name, Number(x.sales), x.orders, x.qty]),
  )
  check(
    "T-52 상품별 합 = 매출",
    pd.reduce((a, x) => a + big(x.sales), 0n).toString(),
    S.toString(),
  )

  // T-54 일 · 주(월요일 시작) · 월 — 기간 밖의 날은 넣지 않음
  for (const group of ["day", "week", "month"]) {
    const page = await open({
      from: addDays(today, -21),
      to,
      compare: "none",
      group,
    })
    const trunc =
      group === "day"
        ? "cv.business_day"
        : `date_trunc('${group}', cv.business_day)::date`
    const tSql = `SELECT ${trunc} AS bucket, coalesce(sum(cv.amount_won) FILTER (WHERE s.kind = 'sales'), 0)::text AS sales,
         coalesce(sum(cv.amount_won) FILTER (WHERE s.kind = 'ad'), 0)::text AS ad
       ${BASE} WHERE cv.business_day BETWEEN '${addDays(today, -21)}' AND '${to}' GROUP BY 1 ORDER BY 1`
    sqls.push(tSql)
    check(
      `T-54 ${group === "day" ? "일" : group === "week" ? "주" : "월"}별 매출 · 광고비`,
      page.trend.map((x) => [n(x[1]), n(x[2])]),
      (await d.sql(tSql)).map((x) => [Number(x.sales), Number(x.ad)]),
    )
  }

  // T-57 거르기 — 브랜드 · 상품 · 주문 상태(같은 조건 SQL)
  const b1 = await open({ from, to, compare: "none", brand: "b1" })
  const b1Sql = sumsSql(from, to, "AND a.brand_id = 'b1'")
  sqls.push(b1Sql)
  const b1s = await one(b1Sql)
  check(
    "T-57 브랜드 b1 매출 · 광고비",
    [n(b1.tile("매출")?.[1]), n(b1.tile("광고비")?.[1])],
    [Number(b1s.sales), Number(b1s.ad)],
  )
  const top = pd.find((x) => x.name !== "상품 정보 없음")
  const [{ key }] = await d.sql(
    "SELECT g->>'key' AS key FROM raw_record r, jsonb_array_elements(r.groups) g WHERE g->>'name' = $1 LIMIT 1",
    [top?.name],
  )
  for (const status of [null, "cancelled"]) {
    const page = await open({
      from,
      to,
      compare: "none",
      product: key,
      ...(status ? { status } : {}),
    })
    const fSql = `SELECT coalesce(sum((g->>'amount_won')::bigint), 0)::text AS sales ${BASE}, LATERAL (SELECT jsonb_array_elements(r.groups) g) e
       WHERE s.kind = 'sales' AND cv.business_day BETWEEN '${from}' AND '${to}' AND g->>'key' = '${key}'${status ? ` AND g->>'status' = '${status}'` : ""}`
    sqls.push(fSql)
    check(
      `T-57 상품 ${key}${status ? " · 취소" : ""} 매출`,
      n(page.tile("매출")?.[1]),
      Number((await one(fSql)).sales),
    )
  }

  // T-64 부가세 제외 — 금액마다 round(÷ 1.1) · 비율은 그대로
  const ex = await open({ from, to, compare: "none", vat: "excl" })
  check(
    "T-64 부가세 제외 매출 · 광고비 · 광고 대비 매출",
    [
      n(ex.tile("매출")?.[1]),
      n(ex.tile("광고비")?.[1]),
      n(ex.tile("광고 대비 매출")?.[1]),
    ],
    [Number(vat(S)), Number(vat(A)), r2(S, A)],
  )

  const bad = verdicts.filter((v) => !v.ok)
  ok = verdicts.length > 0 && bad.length === 0
  say(`\n4. 사람이 다시 보는 SQL(로컬 Docker에 붙여 넣음 — 위 견줌의 SQL 쪽):`)
  for (const q of sqls.slice(0, 3)) say(`    ${psqlLine([q])}`)
  say(`    (나머지 ${sqls.length - 3}개는 scripts/demo/sales.mjs에 있음)`)
  say(
    `\n판정: ${ok ? "통과" : "실패"} — 견줌 ${verdicts.length}개 중 다름 ${bad.length}개`,
  )
  if (bad.length)
    table(bad.map((v) => ({ id: v.id, screen: v.screen, sql: v.sql })))
} catch (e) {
  say(`오류: ${/** @type {Error} */ (e).stack ?? e}`)
} finally {
  await browser.close()
  await d.stop()
}
process.exit(ok ? 0 : 1)
