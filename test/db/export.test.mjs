// 먼저 순서 7-G 내보내기 — T-53의 DB 몫(docs/spec/api.md 「내보내기 주소」)
// - 파일 숫자 = 화면 숫자: 표 넷의 파일 줄이 화면 함수(lib/sales/view.ts table*)와 같고, CSV · 엑셀로 쓴 뒤 다시 읽어도 같다
// - 다른 고객사 줄 0건: 세션의 DB만 읽는다(고객사 B DB에는 A의 씨앗이 없음)
// - 비용 표: 넣기와 같은 꼴 — 내보낸 CSV · 엑셀을 비용 넣기(readCostSheet → setCosts)로 다시 넣으면 값이 그대로
// - 행동 기록 export 한 줄
import { readSheet } from "read-excel-file/node"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { COPY, sourceName } from "../../app/copy"
import { toCsv, toXlsx } from "../../lib/export/file"
import { costTable, SALES_TABLES, salesTable } from "../../lib/export/sales"
import { parseSalesQuery, trendMarks } from "../../lib/sales/query"
import {
  tableAds,
  tableChannels,
  tableProducts,
  tableReflected,
  tableTrend,
} from "../../lib/sales/view"
import { parseCsv, readCostSheet } from "../../lib/settings/sheet"
import { recordExport, setCosts } from "../../lib/settings/write"
import { newDb, q, resetQueue, resetSettings } from "../collect-kit.mjs"
import { seedSales } from "../sales-seed.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const URL_B = env.DATABASE_URL_B
const db = newDb(URL_A, "sss-export")
const dbB = newDb(URL_B, "sss-export-b")
const TODAY = "2026-12-19"
const admin = { db, operatorId: "demo-a", tenant: "a" }

/** @param {Record<string, string>} params */
const query = (params) => {
  const r = parseSalesQuery(params, TODAY)
  if (!r.ok) throw new Error(r.error)
  return r.value
}
const Q = query({ from: "2026-11-30", to: "2026-12-02" })

/** CSV 바이트 → 칸(BOM · CRLF를 떼고). 수 칸은 글이 되므로 견줄 때 글로 맞춘다 @param {Uint8Array} b */
const csvCells = (b) => parseCsv(new TextDecoder().decode(b))
/** @param {ReadonlyArray<ReadonlyArray<unknown>>} rows */
const asText = (rows) =>
  rows.map((r) =>
    r.map((c) => (c === null || c === undefined ? "" : String(c))),
  )

beforeAll(async () => {
  Object.assign(process.env, env)
  await seedSales(db, URL_A)
  await resetQueue(URL_B)
  await resetSettings(URL_B)
})
afterAll(async () => {
  await resetQueue(URL_A)
  await resetSettings(URL_A)
  await db.$disconnect()
  await dbB.$disconnect()
})

