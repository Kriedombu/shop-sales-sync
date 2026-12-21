// 먼저 순서 4 판정 표 M1-M14 — 빌드한 앱의 /mock/*에 HTTP로(plan a4-plan.md · docs/spec/api.md 「모의 채널 · 매체 계약」 · 「사고 손잡이」)
// 사고가 남긴 바뀜(금액 바뀜 · 끼어듦 · 빠짐)이 다른 시험에 섞이지 않게 시험마다 다른 날짜 구간을 쓴다:
// F07은 2-5일 전에 걸림 → 결정성 · 계약은 14-20일 전 · 경계 밀림은 25일 전 이후
import { createHash, createHmac } from "node:crypto"
import pg from "pg"
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import { reconnectSource, testConnection } from "../../lib/ops/sources"
import { newDb } from "../collect-kit.mjs"
import { startServer } from "./server.mjs"

const env = inject("tenantEnv")
const PORT = 3931
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
/** @type {Awaited<ReturnType<typeof startServer>>} */
let srv
/** @type {string} */
let base

const DB = { a: env.DATABASE_URL_A, b: env.DATABASE_URL_B }

/** @param {string} url @param {string} sql @param {unknown[]} [params] */
async function q(url, sql, params = []) {
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  try {
    return (await c.query(sql, params)).rows
  } finally {
    await c.end()
  }
}

/** 지금까지 쌓인 mock.change의 마지막 id — 이 뒤의 줄만 읽는다 */
const changeMark = async () =>
  Number(
    (await q(DB.a, "select coalesce(max(id), 0) as n from mock.change"))[0].n,
  )

/** @typedef {{ client_id: string, secret: string, refresh_token: string | null }} Cred */
/** @type {Record<string, Record<string, Cred>>} 고객사 → "<브랜드>/<곳>" → 자격 */
const cred = { a: {}, b: {} }

const DAY = 86400000
const kst = (/** @type {number} */ ms) =>
  new Date(ms + 9 * 3600000).toISOString().slice(0, 10)
const utc = (/** @type {number} */ ms) =>
  new Date(ms).toISOString().slice(0, 10)
/** n일 전 한국 날짜 */
const ago = (/** @type {number} */ n) => kst(Date.now() - n * DAY)
const kstStart = (/** @type {string} */ d) =>
  Date.parse(`${d}T00:00:00Z`) - 9 * 3600000
const hashOf = (/** @type {unknown} */ x) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex")

/** @param {string} path @param {RequestInit} [init] */
const call = (path, init) => fetch(`${base}${path}`, init)

/** 사고 손잡이 */
async function fault(
  /** @type {string} */ tenant,
  /** @type {string} */ source,
  /** @type {string} */ name,
  on = true,
  /** @type {string | undefined} */ param = undefined,
) {
  const r = await call("/mock/_admin/faults", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ADMIN_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tenant, source, fault: name, on, param }),
  })
  expect(r.status, await r.clone().text()).toBe(200)
  return r.json()
}

/** 사고 스위치 목록 */
async function faults(/** @type {string} */ tenant) {
  const r = await call(`/mock/_admin/faults?tenant=${tenant}`, {
    headers: { Authorization: `Bearer ${ADMIN_KEY}` },
  })
  return /** @type {{ faults: any[] }} */ (await r.json()).faults
}

// ── 곳마다 부르는 법(단순 클라이언트 — 겹쳐 받지 않음 · 재시도 없음 · 판 규칙 없음) ──

async function tokenP(tenant = "a", brand = "b1") {
  const c = cred[tenant][`${brand}/mall-p`]
  const r = await call("/mock/mall-p/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: c.client_id,
      client_secret: c.secret,
    }),
  })
  expect(r.status).toBe(200)
  return /** @type {any} */ (await r.json()).access_token
}

async function ordersP(
  /** @type {string} */ tok,
  /** @type {string} */ from,
  /** @type {string} */ to,
  page = 1,
) {
  return call(
    `/mock/mall-p/v1/orders?from=${from}&to=${to}&page=${page}&size=50`,
    {
      headers: { Authorization: `Bearer ${tok}` },
    },
  )
}

const apiKeyC = (tenant = "a", brand = "b1") => {
  const c = cred[tenant][`${brand}/mall-c`]
  return `${c.client_id}.${c.secret}`
}

async function salesC(/** @type {string} */ query, key = apiKeyC()) {
  return call(`/mock/mall-c/api/sales?${query}`, {
    headers: { "X-Api-Key": key },
  })
}

/** 모의몰 O 서명 요청 */
async function settleO(
  /** @type {string} */ query,
  {
    tenant = "a",
    brand = "b1",
    ts = Math.floor(Date.now() / 1000),
    badSig = false,
  } = {},
) {
  const c = cred[tenant][`${brand}/mall-o`]
  const path = "/mock/mall-o/settlements"
  const sig = createHmac("sha256", c.secret)
    .update(`${ts}\nGET\n${path}\n${query}`)
    .digest("hex")
  return call(`${path}?${query}`, {
    headers: {
      "X-Mo-Key": c.client_id,
      "X-Mo-Timestamp": String(ts),
      "X-Mo-Signature": badSig
        ? sig.replace(/^./, sig[0] === "0" ? "1" : "0")
        : sig,
    },
  })
}

async function tokenL(tenant = "a", brand = "b1") {
  const c = cred[tenant][`${brand}/mall-l`]
  const r = await call("/mock/mall-l/v2/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: c.client_id, password: c.secret }),
  })
  expect(r.status).toBe(200)
  return /** @type {any} */ (await r.json()).token
}

/** 매체 G: 갱신 토큰을 쓰고 새 갱신 토큰을 기억 */
async function tokenG(tenant = "a", brand = "b1") {
  const c = cred[tenant][`${brand}/ad-g`]
  const r = await call("/mock/ad-g/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: /** @type {string} */ (c.refresh_token),
    }),
  })
  expect(r.status).toBe(200)
  const b = /** @type {any} */ (await r.json())
  c.refresh_token = b.refresh_token
  return b.access_token
}

async function tokenM(tenant = "a", brand = "b1") {
  const c = cred[tenant][`${brand}/ad-m`]
  const r = await call("/mock/ad-m/v1/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${c.client_id}:${c.secret}`).toString("base64")}`,
    },
  })
  expect(r.status).toBe(200)
  return /** @type {any} */ (await r.json()).token
}

/** 쪽 번호로 끝까지(겹치지 않음) */
async function allP(
  /** @type {string} */ tok,
  /** @type {string} */ from,
  /** @type {string} */ to,
) {
  /** @type {any[]} */
  const out = []
  for (let page = 1; ; page++) {
    const r = await ordersP(tok, from, to, page)
    expect(r.status).toBe(200)
    const b = /** @type {any} */ (await r.json())
    out.push(...b.items)
    if (b.items.length < b.size || page * b.size >= b.total)
      return { items: out, last: b }
  }
}

/** 오프셋으로 끝까지. step = limit − 겹침 */
async function allO(/** @type {string} */ query, step = 100, opts = {}) {
  /** @type {any[]} */
  const out = []
  /** @type {number[]} */
  const totals = []
  for (let offset = 0; ; offset += step) {
    const r = await settleO(`${query}&offset=${offset}&limit=100`, opts)
    expect(r.status).toBe(200)
    const b = /** @type {any} */ (await r.json())
    totals.push(b.total)
    out.push(...b.rows)
    if (offset + 100 >= b.total) return { rows: out, totals }
  }
}

