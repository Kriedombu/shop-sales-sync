// 먼저 순서 5 판정 표 C1(주소) · C10 · C12 · C13 · C25 · C28 · C30(plan a5-plan.md) — 빌드한 앱의 예약 주소 · Server Action · 화면
// 서버의 고객사 주소는 운영과 같게 연결 하나(connection_limit=1 · pgbouncer=true)로 띄운다(data-model.md 「연결 구성」)
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import puppeteer from "puppeteer"
import { q, resetQueue, SEED_ACCOUNTS, until } from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { login, loginButton, startServer } from "./server.mjs"

const ROOT = join(import.meta.dirname, "../..")
/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const DB = { a: env.DATABASE_URL_A, b: env.DATABASE_URL_B }
const SECRET = createHash("sha256").update(`${Math.random()}`).digest("hex")
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
const PORT = 3933

/** 운영과 같은 연결 설정 */
const prodLike = (/** @type {string} */ url) => {
  const u = new URL(url)
  u.searchParams.set("pgbouncer", "true")
  u.searchParams.set("connection_limit", "1")
  return u.toString()
}
const serverEnv = {
  ...env,
  DATABASE_URL_A: prodLike(env.DATABASE_URL_A),
  DATABASE_URL_B: prodLike(env.DATABASE_URL_B),
}

/** @type {Awaited<ReturnType<typeof startServer>>} */
let srv
/** @type {string} */
let base

beforeAll(async () => {
  srv = await startServer({
    port: PORT,
    tenantEnv: serverEnv,
    extraEnv: {
      CRON_SECRET: SECRET,
      MOCK_ADMIN_KEY: ADMIN_KEY,
      MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
    },
  })
  base = srv.base
})

afterAll(async () => {
  await srv?.stop()
  await resetQueue(DB.a) // 다음 파일이 빈 큐를 전제로 함(파일 순서는 vitest가 정함)
  await resetQueue(DB.b) // 다음 파일이 빈 큐를 전제로 함(파일 순서는 vitest가 정함)
})

beforeEach(async () => {
  await resetQueue(DB.a)
  await resetQueue(DB.b)
})

/** 고객사마다 작업 · 「깨웠다」 수 */
async function counts() {
  /** @type {Record<string, { jobs: number, trig: number }>} */
  const out = {}
  for (const [t, url] of Object.entries(DB))
    out[t] = (
      await q(
        url,
        "SELECT (SELECT count(*)::int FROM collect_job) AS jobs, (SELECT count(*)::int FROM trigger_log) AS trig",
      )
    )[0]
  return out
}

/** @param {string} b @param {Record<string, string>} [headers] */
const cron = (b, headers = {}, method = "GET") =>
  fetch(`${b}/api/cron/collect`, { method, headers })

describe("C12 예약 주소 보호 (T-12)", () => {
  it("비밀 값 없이 · 틀리게 → 401 · 작업 0건 · 깨웠다 기록 0", async () => {
    for (const h of /** @type {Record<string, string>[]} */ ([
      {},
      { Authorization: "Bearer wrong" },
      { Authorization: `Bearer ${SECRET}x` },
      { Authorization: SECRET },
    ])) {
      const r = await cron(base, h)
      expect(r.status).toBe(401)
      expect(await r.json()).toMatchObject({ code: "UNAUTHENTICATED" })
    }
    expect(await counts()).toEqual({
      a: { jobs: 0, trig: 0 },
      b: { jobs: 0, trig: 0 },
    })
  })

  it("서버에 비밀 값이 없으면 500 CONFIG · 작업 0건", async () => {
    const s = await startServer({
      port: PORT + 2,
      tenantEnv: serverEnv,
      extraEnv: { CRON_SECRET: "" },
    })
    try {
      const r = await cron(s.base, { Authorization: "Bearer " })
      expect(r.status).toBe(500)
      expect(await r.json()).toMatchObject({ code: "CONFIG" })
    } finally {
      await s.stop()
    }
    expect(await counts()).toEqual({
      a: { jobs: 0, trig: 0 },
      b: { jobs: 0, trig: 0 },
    })
  })
})