describe("통합 매출 표 넷 — 파일 숫자 = 화면 숫자(T-53)", () => {
  it("채널별 · 매체별 · 상품별 · 일별 줄이 화면 함수와 같다", async () => {
    const ch = await salesTable(admin, "channels", Q, TODAY)
    const view = await tableChannels(db, Q, TODAY)
    // 받은 줄이 없는 곳은 화면 「—」 = 파일 빈칸(R-359 — 0과 가름)
    const had = (/** @type {boolean} */ h, /** @type {unknown} */ v) =>
      h ? v : null
    expect(ch.rows.map((r) => [r[0], r[1], r[2], r[3]])).toEqual(
      view.map((v) => [
        sourceName(v),
        had(v.hasData, v.sales),
        had(v.hasData, v.orders),
        v.reflected,
      ]),
    )
    expect(ch.rows.some((r) => r[1] === null)).toBe(true)
    // 손으로 셈한 값(sales.test.mjs): 판매 합 = 8000 + 10000 + 0 + 7000 + 3000 + 20000
    expect(ch.rows.reduce((x, r) => x + Number(r[1]), 0)).toBe(48000)

    const ad = await salesTable(admin, "ads", Q, TODAY)
    const adView = await tableAds(db, Q, TODAY)
    expect(ad.rows.map((r) => [r[0], r[1], r[2], r[3], r[4]])).toEqual(
      adView.map((v) => [
        sourceName(v),
        had(v.hasData, v.adCost),
        had(v.hasData, v.impressions),
        had(v.hasData, v.clicks),
        had(v.hasData, v.reportedRoas),
      ]),
    )
    expect(ad.rows.reduce((x, r) => x + Number(r[1]), 0)).toBe(8000)

    const pr = await salesTable(admin, "products", Q, TODAY)
    expect(pr.rows).toEqual(
      (await tableProducts(db, Q)).map((v) =>
        v.key === "none"
          ? ["상품 정보 없음", v.sales, v.orders, null] // 화면과 같은 이름 · 수량 빈칸(R-340)
          : [v.name, v.sales, v.orders, v.quantity],
      ),
    )
    expect(pr.rows.filter((r) => r[0] === "상품 정보 없음")).toHaveLength(1)
    expect(pr.rows.filter((r) => r[0] === "")).toEqual([])

    const daily = await salesTable(admin, "daily", Q, TODAY)
    const trend = await tableTrend(db, Q, TODAY)
    expect(daily.rows.map((r) => [r[0], r[1], r[2], r[3]])).toEqual(
      trend.map((v) => [
        v.from,
        v.to,
        had(v.hasSales, v.sales),
        had(v.hasAd, v.adCost),
      ]),
    )
    // 비교 기간(지난 기간)이 있으면 비교 자리의 날 둘 + 마지막 칸(R-342 — 하루를 골라도 추이는 7일 · 비교는 앞 7일)
    expect(daily.headers.slice(-3)).toEqual([
      "비교 시작일",
      "비교 끝일",
      "지난 기간 매출(원)",
    ])
    expect(daily.rows.map((r) => r.slice(-3))).toEqual(
      trend.map((v) => [v.compareFrom, v.compareTo, v.compareSales]),
    )
  })

  it("T-53 내보낸 일 · 주 · 월 표의 「잠정」 칸 = 화면 판정 — 반영 기준 뒤 날의 매출도 잠정(R-367)", async () => {
    const daily = await salesTable(admin, "daily", Q, TODAY)
    const trend = await tableTrend(db, Q, TODAY)
    const reflected = await tableReflected(db, Q, TODAY)
    const col = daily.headers.indexOf(COPY.screens.sales.provisional)
    expect(col).toBeGreaterThan(-1)
    // 씨앗: 브랜드 b2 판매 곳은 12.01까지 반영 → 12.02 줄의 매출은 받는 중(광고비 잠정은 아님) — 옛 판정(광고비 잠정 · 오늘)이면 빈칸
    expect(reflected).toBe("2026-12-01")
    const day2 = trend.find((v) => v.from === "2026-12-02")
    expect(day2?.provisional).toBe(false)
    expect(daily.rows.map((r) => r[col])).toEqual(
      trend.map((v) => {
        const m = trendMarks(v, reflected)
        return m.sales || m.ad ? COPY.screens.sales.provisional : null
      }),
    )
    expect(daily.rows.find((r) => r[0] === "2026-12-02")?.[col]).toBe(
      COPY.screens.sales.provisional,
    )
  })

  it("주 · 월로 묶어도 같은 함수 — 주 합 = 일 합(T-54)", async () => {
    const day = await salesTable(admin, "daily", Q, TODAY)
    const week = await salesTable(
      admin,
      "daily",
      { ...Q, group: "week" },
      TODAY,
    )
    const sum = (/** @type {typeof day} */ t) =>
      t.rows.reduce((x, r) => x + Number(r[2]), 0)
    expect(sum(week)).toBe(sum(day))
    expect(week.rows.length).toBeLessThan(day.rows.length)
  })

  it("T-57 캠페인 · 상품으로 거른 일별 파일은 ROAS 칸을 비움 · 거르지 않으면 냄(R-349 — 화면 일별 표와 같음)", async () => {
    const roasAt = (/** @type {{ headers: readonly string[] }} */ t) =>
      t.headers.indexOf(COPY.screens.sales.daily.cols.roas)
    const whole = await salesTable(admin, "daily", Q, TODAY)
    expect(whole.rows.some((r) => r[roasAt(whole)] !== null)).toBe(true)
    for (const over of [{ campaign: "G1-C1" }, { product: "A1-01" }]) {
      const t = await salesTable(admin, "daily", { ...Q, ...over }, TODAY)
      expect(
        t.rows.every((r) => r[roasAt(t)] === null),
        JSON.stringify(over),
      ).toBe(true)
    }
  })

  it("CSV · 엑셀로 쓴 뒤 다시 읽어도 같은 칸(BOM · 머리 · 줄)", async () => {
    for (const t of SALES_TABLES) {
      const table = await salesTable(admin, t, Q, TODAY)
      const csv = toCsv(table)
      expect([...csv.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
      expect(csvCells(csv)).toEqual(asText([table.headers, ...table.rows]))
      const xlsx = await readSheet(Buffer.from(await toXlsx(table)))
      expect(asText(xlsx)).toEqual(asText([table.headers, ...table.rows]))
    }
  })

  it("다른 고객사 줄 0건 — B 세션은 B DB만 읽는다", async () => {
    const who = { db: dbB }
    for (const t of ["channels", "ads", "products"]) {
      const table = await salesTable(who, /** @type {any} */ (t), Q, TODAY)
      expect(
        table.rows.reduce((x, r) => x + Number(r[1] ?? 0), 0),
        t,
      ).toBe(0)
    }
    // B DB에는 그 기간 줄이 없음 — 일별 칸은 0이 아니라 빈칸(R-359)
    const daily = await salesTable(who, "daily", Q, TODAY)
    expect(daily.rows.every((r) => r[2] === null && r[3] === null)).toBe(true)
  })
})

describe("비용 표 — 넣기와 같은 꼴(SC-7 설명 글 「내보낸 파일 꼴 그대로」)", () => {
  it("모든 줄 · 이름 · 적용 시작일 순 · 다시 넣으면 값이 그대로", async () => {
    await resetSettings(URL_A)
    const rows = [
      { target: "mall-p", value: 10.5, effectiveFrom: "2026-12-01" },
      { target: "mall-c", value: 12, effectiveFrom: "2026-11-01" },
      { target: "mall-p", value: 9.5, effectiveFrom: "2026-11-01" },
    ]
    expect(
      (await setCosts(admin, "c1", { kind: "fee_rate", via: "table", rows }))
        .ok,
    ).toBe(true)
    const t = await costTable(admin, "fee_rate")
    expect(t.headers).toEqual(["대상", "값", "적용 시작일"])
    expect(t.rows).toEqual([
      ["모의몰 C", 12, "2026-11-01"],
      ["모의몰 P", 9.5, "2026-11-01"],
      ["모의몰 P", 10.5, "2026-12-01"],
    ])
    const before = await q(
      URL_A,
      "select kind, target, value::text, effective_from::text from cost_rate order by 1, 2, 4",
    )
    for (const [name, bytes] of /** @type {const} */ ([
      ["fee.csv", toCsv(t)],
      ["fee.xlsx", await toXlsx(t)],
    ])) {
      const sheet = await readCostSheet(name, bytes)
      if (!sheet.ok) throw new Error(`${name} ${sheet.error}`)
      expect(
        sheet.lines.map((l) => [l.target, l.value, l.effectiveFrom]),
      ).toEqual(t.rows)
      const again = await setCosts(admin, `c-${name}`, {
        kind: "fee_rate",
        via: "file",
        rows: sheet.lines.map(({ target, value, effectiveFrom }) => ({
          target,
          value,
          effectiveFrom,
        })),
      })
      expect(again, name).toEqual({ ok: true, data: { count: 3 } })
      expect(
        await q(
          URL_A,
          "select kind, target, value::text, effective_from::text from cost_rate order by 1, 2, 4",
        ),
      ).toEqual(before)
    }
  })

  it("원가 · 배송비는 브랜드 이름 · 원 단위 수", async () => {
    await resetSettings(URL_A)
    await setCosts(admin, "c2", {
      kind: "shipping_won",
      via: "table",
      rows: [{ target: "b2", value: 3000, effectiveFrom: "2026-12-01" }],
    })
    expect((await costTable(admin, "shipping_won")).rows).toEqual([
      ["브랜드 A2", 3000, "2026-12-01"],
    ])
    expect((await costTable(admin, "cogs_rate")).rows).toEqual([])
  })
})

describe("행동 기록", () => {
  it("내보내기 한 번 = export 한 줄(조회자도 남음)", async () => {
    await resetSettings(URL_A)
    await recordExport({ db, operatorId: "demo-a-viewer", tenant: "a" }, "x1", {
      table: "channels",
      format: "csv",
      rows: 3,
    })
    expect(
      await q(
        URL_A,
        "select operator_id, request_id, kind, detail from operator_action",
      ),
    ).toEqual([
      {
        operator_id: "demo-a-viewer",
        request_id: "x1",
        kind: "export",
        detail: { table: "channels", format: "csv", rows: 3 },
      },
    ])
  })
})