beforeAll(async () => {
  for (const tenant of /** @type {const} */ (["a", "b"])) {
    const rows = await q(
      DB[tenant],
      `select c.client_id, c.secret, c.refresh_token, a.brand_id, a.source_code
       from source_credential c join source_account a on a.id = c.account_id`,
    )
    for (const r of rows)
      cred[tenant][`${r.brand_id}/${r.source_code}`] = {
        client_id: r.client_id,
        secret: r.secret,
        refresh_token: r.refresh_token,
      }
  }
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: { MOCK_ADMIN_KEY: ADMIN_KEY },
  })
  base = srv.base
}, 120000)

// 매체 G 갱신 토큰은 쓸 때마다 바뀐다 — 이 파일이 돌린 새 토큰을 연결 정보에 되돌려 적어 다음 파일(수집기)이 맞는 토큰을 쓰게 한다
// (파일 순서는 vitest가 지난 실행 기록으로 정해 CI와 로컬이 다를 수 있음)
afterAll(async () => {
  for (const tenant of /** @type {const} */ (["a", "b"]))
    for (const [key, c] of Object.entries(cred[tenant])) {
      const [brand, source] = key.split("/")
      if (source !== "ad-g") continue
      await q(
        DB[tenant],
        `update source_credential c set refresh_token = $1, access_token = null, access_expires_at = null
         from source_account a where a.id = c.account_id and a.brand_id = $2 and a.source_code = 'ad-g'`,
        [c.refresh_token, brand],
      )
    }
  srv?.stop()
})

// 시험이 중간에 멈춰도 켠 사고가 다음 시험으로 번지지 않게 모두 끈다
afterEach(async () => {
  for (const tenant of ["a", "b"])
    for (const f of await faults(tenant))
      if (f.on) await fault(tenant, f.source, f.fault, false)
})

describe("M1 · M8 · M9 계약 꼴 · 정렬 · 덮은 끝(곳 여섯)", () => {
  it("모의몰 P: 칸 · 한국 시각 · 기간 · 쪽 번호 끝 · 주문 시각 내림차순 · range_end = to", async () => {
    const tok = await tokenP()
    const from = ago(20)
    const to = ago(14)
    const { items, last } = await allP(tok, from, to)
    expect(items.length).toBe(last.total)
    expect(new Set(items.map((x) => x.order_no)).size).toBe(items.length)
    expect(Object.keys(items[0]).sort()).toEqual([
      "amount",
      "lines",
      "order_no",
      "ordered_at",
      "rev",
      "status",
    ])
    for (const x of items) {
      // 상품 줄(먼저 순서 7 · C4): 칸 넷 · 금액 합 = 주문 금액
      expect(x.lines.length).toBeGreaterThan(0)
      for (const l of x.lines)
        expect(Object.keys(l).sort()).toEqual(["amount", "name", "qty", "sku"])
      expect(
        x.lines.reduce(
          (/** @type {number} */ a, /** @type {any} */ l) => a + l.amount,
          0,
        ),
      ).toBe(x.amount)
      expect(x.ordered_at).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/,
      )
      expect(
        x.ordered_at.slice(0, 10) >= from && x.ordered_at.slice(0, 10) <= to,
      ).toBe(true)
      expect(Number.isInteger(x.amount)).toBe(true)
      expect(["paid", "cancelled"]).toContain(x.status)
      expect(x.rev).toBe(1)
    }
    for (let i = 1; i < items.length; i++) {
      const a = items[i - 1]
      const b = items[i]
      expect(
        a.ordered_at > b.ordered_at ||
          (a.ordered_at === b.ordered_at && a.order_no > b.order_no),
      ).toBe(true)
    }
    expect(last.range_end).toBe(to)
  })

  it("모의몰 C: 칸 · 소수 문자열 · UTC · [since, until) · 커서 끝 null · id 오름차순 · coverage_until = until", async () => {
    const since = new Date(kstStart(ago(16))).toISOString()
    const until = new Date(kstStart(ago(14))).toISOString()
    /** @type {any[]} */
    const all = []
    let query = `since=${since}&until=${until}&limit=100`
    for (;;) {
      const r = await salesC(query)
      expect(r.status).toBe(200)
      const b = /** @type {any} */ (await r.json())
      expect(b.coverage_until).toBe(until)
      all.push(...b.data)
      if (b.next_cursor === null) break
      query = `cursor=${encodeURIComponent(b.next_cursor)}&limit=100`
    }
    expect(all.length).toBeGreaterThan(150)
    expect(Object.keys(all[0]).sort()).toEqual([
      "amount",
      "id",
      "product_code",
      "product_name",
      "quantity",
      "sold_at",
      "updated_at",
    ])
    for (let i = 0; i < all.length; i++) {
      const x = all[i]
      expect(x.amount).toMatch(/^\d+\.\d{2}$/)
      expect(x.sold_at).toMatch(/Z$/)
      expect(x.sold_at >= since && x.sold_at < until).toBe(true)
      if (i > 0) expect(x.id).toBeGreaterThan(all[i - 1].id)
      // 한 건에 상품 하나(먼저 순서 7 · C4)
      expect(x.product_code).toMatch(/^[AB]\d+-\d{2}$/)
      expect(Number.isInteger(x.quantity) && x.quantity > 0).toBe(true)
    }
  })

  it("모의몰 O: 칸 · 정산일 · 공급가 + 부가세 · 오프셋 끝 · 정산일 · 번호 오름차순", async () => {
    const from = ago(20)
    const to = ago(18)
    const { rows, totals } = await allO(`date_from=${from}&date_to=${to}`)
    expect(rows.length).toBe(totals[0])
    expect(Object.keys(rows[0]).sort()).toEqual([
      "settle_date",
      "settle_no",
      "supply",
      "vat",
    ])
    for (let i = 0; i < rows.length; i++) {
      const x = rows[i]
      expect(x.settle_date >= from && x.settle_date <= to).toBe(true)
      expect(Number.isInteger(x.supply) && Number.isInteger(x.vat)).toBe(true)
      if (i > 0) {
        const p = rows[i - 1]
        expect(
          p.settle_date < x.settle_date ||
            (p.settle_date === x.settle_date && p.settle_no < x.settle_no),
        ).toBe(true)
      }
    }
  })

  it("모의몰 L: 배열 · Unix 밀리초 · updated_since 이상 · Link 끝 · 수정 시각 오름차순", async () => {
    const tok = await tokenL()
    const since = kstStart(ago(16))
    /** @type {any[]} */
    const all = []
    let url = `/mock/mall-l/v2/orders?updated_since=${since}&per_page=100`
    for (let n = 0; n < 200; n++) {
      const r = await call(url, { headers: { Authorization: `Bearer ${tok}` } })
      expect(r.status).toBe(200)
      all.push(.../** @type {any[]} */ (await r.json()))
      const link = r.headers.get("link")
      if (!link) break
      const m = /<([^>]+)>; rel="next"/.exec(link)
      expect(m).not.toBeNull()
      const u = new URL(/** @type {RegExpExecArray} */ (m)[1])
      url = `${u.pathname}${u.search}`
    }
    expect(Object.keys(all[0]).sort()).toEqual([
      "created_ms",
      "discount",
      "id",
      "total_price",
      "updated_ms",
    ])
    expect(new Set(all.map((x) => x.id)).size).toBe(all.length)
    for (let i = 0; i < all.length; i++) {
      expect(all[i].updated_ms).toBeGreaterThanOrEqual(since)
      if (i > 0)
        expect(
          all[i - 1].updated_ms < all[i].updated_ms ||
            (all[i - 1].updated_ms === all[i].updated_ms &&
              all[i - 1].id < all[i].id),
        ).toBe(true)
    }
  })

  it("매체 G: 하루치 한 번 · 마이크로 · UTC 날짜 · 캠페인 순 · 어제 final · 오늘 partial", async () => {
    const tok = await tokenG()
    const y = utc(Date.now() - 15 * DAY)
    const r = await call(`/mock/ad-g/reports/daily?date=${y}`, {
      headers: { Authorization: `Bearer ${tok}` },
    })
    expect(r.status).toBe(200)
    const b = /** @type {any} */ (await r.json())
    expect(b.date).toBe(y)
    expect(b.status).toBe("final")
    expect(b.rows).toHaveLength(6)
    expect(Object.keys(b.rows[0]).sort()).toEqual([
      "campaign_id",
      "clicks",
      "conversions_value_micros",
      "cost_micros",
      "impressions",
    ])
    // 매체가 보고한 전환 매출(마이크로 정수 · 먼저 순서 7 · C13)
    for (const x of b.rows)
      expect(Number.isInteger(x.conversions_value_micros)).toBe(true)
    expect(b.rows.map((/** @type {any} */ x) => x.campaign_id)).toEqual(
      [...b.rows.map((/** @type {any} */ x) => x.campaign_id)].sort(),
    )
    for (const x of b.rows) expect(x.cost_micros).toBeGreaterThan(1_000_000)
    const t = await call(`/mock/ad-g/reports/daily?date=${utc(Date.now())}`, {
      headers: { Authorization: `Bearer ${tok}` },
    })
    expect(/** @type {any} */ (await t.json()).status).toBe("partial")
  })

  it("매체 M: 칸 · 한국 날짜 · (날짜, 광고) 순 · 페이지 토큰 끝 · 31일 넘으면 range_end까지", async () => {
    const tok = await tokenM()
    const start = ago(20)
    const end = ago(14)
    /** @type {any[]} */
    const all = []
    let query = `start=${start}&end=${end}`
    for (;;) {
      const r = await call(`/mock/ad-m/v1/insights?${query}`, {
        headers: { Authorization: `Bearer ${tok}` },
      })
      expect(r.status).toBe(200)
      const b = /** @type {any} */ (await r.json())
      expect(b.range_end).toBe(end)
      all.push(...b.rows)
      if (!b.next_page_token) break
      query = `start=${start}&end=${end}&page_token=${b.next_page_token}`
    }
    expect(all).toHaveLength(7 * 12)
    expect(Object.keys(all[0]).sort()).toEqual([
      "ad_id",
      "campaign_id",
      "clicks",
      "date",
      "impressions",
      "purchase_value",
      "spend",
      "version",
    ])
    // 광고 셋이 한 캠페인 · 전환 매출은 원 정수(먼저 순서 7 · C9 · C13)
    const ads = new Map(
      all.map((/** @type {any} */ x) => [x.ad_id, x.campaign_id]),
    )
    const perCampaign = new Map()
    for (const c of ads.values())
      perCampaign.set(c, (perCampaign.get(c) ?? 0) + 1)
    expect([...perCampaign.values()].every((n) => n === 3)).toBe(true)
    for (const x of all) expect(Number.isInteger(x.purchase_value)).toBe(true)
    for (let i = 1; i < all.length; i++) {
      const p = all[i - 1]
      const x = all[i]
      expect(p.date < x.date || (p.date === x.date && p.ad_id < x.ad_id)).toBe(
        true,
      )
    }
    const long = await call(
      `/mock/ad-m/v1/insights?start=${ago(50)}&end=${ago(2)}`,
      {
        headers: { Authorization: `Bearer ${tok}` },
      },
    )
    const lb = /** @type {any} */ (await long.json())
    expect(lb.range_end).toBe(ago(20))
  })
})