describe("C1 예약 주소가 겹쳐 두 번 불림 (T-01) · C30 한 실행의 물리 연결 수", () => {
  it("GET · POST가 동시에: 고객사마다 작업 한 벌(시드 계정 수) · 깨웠다 두 줄 · 모두 끝 · 연결 수를 잼", async () => {
    let watching = true
    /** @type {Record<string, number>} */
    const peak = { a: 0, b: 0 }
    /** @type {Record<string, unknown[]>} 가장 많을 때의 연결 행 */
    const seen = { a: [], b: [] }
    const watch = (async () => {
      while (watching) {
        for (const [t, url] of Object.entries(DB)) {
          const r = await q(
            url,
            // 앱(고객사 역할)이 연 클라이언트 연결만 — autovacuum 같은 배경 프로세스 · 시험 도구(sss-*)는 빼고 셈
            `SELECT pid, client_port, state, left(query, 80) AS query FROM pg_stat_activity
             WHERE datname = current_database() AND backend_type = 'client backend'
               AND usename = current_user AND application_name NOT LIKE 'sss-%'`,
          )
          if (r.length > peak[t]) {
            peak[t] = r.length
            seen[t] = r
          }
        }
        await new Promise((r) => setTimeout(r, 25))
      }
    })()
    const auth = { Authorization: `Bearer ${SECRET}` }
    const [r1, r2] = await Promise.all([
      cron(base, { ...auth, "x-request-id": "cron-1" }, "GET"),
      cron(base, { ...auth, "x-request-id": "cron-2" }, "POST"),
    ])
    watching = false
    await watch
    expect(r1.status).toBe(200)
    expect(r2.status).toBe(200)
    const b1 = await r1.json()
    const b2 = await r2.json()
    for (const t of ["a", "b"]) {
      const x = b1.tenants.find((/** @type {any} */ v) => v.tenant === t)
      const y = b2.tenants.find((/** @type {any} */ v) => v.tenant === t)
      expect(x.ok && y.ok, JSON.stringify([x, y])).toBe(true)
      expect(x.enqueued + y.enqueued).toBe(SEED_ACCOUNTS)
      expect(x.done + y.done).toBe(SEED_ACCOUNTS)
    }
    const c = await counts()
    expect(c).toEqual({
      a: { jobs: SEED_ACCOUNTS, trig: 2 },
      b: { jobs: SEED_ACCOUNTS, trig: 2 },
    })
    for (const url of Object.values(DB)) {
      const st = await q(
        url,
        "SELECT status::text, count(*)::int AS n FROM collect_job GROUP BY 1",
      )
      expect(st).toEqual([{ status: "done", n: SEED_ACCOUNTS }])
    }
    console.log(
      `C30 한 실행(예약 둘 동시 · 고객사 둘)의 고객사 DB 물리 연결 최대: A ${peak.a} · B ${peak.b}`,
    )
    // 연결 하나 설정에서 고객사마다 앱이 여는 연결은 하나
    expect(peak.a, JSON.stringify(seen.a)).toBeLessThanOrEqual(1)
    expect(peak.b, JSON.stringify(seen.b)).toBeLessThanOrEqual(1)
  })
})