describe("M3 · M4 · M5 인증", () => {
  it("틀린 자격은 곳마다 401", async () => {
    const pc = cred.a["b1/mall-p"]
    const p = await call("/mock/mall-p/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: pc.client_id,
        client_secret: "x",
      }),
    })
    expect([p.status, /** @type {any} */ (await p.json()).error]).toEqual([
      401,
      "invalid_client",
    ])
    const c = await salesC(
      "since=2026-01-01T00:00:00Z&until=2026-01-02T00:00:00Z",
      `${cred.a["b1/mall-c"].client_id}.x`,
    )
    expect([c.status, /** @type {any} */ (await c.json()).error]).toEqual([
      401,
      "invalid_api_key",
    ])
    const lc = cred.a["b1/mall-l"]
    const l = await call("/mock/mall-l/v2/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login: lc.client_id, password: "x" }),
    })
    expect(l.status).toBe(401)
    const mc = cred.a["b1/ad-m"]
    const m = await call("/mock/ad-m/v1/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${mc.client_id}:x`).toString("base64")}`,
      },
    })
    expect(m.status).toBe(401)
    const g = await call("/mock/ad-g/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: `${cred.a["b1/ad-g"].client_id}.nope`,
      }),
    })
    expect([g.status, /** @type {any} */ (await g.json()).error]).toEqual([
      401,
      "invalid_grant",
    ])
    const none = await ordersP("", ago(3), ago(2))
    expect([none.status, /** @type {any} */ (await none.json()).error]).toEqual(
      [401, "invalid_token"],
    )
  })

  it("만료된 토큰: P · G · M은 token_expired · L은 WWW-Authenticate invalid_token(만료 시각을 DB에서 앞당김 — 결정 4-2 ①)", async () => {
    const tp = await tokenP()
    const tl = await tokenL()
    const tg = await tokenG()
    const tm = await tokenM()
    await q(
      DB.a,
      "update mock.token set expires_at = now() - interval '1 second' where kind = 'access'",
    )
    const p = await ordersP(tp, ago(3), ago(2))
    expect([p.status, /** @type {any} */ (await p.json()).error]).toEqual([
      401,
      "token_expired",
    ])
    const l = await call(
      `/mock/mall-l/v2/orders?updated_since=${Date.now() - DAY}`,
      { headers: { Authorization: `Bearer ${tl}` } },
    )
    expect(l.status).toBe(401)
    expect(l.headers.get("www-authenticate")).toBe(
      'Bearer error="invalid_token"',
    )
    const g = await call(
      `/mock/ad-g/reports/daily?date=${utc(Date.now() - 2 * DAY)}`,
      { headers: { Authorization: `Bearer ${tg}` } },
    )
    expect(/** @type {any} */ (await g.json()).error).toBe("token_expired")
    const m = await call(
      `/mock/ad-m/v1/insights?start=${ago(3)}&end=${ago(2)}`,
      { headers: { Authorization: `Bearer ${tm}` } },
    )
    expect(/** @type {any} */ (await m.json()).error).toBe("token_expired")
  })

  it("M4 모의몰 O 서명: ±300초 밖 · 서명 틀림 · 맞음", async () => {
    const query = `date_from=${ago(20)}&date_to=${ago(20)}&offset=0&limit=100`
    const old = await settleO(query, {
      ts: Math.floor(Date.now() / 1000) - 301,
    })
    expect([old.status, /** @type {any} */ (await old.json()).error]).toEqual([
      401,
      "stale_timestamp",
    ])
    const bad = await settleO(query, { badSig: true })
    expect([bad.status, /** @type {any} */ (await bad.json()).error]).toEqual([
      401,
      "bad_signature",
    ])
    expect((await settleO(query)).status).toBe(200)
  })

  it("M5 매체 G 갱신 토큰: 한 번 쓴 것은 바로 무효 · 같은 것으로 동시에 두 번 → 하나만 성공", async () => {
    const c = cred.a["b1/ad-g"]
    const used = /** @type {string} */ (c.refresh_token)
    await tokenG()
    const again = await call("/mock/ad-g/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: used,
      }),
    })
    expect([
      again.status,
      /** @type {any} */ (await again.json()).error,
    ]).toEqual([401, "invalid_grant"])
    const same = /** @type {string} */ (c.refresh_token)
    const both = await Promise.all(
      [0, 1].map(() =>
        call("/mock/ad-g/oauth/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "refresh_token",
            refresh_token: same,
          }),
        }),
      ),
    )
    const ok = both.filter((r) => r.status === 200)
    expect(both.map((r) => r.status).sort()).toEqual([200, 401])
    c.refresh_token = /** @type {any} */ (await ok[0].json()).refresh_token
  })
})

describe("M6 · M7 결정성 · 고객사 경계", () => {
  it("같은 기간은 몇 번 받아도 · 앱을 다시 띄워도 같음 · 고객사가 다르면 다름", async () => {
    const from = ago(19)
    const to = ago(17)
    const one = hashOf((await allP(await tokenP(), from, to)).items)
    const two = hashOf((await allP(await tokenP(), from, to)).items)
    expect(two).toBe(one)
    srv.stop()
    await new Promise((r) => srv.proc.once("exit", r))
    srv = await startServer({
      port: PORT,
      tenantEnv: env,
      extraEnv: { MOCK_ADMIN_KEY: ADMIN_KEY },
    })
    base = srv.base
    expect(hashOf((await allP(await tokenP(), from, to)).items)).toBe(one)
    expect(hashOf((await allP(await tokenP("b"), from, to)).items)).not.toBe(
      one,
    )
  }, 120000)

  it("고객사 표시만 바꾼 자격 · 토큰은 401 · A에 켠 사고는 B와 A의 다른 곳에 안 남", async () => {
    const pc = cred.a["b1/mall-p"]
    const swapped = await call("/mock/mall-p/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: pc.client_id.replace(/^a-/, "b-"),
        client_secret: pc.secret,
      }),
    })
    expect(swapped.status).toBe(401)
    const tok = await tokenP()
    const forged = await ordersP(tok.replace(/^a-/, "b-"), ago(3), ago(2))
    expect(forged.status).toBe(401)
    await fault("a", "mall-p", "rate_limit")
    expect((await ordersP(await tokenP("b"), ago(3), ago(2))).status).toBe(200)
    expect(
      (
        await salesC(
          `since=${new Date(kstStart(ago(3))).toISOString()}&until=${new Date(kstStart(ago(2))).toISOString()}`,
        )
      ).status,
    ).toBe(200)
    expect((await ordersP(tok, ago(3), ago(2))).status).toBe(429)
    await fault("a", "mall-p", "rate_limit", false)
  })
})

describe("M10 · M13 · M14 커서 · 관리 주소 · 저절로 꺼짐", () => {
  it("M10 모의몰 C 커서가 60분을 넘으면 400 cursor_expired", async () => {
    const r = await salesC(
      `since=${new Date(kstStart(ago(21))).toISOString()}&until=${new Date(kstStart(ago(19))).toISOString()}&limit=50`,
    )
    const b = /** @type {any} */ (await r.json())
    expect(b.next_cursor).toBeTruthy()
    await q(
      DB.a,
      "update mock.cursor set issued_at = now() - interval '61 minutes' where id = $1",
      [b.next_cursor],
    )
    const e = await salesC(`cursor=${encodeURIComponent(b.next_cursor)}`)
    expect([e.status, /** @type {any} */ (await e.json()).error]).toEqual([
      400,
      "cursor_expired",
    ])
  })

  it("M13 관리 주소: 키 없음 · 틀림 401 · 다른 출처 사전 요청에 허용 머리글 없음 · 모르는 값 400 · 지원하지 않는 사고 400", async () => {
    const body = JSON.stringify({
      tenant: "a",
      source: "mall-p",
      fault: "rate_limit",
      on: true,
    })
    const post = (/** @type {Record<string, string>} */ h, b = body) =>
      call("/mock/_admin/faults", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...h },
        body: b,
      })
    expect((await post({})).status).toBe(401)
    expect(
      (await post({ Authorization: "Bearer wrong-key-wrong-key" })).status,
    ).toBe(401)
    const pre = await call("/mock/_admin/faults", {
      method: "OPTIONS",
      headers: {
        Origin: "https://evil.example",
        "Access-Control-Request-Method": "POST",
      },
    })
    expect(pre.headers.get("access-control-allow-origin")).toBeNull()
    const auth = { Authorization: `Bearer ${ADMIN_KEY}` }
    for (const b of [
      { tenant: "z", source: "mall-p", fault: "rate_limit", on: true },
      { tenant: "a", source: "mall-x", fault: "rate_limit", on: true },
      { tenant: "a", source: "mall-p", fault: "nope", on: true },
      { tenant: "a", source: "mall-p", fault: "rate_limit", on: "yes" },
      {
        tenant: "a",
        source: "mall-p",
        fault: "rate_limit",
        on: true,
        param: "many",
      },
    ])
      expect((await post(auth, JSON.stringify(b))).status).toBe(400)
    const un = await post(
      auth,
      JSON.stringify({
        tenant: "a",
        source: "mall-c",
        fault: "shift_insert",
        on: true,
      }),
    )
    expect([un.status, /** @type {any} */ (await un.json()).error]).toEqual([
      400,
      "unsupported_fault",
    ])
  })

  it("M14 켠 뒤 30분이 지나면 꺼짐(꺼지는 시각을 앞당김)", async () => {
    await fault("a", "mall-c", "rate_limit")
    await q(
      DB.a,
      "update mock.fault set expires_at = now() - interval '1 second' where source_code = 'mall-c'",
    )
    expect(
      (
        await salesC(
          `since=${new Date(kstStart(ago(3))).toISOString()}&until=${new Date(kstStart(ago(2))).toISOString()}`,
        )
      ).status,
    ).toBe(200)
    expect(
      (await faults("a")).find(
        (f) => f.source === "mall-c" && f.fault === "rate_limit",
      )?.on,
    ).toBe(false)
  })
})