describe("C10 고객사 A의 DB가 끊긴 채 예약 (T-10)", () => {
  it("B는 끝까지 · A는 db_unavailable", async () => {
    const s = await startServer({
      port: PORT + 1,
      tenantEnv: {
        ...serverEnv,
        DATABASE_URL_A: prodLike("postgresql://nobody:x@127.0.0.1:1/none"),
      },
      extraEnv: {
        CRON_SECRET: SECRET,
        MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
      },
    })
    try {
      const r = await cron(s.base, { Authorization: `Bearer ${SECRET}` })
      expect(r.status).toBe(200)
      const body = await r.json()
      expect(body.tenants).toEqual([
        { tenant: "a", ok: false, error: "db_unavailable" },
        expect.objectContaining({
          tenant: "b",
          ok: true,
          enqueued: SEED_ACCOUNTS,
          done: SEED_ACCOUNTS,
          waiting: 0,
        }),
      ])
      expect(s.stderr()).not.toMatch(/postgresql:\/\//)
    } finally {
      await s.stop()
    }
  })
})

describe("Server Action 「지금 수집」", () => {
  const manifest = JSON.parse(
    readFileSync(
      join(ROOT, ".next/server/server-reference-manifest.json"),
      "utf8",
    ),
  )
  const ACTION = /** @type {string} */ (
    Object.keys(manifest.node).find(
      (id) => manifest.node[id].exportedName === "collectNow",
    )
  )

  /** @param {string | null} cookie */
  async function press(cookie) {
    const r = await fetch(`${base}/collect`, {
      method: "POST",
      headers: {
        Origin: base,
        "Next-Action": ACTION,
        "Content-Type": "text/plain;charset=UTF-8",
        ...(cookie ? { Cookie: `__Host-sid=${cookie}` } : {}),
      },
      body: "[]",
    })
    const text = await r.text()
    const m = /"alreadyRunning":(true|false)/.exec(text)
    return {
      status: r.status,
      text,
      alreadyRunning: m ? m[1] === "true" : null,
    }
  }
  const page = async (/** @type {string} */ cookie) =>
    (
      await fetch(`${base}/collect`, {
        headers: { Cookie: `__Host-sid=${cookie}` },
      })
    ).text()

  it("C13 로그인 없이: 거절 · 작업 0건 (T-13)", async () => {
    expect(ACTION).toBeTruthy()
    const r = await press(null)
    expect(r.text).toContain("UNAUTHENTICATED")
    expect(await counts()).toEqual({
      a: { jobs: 0, trig: 0 },
      b: { jobs: 0, trig: 0 },
    })
  })

  it("C25 연타: 돌고 있는 실행을 돌려줌 · 새 작업 0건 (T-39) · C28 바로 응답 · 「수집 중」 → 끝나면 요약", async () => {
    // 모의몰 P의 첫 요청이 15초 늦게 옴 → 우리 타임아웃 10초 뒤 다시 → 그동안 실행이 돌고 있음(시간에 기대지 않고 사고로 늦춤)
    const f = await fetch(`${base}/mock/_admin/faults`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ADMIN_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        tenant: "a",
        source: "mall-p",
        fault: "slow",
        on: true,
      }),
    })
    expect(f.status).toBe(200)
    const { cookie } = await login(base, "demo-a")
    const s = /** @type {string} */ (cookie?.value)
    const t0 = Date.now()
    const first = await press(s)
    const answeredMs = Date.now() - t0
    expect(first.alreadyRunning, first.text.slice(0, 300)).toBe(false)
    expect(answeredMs).toBeLessThan(5000)
    const second = await press(s)
    expect(second.alreadyRunning).toBe(true)
    let c = await counts()
    expect(c.a).toEqual({ jobs: SEED_ACCOUNTS, trig: 2 })
    expect(c.b).toEqual({ jobs: 0, trig: 0 })
    expect(await page(s)).toContain(`수집 중 · 작업 ${SEED_ACCOUNTS}개 중`)
    await until(
      async () =>
        (
          await q(
            DB.a,
            "SELECT count(*)::int AS n FROM collect_job WHERE status = 'done'",
          )
        )[0].n === SEED_ACCOUNTS,
      { timeoutMs: 120000, everyMs: 500, what: `작업 ${SEED_ACCOUNTS}개 끝` },
    )
    expect(await page(s)).toContain(
      `작업 ${SEED_ACCOUNTS}개 중 ${SEED_ACCOUNTS}개 끝`,
    )
    c = await counts()
    expect(c.a.jobs).toBe(SEED_ACCOUNTS)
  })
})

describe("C28 브라우저에서 「지금 수집」 (N2 · T-42 재료)", () => {
  it("누르면 바로 「시작」 → 「수집 중」 → 다시 불러오지 않고 3초마다 다시 읽어 끝 요약", async () => {
    // 모의몰 P의 첫 요청을 늦춰(15초 · 우리 타임아웃 10초) 실행이 돌고 있는 동안을 확실히 만든다
    const f = await fetch(`${base}/mock/_admin/faults`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ADMIN_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        tenant: "a",
        source: "mall-p",
        fault: "slow",
        on: true,
      }),
    })
    expect(f.status).toBe(200)
    const browser = await puppeteer.launch({ headless: true })
    try {
      const page = await openPage(await browser.createBrowserContext())
      await page.goto(`${base}/login`, { waitUntil: "networkidle0" })
      await Promise.all([
        page.waitForNavigation({ waitUntil: "networkidle0" }),
        page.click(loginButton("demo-a")),
      ])
      await page.goto(`${base}/collect`, { waitUntil: "networkidle0" })
      await page.evaluate(() => {
        ;/** @type {any} */ (window).__sameDocument = true
      })
      const text = () => page.evaluate(() => document.body.innerText)
      const t0 = Date.now()
      await page.click("button ::-p-text(지금 수집)")
      await page.waitForFunction(
        () => document.body.innerText.includes("수집을 시작했습니다"),
        { timeout: 5000 },
      )
      const answeredMs = Date.now() - t0
      expect(answeredMs).toBeLessThan(5000)
      await page.waitForFunction(
        (n) =>
          new RegExp(`수집 중 · 작업 ${n}개 중 \\d+개 끝`).test(
            document.body.innerText,
          ),
        { timeout: 10000 },
        SEED_ACCOUNTS,
      )
      await page.waitForFunction(
        (n) => document.body.innerText.includes(`작업 ${n}개 중 ${n}개 끝`),
        { timeout: 120000, polling: 500 },
        SEED_ACCOUNTS,
      )
      expect(await text()).not.toContain("수집 중 · 작업")
      expect(await text()).not.toContain("수집을 시작했습니다")
      // 페이지를 다시 불러오지 않았다(router.refresh로 서버에서 다시 읽음)
      expect(
        await page.evaluate(() => /** @type {any} */ (window).__sameDocument),
      ).toBe(true)
    } finally {
      await browser.close()
    }
  }, 180000)
})