describe("M11 · M12 사고 F01-F12", () => {
  it("F01 인증 만료: 다음 요청 401 · 한 번 뒤 꺼짐 · 새 토큰은 됨", async () => {
    const tok = await tokenP()
    await fault("a", "mall-p", "expire_token")
    const r = await ordersP(tok, ago(3), ago(2))
    expect([r.status, /** @type {any} */ (await r.json()).error]).toEqual([
      401,
      "token_expired",
    ])
    expect(
      (await faults("a")).find((f) => f.fault === "expire_token")?.on,
    ).toBe(false)
    expect((await ordersP(await tokenP(), ago(3), ago(2))).status).toBe(200)
  })

  it("F02 호출 제한: 3번 429 · Retry-After 2 · 넷째는 200 · long이면 600", async () => {
    await fault("a", "mall-c", "rate_limit")
    const query = `since=${new Date(kstStart(ago(3))).toISOString()}&until=${new Date(kstStart(ago(2))).toISOString()}`
    for (let i = 0; i < 3; i++) {
      const r = await salesC(query)
      expect([r.status, r.headers.get("retry-after")]).toEqual([429, "2"])
    }
    expect((await salesC(query)).status).toBe(200)
    await fault("a", "mall-c", "rate_limit", true, "long")
    const l = await salesC(query)
    expect([l.status, l.headers.get("retry-after")]).toEqual([429, "600"])
    await fault("a", "mall-c", "rate_limit", false)
  })

  it("F03 페이지 중간 실패: 첫 페이지는 그대로 · 두 번째 페이지에 500 한 번(sticky는 세 번) · 매체 G는 두 번째 요청", async () => {
    const query = `date_from=${ago(22)}&date_to=${ago(20)}&limit=100`
    await fault("a", "mall-o", "fail_page")
    expect((await settleO(`${query}&offset=0`)).status).toBe(200)
    expect((await settleO(`${query}&offset=100`)).status).toBe(500)
    expect((await settleO(`${query}&offset=100`)).status).toBe(200)
    await fault("a", "mall-o", "fail_page", true, "sticky")
    const s = []
    for (let i = 0; i < 4; i++)
      s.push((await settleO(`${query}&offset=100`)).status)
    expect(s).toEqual([500, 500, 500, 200])
    const tok = await tokenG()
    await fault("a", "ad-g", "fail_page")
    const g1 = await call(
      `/mock/ad-g/reports/daily?date=${utc(Date.now() - 20 * DAY)}`,
      { headers: { Authorization: `Bearer ${tok}` } },
    )
    const g2 = await call(
      `/mock/ad-g/reports/daily?date=${utc(Date.now() - 19 * DAY)}`,
      { headers: { Authorization: `Bearer ${tok}` } },
    )
    expect([g1.status, g2.status]).toEqual([200, 500])
  })

  it("F04 일부 구간만 응답: 그 기간의 모든 페이지가 가운데 날까지 · 다른 기간은 끝까지", async () => {
    const tok = await tokenP()
    await fault("a", "mall-p", "partial_range")
    const from = ago(24)
    const to = ago(18)
    const p1 = /** @type {any} */ (
      await (await ordersP(tok, from, to, 1)).json()
    )
    const p2 = /** @type {any} */ (
      await (await ordersP(tok, from, to, 2)).json()
    )
    expect([p1.range_end, p2.range_end]).toEqual([ago(21), ago(21)])
    for (const x of [...p1.items, ...p2.items])
      expect(x.ordered_at.slice(0, 10) <= ago(21)).toBe(true)
    const other = /** @type {any} */ (
      await (await ordersP(tok, ago(13), ago(12), 1)).json()
    )
    expect(other.range_end).toBe(ago(12))
  })

  it("F05 타임아웃: 다음 요청 하나가 15초 늦음 · sticky는 세 번", async () => {
    const tok = await tokenM()
    await fault("a", "ad-m", "slow")
    const t0 = Date.now()
    const r = await call(
      `/mock/ad-m/v1/insights?start=${ago(10)}&end=${ago(9)}`,
      { headers: { Authorization: `Bearer ${tok}` } },
    )
    expect(r.status).toBe(200)
    expect(Date.now() - t0).toBeGreaterThanOrEqual(15000)
    await fault("a", "ad-m", "slow", true, "sticky")
    expect(
      (await faults("a")).find((f) => f.source === "ad-m" && f.fault === "slow")
        ?.remaining,
    ).toBe(3)
    await fault("a", "ad-m", "slow", false)
  }, 60000)

  it("F06 같은 페이지 중복 응답: 두 번째 페이지 요청에 첫 페이지 내용 · 다시 부르면 진짜 두 번째 페이지", async () => {
    const tok = await tokenP()
    const from = ago(13)
    const to = ago(11)
    const p1 = /** @type {any} */ (
      await (await ordersP(tok, from, to, 1)).json()
    )
    await fault("a", "mall-p", "repeat_page")
    const dup = /** @type {any} */ (
      await (await ordersP(tok, from, to, 2)).json()
    )
    expect(dup.items.map((/** @type {any} */ x) => x.order_no)).toEqual(
      p1.items.map((/** @type {any} */ x) => x.order_no),
    )
    const real = /** @type {any} */ (
      await (await ordersP(tok, from, to, 2)).json()
    )
    expect(real.items[0].order_no).not.toBe(p1.items[0].order_no)
  })

  it("F07 며칠 뒤 바뀌는 정산 · F08 옛 응답: 판이 오르고 금액이 바뀜 → 옛 판 사고는 바뀌기 전 판을 한 번 줌", async () => {
    const tok = await tokenP()
    // mock.change는 시험 파일 사이에 비우지 않는다 — 이 시험이 일으킨 줄만(앞 파일의 고침을 세지 않음)
    const mark = await changeMark()
    await fault("a", "mall-p", "revise_amounts")
    const after = (await allP(tok, ago(5), ago(2))).items
    const changed = await q(
      DB.a,
      "select client_id, external_id, item, prev from mock.change where kind = 'revise' and client_id like '%mall-p' and id > $1",
      [mark],
    )
    expect(changed).toHaveLength(6)
    const mine = changed.filter(
      (c) => c.client_id === cred.a["b1/mall-p"].client_id,
    )
    // 고르는 건은 앞서 고친 건일 수도 있다(판 2 → 3) — 판은 「고치기 전 + 1」로 견준다
    for (const c of mine) {
      const got = after.find((x) => x.order_no === c.external_id)
      expect(c.item.rev).toBe(Number(c.prev.rev) + 1)
      expect(got?.rev).toBe(c.item.rev)
      expect(got?.amount).toBe(c.item.amount)
      expect(c.item.amount).not.toBe(c.prev.amount)
    }
    // F08은 응답 한 번: 바뀐 건이 처음 들어 있는 페이지만 옛 판 · 그 뒤 페이지 · 다음 받기는 새 판.
    // 「바뀐 건」은 이 시험이 고친 것만이 아니라 지금까지 고친 건 모두(앞 시험 파일이 고친 것 포함 —
    // 모의 서버는 모두 옛 판을 안다) → 지금 판이 2 이상인 건 전체로 옛 판 페이지를 찾는다
    const cur = new Map(
      after.map((/** @type {any} */ x) => [x.order_no, Number(x.rev)]),
    )
    const ids = new Set(
      [...cur].filter(([, rev]) => rev >= 2).map(([id]) => id),
    )
    for (const c of mine) expect(ids.has(c.external_id)).toBe(true)
    await fault("a", "mall-p", "stale_read")
    const pages = []
    for (let page = 1; ; page++) {
      const b = /** @type {any} */ (
        await (await ordersP(tok, ago(5), ago(2), page)).json()
      )
      pages.push(b.items)
      if (page * b.size >= b.total) break
    }
    const hit = pages.map((items) =>
      items.filter((/** @type {any} */ x) => ids.has(x.order_no)),
    )
    const first = hit.findIndex((h) => h.length > 0)
    expect(first).toBeGreaterThanOrEqual(0)
    for (const x of hit[first])
      expect(x.rev).toBe(Number(cur.get(x.order_no)) - 1)
    for (const h of hit.slice(first + 1))
      for (const x of h) expect(x.rev).toBe(cur.get(x.order_no))
    expect(
      (await faults("a")).find(
        (f) => f.source === "mall-p" && f.fault === "stale_read",
      )?.on,
    ).toBe(false)
    const fresh = (await allP(tok, ago(5), ago(2))).items
    for (const c of mine)
      expect(fresh.find((x) => x.order_no === c.external_id)?.rev).toBe(
        c.item.rev,
      )
    // L: 고쳐진 건은 끝으로 옮겨 감(M8)
    const tl = await tokenL()
    const markL = await changeMark()
    await fault("a", "mall-l", "revise_amounts")
    const since = Date.now() - 2 * 60000
    const r = await call(
      `/mock/mall-l/v2/orders?updated_since=${kstStart(ago(1))}&per_page=100`,
      { headers: { Authorization: `Bearer ${tl}` } },
    )
    expect(r.status).toBe(200)
    const lr = await q(
      DB.a,
      "select external_id from mock.change where kind = 'revise' and client_id = $1 and id > $2",
      [cred.a["b1/mall-l"].client_id, markL],
    )
    expect(lr).toHaveLength(3)
    /** @type {any[]} */
    const tail = []
    let url = `/mock/mall-l/v2/orders?updated_since=${since}&per_page=100`
    for (let n = 0; n < 50; n++) {
      const x = await call(url, { headers: { Authorization: `Bearer ${tl}` } })
      tail.push(.../** @type {any[]} */ (await x.json()))
      const m = /<([^>]+)>; rel="next"/.exec(x.headers.get("link") ?? "")
      if (!m) break
      const u = new URL(m[1])
      url = `${u.pathname}${u.search}`
    }
    for (const c of lr)
      expect(tail.map((x) => String(x.id))).toContain(c.external_id)
  })

  it("F09 경계 밀림 — 끼어듦: 겹치지 않고 넘기면 중복 5건", async () => {
    const tok = await tokenP()
    const from = ago(30)
    const to = ago(26)
    await fault("a", "mall-p", "shift_insert")
    const { items } = await allP(tok, from, to)
    const seen = new Map()
    for (const x of items) seen.set(x.order_no, (seen.get(x.order_no) ?? 0) + 1)
    expect([...seen.values()].filter((n) => n > 1)).toHaveLength(5)
    expect(
      (await faults("a")).find((f) => f.fault === "shift_insert")?.on,
    ).toBe(false)
  })

  it("F10 경계 밀림 — 빠짐: 겹치지 않으면 누락 5 · 겹침 20이면 누락 0 · many(30)면 겹침 20으로도 누락 · total이 20보다 많이 줆", async () => {
    const missing = async (
      /** @type {string} */ from,
      /** @type {string} */ to,
      /** @type {number} */ step,
      /** @type {string | undefined} */ param,
    ) => {
      await fault("a", "mall-o", "shift_remove", true, param)
      const got = await allO(`date_from=${from}&date_to=${to}`, step)
      const final = await allO(`date_from=${from}&date_to=${to}`, 100)
      const keys = new Set(got.rows.map((x) => x.settle_no))
      return {
        missing: final.rows.filter((x) => !keys.has(x.settle_no)).length,
        drop: got.totals[0] - got.totals[got.totals.length - 1],
      }
    }
    expect(await missing(ago(42), ago(40), 100, undefined)).toEqual({
      missing: 5,
      drop: 5,
    })
    expect(await missing(ago(46), ago(44), 80, undefined)).toEqual({
      missing: 0,
      drop: 5,
    })
    const many = await missing(ago(50), ago(48), 80, "many")
    expect(many.missing).toBeGreaterThan(0)
    expect(many.drop).toBe(30)
  })

  it("F11 · F12 판 정보는 같은데 내용이 다름(M · C)", async () => {
    const tok = await tokenM()
    const query = `start=${ago(12)}&end=${ago(12)}`
    const before = /** @type {any} */ (
      await (
        await call(`/mock/ad-m/v1/insights?${query}`, {
          headers: { Authorization: `Bearer ${tok}` },
        })
      ).json()
    ).rows[0]
    await fault("a", "ad-m", "same_rev_diff")
    const odd = /** @type {any} */ (
      await (
        await call(`/mock/ad-m/v1/insights?${query}`, {
          headers: { Authorization: `Bearer ${tok}` },
        })
      ).json()
    ).rows[0]
    expect([odd.ad_id, odd.version]).toEqual([before.ad_id, before.version])
    expect(odd.spend).not.toBe(before.spend)
    const cq = `since=${new Date(kstStart(ago(12))).toISOString()}&until=${new Date(kstStart(ago(11))).toISOString()}&limit=10`
    const c0 = /** @type {any} */ (await (await salesC(cq)).json()).data[0]
    await fault("a", "mall-c", "same_time_diff")
    const c1 = /** @type {any} */ (await (await salesC(cq)).json()).data[0]
    expect([c1.id, c1.updated_at]).toEqual([c0.id, c0.updated_at])
    expect(c1.amount).not.toBe(c0.amount)
    const c2 = /** @type {any} */ (await (await salesC(cq)).json()).data[0]
    expect(c2.amount).toBe(c0.amount)
  })
})

// 먼저 순서 8(plan a8-plan.md 8-C · docs/spec/api.md 「매체 G 토큰 조회」 · 「모의 수신함」) — HTTP로
describe("M16 · M17 매체 G 토큰 조회 · 모의 수신함", () => {
  /** @param {string} token @param {string} [secret] */
  const introspect = (token, secret) => {
    const c = cred.a["b1/ad-g"]
    return call("/mock/ad-g/oauth/introspect", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${c.client_id}:${secret ?? c.secret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ token }),
    })
  }

  it("M16 지금 갱신 토큰은 active · 모르는 토큰은 inactive · 틀린 비밀은 401 · 조회는 회전하지 않음", async () => {
    const now = /** @type {string} */ (cred.a["b1/ad-g"].refresh_token)
    const a = await introspect(now)
    expect([a.status, await a.json()]).toEqual([
      200,
      {
        active: true,
        client_id: cred.a["b1/ad-g"].client_id,
        token_type: "refresh_token",
      },
    ])
    expect(await (await introspect("nope")).json()).toEqual({ active: false })
    expect((await introspect(now, "wrong")).status).toBe(401)
    // 조회 뒤에도 같은 갱신 토큰으로 토큰을 받음
    expect(await tokenG()).toBeTruthy()
    expect(await (await introspect(now)).json()).toEqual({ active: false })
  })

  it("M17 수신함: 관리 키 없이 401 · 모르는 고객사 400 · 만들기 201 · 받기 201 → 같은 키 200 · 보기 · 하나 보기 · 모르는 키 404", async () => {
    const make = (/** @type {unknown} */ body, auth = true) =>
      call("/mock/_admin/inbox", {
        method: "POST",
        headers: {
          ...(auth ? { Authorization: `Bearer ${ADMIN_KEY}` } : {}),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      })
    expect((await make({ tenant: "a" }, false)).status).toBe(401)
    expect((await make({ tenant: "zz" })).status).toBe(400)
    const m = await make({ tenant: "a" })
    expect(m.status).toBe(201)
    const { key } = /** @type {{ key: string }} */ (await m.json())
    expect(key).toMatch(/^a-[A-Za-z0-9_-]{22}$/)
    const send = () =>
      call(`/mock/inbox/${key}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "m17",
        },
        body: JSON.stringify({
          kind: "anomaly",
          title: "제목",
          body: "본문",
          subject: { brand: "b1" },
          created_at: new Date().toISOString(),
        }),
      })
    expect((await send()).status).toBe(201)
    expect((await send()).status).toBe(200)
    const list = /** @type {any} */ (
      await (await call(`/mock/inbox/${key}`)).json()
    ).items
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      idem_key: "m17",
      kind: "anomaly",
      title: "제목",
    })
    const one = /** @type {any} */ (
      await (await call(`/mock/inbox/${key}?id=${list[0].id}`)).json()
    ).item
    expect(one.body).toMatchObject({ subject: { brand: "b1" } })
    expect((await call(`/mock/inbox/a-${"x".repeat(22)}`)).status).toBe(404)
    expect((await call(`/mock/inbox/${key}?id=999999`)).status).toBe(404)
  })
})

describe("시험 연결 · 다시 연결(SC-6.2 · REQ-37 · T-69 · E38)", () => {
  const db = newDb(DB.a, "sss-mock-ops")
  const who = { db, operatorId: "demo-a", tenant: "a" }
  const http = () => ({
    baseUrl: base,
    timeoutMs: 5000,
    remainingMs: () => 30_000,
    sleep: async () => {},
  })
  afterAll(async () => {
    await db.$disconnect()
  })

  /** 계정 ID · 매체 G는 이 파일이 돌린 지금 갱신 토큰을 연결 정보에 적어 둠(조회는 저장된 토큰을 씀) */
  async function account(/** @type {string} */ source) {
    const c = cred.a[`b1/${source}`]
    const r = await q(
      DB.a,
      `update source_credential c set refresh_token = coalesce($2, c.refresh_token)
       from source_account a where a.id = c.account_id and a.brand_id = 'b1' and a.source_code = $1
       returning a.id::text`,
      [source, c.refresh_token],
    )
    return /** @type {string} */ (r[0].id)
  }

  it("곳 여섯: 맞는 자격은 ok · 틀린 비밀은 auth · 닿지 않으면 unreachable · 저장 0", async () => {
    for (const source of [
      "mall-p",
      "mall-c",
      "mall-o",
      "mall-l",
      "ad-g",
      "ad-m",
    ]) {
      const c = cred.a[`b1/${source}`]
      const accountId = await account(source)
      const good = await testConnection(
        who,
        { accountId, clientId: c.client_id, secret: c.secret },
        http(),
      )
      expect(good, source).toEqual({ ok: true, data: { ok: true } })
      const bad = await testConnection(
        who,
        { accountId, clientId: c.client_id, secret: `${c.secret}x` },
        http(),
      )
      expect(bad, source).toEqual({
        ok: true,
        data: { ok: false, error: "auth" },
      })
    }
    // 매체 G 조회가 갱신 토큰을 돌리지 않았음
    expect(await tokenG()).toBeTruthy()
    const c = cred.a["b1/mall-p"]
    const down = await testConnection(
      who,
      { source: "mall-p", clientId: c.client_id, secret: c.secret },
      { ...http(), baseUrl: "http://127.0.0.1:9" },
    )
    expect(down).toEqual({
      ok: true,
      data: { ok: false, error: "unreachable" },
    })
    expect(
      (
        await testConnection(
          who,
          { source: "file-sales", clientId: "x", secret: "y" },
          http(),
        )
      ).ok,
    ).toBe(false)
    expect(
      await q(
        DB.a,
        "select count(*)::int as n from operator_action where kind like 'source.%'",
      ),
    ).toEqual([{ n: 0 }])
  })

  it("T-69 다시 연결: 틀리면 저장 0 · 맞으면 접근 토큰을 비우고 auth_invalid로 끝내 실패한 작업만 다시 대기 · 비밀은 기록에 없음", async () => {
    const accountId = await account("mall-p")
    const c = cred.a["b1/mall-p"]
    await q(
      DB.a,
      `update source_credential set access_token = 'old', access_expires_at = now() + interval '1 hour'
       where account_id = $1`,
      [accountId],
    )
    const t = await q(
      DB.a,
      "insert into trigger_log (request_id, kind, enqueued) values ('t69', 'manual', 2) returning id::text",
    )
    const jobs = await q(
      DB.a,
      `insert into collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to, status, attempts,
         last_error_type, finished_at)
       values ($1, $2, 'manual', 't69-1', now() - interval '1 day', now(), 'failed_final', 5, 'auth_invalid', now()),
              ($1, $2, 'recollect', 't69-2', now() - interval '1 day', now(), 'failed_final', 5, 'server_error', now())
       returning id::text, last_error_type`,
      [accountId, t[0].id],
    )
    try {
      const wrong = await reconnectSource(
        who,
        "t69-wrong",
        { accountId, clientId: c.client_id, secret: `${c.secret}x` },
        http(),
      )
      expect(wrong).toMatchObject({
        ok: false,
        code: "INVALID",
        reason: "auth",
      })
      expect(
        await q(
          DB.a,
          "select access_token from source_credential where account_id = $1",
          [accountId],
        ),
      ).toEqual([{ access_token: "old" }])
      const r = await reconnectSource(
        who,
        "t69-ok",
        { accountId, clientId: ` ${c.client_id} `, secret: c.secret },
        http(),
      )
      expect(r).toEqual({ ok: true, data: { ok: true, requeued: 1 } })
      expect(
        await q(
          DB.a,
          "select client_id, access_token from source_credential where account_id = $1",
          [accountId],
        ),
      ).toEqual([{ client_id: c.client_id, access_token: null }])
      const st = await q(
        DB.a,
        "select last_error_type, status::text, attempts from collect_job where trigger_id = $1 order by dedupe_key",
        [t[0].id],
      )
      expect(st).toEqual([
        { last_error_type: "auth_invalid", status: "queued", attempts: 0 },
        {
          last_error_type: "server_error",
          status: "failed_final",
          attempts: 5,
        },
      ])
      const act = await q(
        DB.a,
        "select request_id, detail::text from operator_action where kind = 'source.reconnect'",
      )
      expect(act).toHaveLength(1)
      expect(act[0].request_id).toBe("t69-ok")
      expect(act[0].detail).not.toContain(c.secret)
    } finally {
      await q(
        DB.a,
        `delete from job_event where job_id in (select id from collect_job where trigger_id = $1);
         delete from collect_job where trigger_id = $1; delete from trigger_log where id = $1;
         delete from operator_action where request_id like 't69%'`.replaceAll(
          "$1",
          `'${t[0].id}'`,
        ),
      )
    }
    expect(jobs).toHaveLength(2)
  })
})

describe("M18 · M19 사고 F13 · F14 · 캠페인 예산(뒤 순서 12 · api.md 「캠페인 예산」)", () => {
  /** @param {string} tok @param {string} path @param {RequestInit} [init] */
  const authed = (tok, path, init = {}) =>
    call(path, {
      ...init,
      headers: { Authorization: `Bearer ${tok}`, ...(init.headers ?? {}) },
    })
  /** @param {string} tok @param {string} path @param {string} key @param {unknown} body */
  const postBudget = (tok, path, key, body) =>
    authed(tok, path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(body),
    })
  const uniq = () => `k-${Math.random().toString(36).slice(2)}`

  /** 매체 G 하루치 캠페인 → 원(마이크로 ÷ 1e6) */
  async function gDay(/** @type {string} */ tok, /** @type {string} */ day) {
    const b = /** @type {any} */ (
      await (await authed(tok, `/mock/ad-g/reports/daily?date=${day}`)).json()
    )
    return new Map(
      b.rows.map((/** @type {any} */ x) => [x.campaign_id, x.cost_micros]),
    )
  }

  it("F13 광고비 급증(G · M): 켠 뒤 다음 요청 때 첫 캠페인의 어제 광고비 = 앞 7일 평균 × 3 · 다른 캠페인 그대로 · 바뀜으로 남음", async () => {
    const y = ago(1)
    const tokG = await tokenG()
    const t0 = Date.now()
    const before = await gDay(tokG, y)
    let sum7 = 0
    const first = [...before.keys()].sort()[0]
    for (let k = 2; k <= 8; k++)
      sum7 += (await gDay(tokG, ago(k))).get(first) ?? 0
    await fault("a", "ad-g", "ad_spike")
    const after = await gDay(tokG, y)
    const t1 = Date.now()
    // 마이크로 반올림 차이까지
    expect(
      Math.abs(Number(after.get(first)) - (sum7 / 7) * 3),
    ).toBeLessThanOrEqual(1)
    // 다른 캠페인은 바뀜 없음. 매체 G는 하루를 UTC로 끊고 UTC 오늘은 지난 시간만큼만 보고한다(partial) —
    // 한국 00–09시에는 한국 어제 = UTC 오늘이라 두 읽기 사이에 그 비율만큼 자란다(2026-12-22 CI · 재현 R-086).
    // 그때는 자란 몫의 상한(읽은 시각의 비율)까지 · 급증(앞 7일 평균 × 3)은 이 범위를 크게 넘는다
    const start = Date.parse(`${y}T00:00:00Z`)
    const partial = utc(t0) === y || utc(t1) === y
    for (const [c, v] of before) {
      if (c === first) continue
      if (!partial) expect(after.get(c), c).toBe(v)
      else {
        expect(after.get(c), c).toBeGreaterThanOrEqual(v)
        expect(after.get(c), c).toBeLessThanOrEqual(
          Math.ceil(((v + 1) * (t1 - start)) / (t0 - start)),
        )
      }
    }
    // 한 번 쓰고 꺼짐 → 다시 받아도 같은 값(남은 바뀜)
    expect((await gDay(tokG, y)).get(first)).toBe(after.get(first))

    const tokM = await tokenM()
    /** @returns {Promise<Map<string, number>>} */
    const mByCampaign = async (/** @type {string} */ day) => {
      const b = /** @type {any} */ (
        await (
          await authed(tokM, `/mock/ad-m/v1/insights?start=${day}&end=${day}`)
        ).json()
      )
      const m = new Map()
      for (const x of b.rows)
        m.set(x.campaign_id, (m.get(x.campaign_id) ?? 0) + x.spend)
      return m
    }
    const mBefore = await mByCampaign(y)
    const c1 = [...mBefore.keys()].sort()[0]
    let m7 = 0
    for (let k = 2; k <= 8; k++) m7 += (await mByCampaign(ago(k))).get(c1) ?? 0
    await fault("a", "ad-m", "ad_spike")
    const mAfter = await mByCampaign(y)
    // 광고 셋의 반올림(원) 차이까지
    expect(Math.abs(Number(mAfter.get(c1)) - (m7 / 7) * 3)).toBeLessThanOrEqual(
      3,
    )
    const rows = /** @type {any} */ (
      await (
        await authed(tokM, `/mock/ad-m/v1/insights?start=${y}&end=${y}`)
      ).json()
    ).rows.filter((/** @type {any} */ x) => x.campaign_id === c1)
    for (const x of rows) expect(x.version).toBeGreaterThanOrEqual(2)
  })

  it("M18 예산 읽기 · 바꾸기: 처음 예산은 범위 안 · 기대 값이 다르면 409 · 맞으면 200 · 같은 키는 처음 응답 · 다른 본문 422 · 범위 밖 422 · 다른 브랜드 캠페인 404", async () => {
    const tok = await tokenG()
    const path = "/mock/ad-g/campaigns/G1-01/budget"
    const g = /** @type {any} */ (await (await authed(tok, path)).json())
    expect(g.campaign_id).toBe("G1-01")
    const won = g.daily_budget_micros / 1_000_000
    expect(won % 10000).toBe(0)
    expect(won).toBeGreaterThanOrEqual(10000)
    const stale = await postBudget(tok, path, uniq(), {
      daily_budget_micros: 100000 * 1_000_000,
      expected_micros: g.daily_budget_micros + 10000 * 1_000_000,
    })
    expect(stale.status).toBe(409)
    expect(/** @type {any} */ (await stale.json()).error).toBe("budget_changed")
    const key = uniq()
    const next = won === 100000 ? 110000 : 100000
    const body = {
      daily_budget_micros: next * 1_000_000,
      expected_micros: g.daily_budget_micros,
    }
    const ok = await postBudget(tok, path, key, body)
    expect(ok.status).toBe(200)
    const okBody = /** @type {any} */ (await ok.json())
    expect(okBody.previous_micros).toBe(g.daily_budget_micros)
    expect(okBody.daily_budget_micros).toBe(next * 1_000_000)
    expect(okBody.request_id).toMatch(/^ad-g-/)
    // 같은 키 · 같은 본문: 처음 응답 그대로(기대 값이 이제 틀려도 409가 아님 — 다시 바꾸지 않음)
    const again = await postBudget(tok, path, key, body)
    expect(again.status).toBe(200)
    expect(await again.json()).toEqual(okBody)
    const diff = await postBudget(tok, path, key, {
      ...body,
      daily_budget_micros: 120000 * 1_000_000,
    })
    expect(diff.status).toBe(422)
    const out = await postBudget(tok, path, uniq(), {
      daily_budget_micros: 5000 * 1_000_000,
      expected_micros: next * 1_000_000,
    })
    expect(out.status).toBe(422)
    expect(
      (await authed(tok, "/mock/ad-g/campaigns/G2-01/budget")).status,
    ).toBe(404)
    expect(
      (await authed(tok, "/mock/ad-g/campaigns/G1-99/budget")).status,
    ).toBe(404)
    // 키가 없으면 400
    const nokey = await authed(tok, path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    expect(nokey.status).toBe(400)
    // 지금 예산 = 바꾼 값
    const now = /** @type {any} */ (await (await authed(tok, path)).json())
    expect(now.daily_budget_micros).toBe(next * 1_000_000)
    // B의 같은 캠페인 이름은 B의 것(A가 바꾼 값이 아님)
    const tokB = await tokenG("b")
    const gb = /** @type {any} */ (await (await authed(tokB, path)).json())
    expect(gb.updated_at).toBeNull()
  })

  it("M19 같은 키 동시 두 번 → 한 번만 바뀜 · 같은 응답 · 사고 F14 → 502 · 예산 그대로 · 같은 키 다시도 502(사고를 다시 쓰지 않음) · 매체 M(원)", async () => {
    const tok = await tokenM()
    const path = "/mock/ad-m/v1/campaigns/M1-C2/budget"
    const cur = /** @type {any} */ (await (await authed(tok, path)).json())
    const next = cur.daily_budget === 200000 ? 210000 : 200000
    const key = uniq()
    const body = { daily_budget: next, expected: cur.daily_budget }
    const [a, b] = await Promise.all([
      postBudget(tok, path, key, body),
      postBudget(tok, path, key, body),
    ])
    expect([a.status, b.status]).toEqual([200, 200])
    const [ab, bb] = await Promise.all([a.json(), b.json()])
    expect(ab).toEqual(bb)
    expect(/** @type {any} */ (ab).previous).toBe(cur.daily_budget)
    const rows = await q(
      DB.a,
      "select count(*)::int as n from mock.budget_request where idem_key = $1",
      [key],
    )
    expect(rows[0].n).toBe(1)

    await fault("a", "ad-m", "budget_fail")
    const k2 = uniq()
    const body2 = {
      daily_budget: next === 200000 ? 210000 : 200000,
      expected: next,
    }
    const f = await postBudget(tok, path, k2, body2)
    expect(f.status).toBe(502)
    expect(/** @type {any} */ (await f.json()).error).toBe(
      "budget_update_failed",
    )
    expect(
      /** @type {any} */ (await (await authed(tok, path)).json()).daily_budget,
    ).toBe(next)
    expect((await postBudget(tok, path, k2, body2)).status).toBe(502)
    // 사고는 한 번 — 새 키는 바뀜
    expect((await postBudget(tok, path, uniq(), body2)).status).toBe(200)
  })
})
