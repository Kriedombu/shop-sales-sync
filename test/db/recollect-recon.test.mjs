// 운영 DB에 새 은행 · 정산서 계정만 60일 받기(scripts/db/supabase.mjs recollectRecon · `pnpm supabase:recollect-recon` · 뒤 순서 13-G).
// 빈 큐에서 시작해: 은행 · 정산서 계정만 받음(판매 · 광고 원본 0) · 은행 · 정산서 곳의 사고만 끔(다른 곳의 사고는 그대로) ·
// 대조 검사(배포 뒤 확인과 같은 것)가 모두 초록 · 판정 0. 계정 하나를 멈추면(작업 수 ≠ 계정 수) 판정이 빨강
import { randomBytes } from "node:crypto"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { readTenants } from "../../lib/db/tenants.mjs"
import { mockFaultsOff, recollectRecon } from "../../scripts/db/supabase.mjs"
import { q, resetQueue } from "../collect-kit.mjs"
import { mockServer } from "../mock-http.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const KEY = randomBytes(18).toString("hex")
/** @type {Awaited<ReturnType<typeof mockServer>>} */
let mock
/** @type {ReturnType<typeof mockFaultsOff>} */
let faultsOff
const tenantA = () => {
  const t = readTenants(env).find((x) => x.id === "a")
  if (!t) throw new Error("고객사 a 없음")
  return t
}

beforeAll(async () => {
  Object.assign(process.env, env, { MOCK_ADMIN_KEY: KEY })
  mock = await mockServer()
  faultsOff = mockFaultsOff(mock.base, KEY)
  await resetQueue(URL_A)
}, 60_000)
afterAll(async () => {
  await faultsOff?.("a") // 켠 사고가 다음 파일로 번지지 않게(R-007)
  await q(URL_A, "UPDATE source_account SET paused_at = NULL")
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함(파일 순서는 vitest가 정함)
  await mock?.close()
})

/** @param {string} source @param {string} fault */
async function faultOn(source, fault) {
  const r = await fetch(`${mock.base}/mock/_admin/faults`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tenant: "a", source, fault, on: true }),
  })
  expect(r.status, await r.clone().text()).toBe(200)
}
/** 켜진 사고(곳 · 사고) */
async function faultsNow() {
  const r = await fetch(`${mock.base}/mock/_admin/faults?tenant=a`, {
    headers: { Authorization: `Bearer ${KEY}` },
  })
  return (await r.json()).faults
    .filter((/** @type {any} */ f) => f.on)
    .map((/** @type {any} */ f) => `${f.source}:${f.fault}`)
}

describe("은행 · 정산서 계정만 60일 받기(recollect-recon)", () => {
  it("빈 큐에서: 은행 · 정산서만 받음 · 그 곳의 사고만 끔 · 대조 검사 초록 · 판정 0", async () => {
    await faultOn("bank-k", "deposit_short")
    await faultOn("mall-p", "rate_limit")
    const failed = await recollectRecon([tenantA()], {
      mock: { base: mock.base, faultsOff },
    })
    expect(failed).toBe(0)
    expect(await faultsNow()).toEqual(["mall-p:rate_limit"])
    const kinds = await q(
      URL_A,
      `SELECT s.kind::text AS kind, count(*)::int AS n FROM raw_record r
         JOIN source_account a ON a.id = r.account_id JOIN source s ON s.code = a.source_code
        GROUP BY s.kind ORDER BY s.kind`,
    )
    expect(kinds.map((k) => k.kind)).toEqual(["bank", "settlement"])
    const [cases] = await q(
      URL_A,
      `SELECT count(*)::int AS n,
              count(*) FILTER (WHERE status IN ('missing', 'amount_diff', 'duplicate', 'ambiguous', 'no_statement'))::int AS open
         FROM recon_case`,
    )
    expect(cases.n).toBeGreaterThan(50)
    expect(cases.open).toBe(0) // 시험(T-90)과 같은 62일 — 창 첫머리에 「정산서 없는 입금」이 생기지 않음
  }, 180_000)

  it("받는 날이 모자라 안 맞음이 생기면 판정 빨강(예약처럼 7일 — 위반 주입)", async () => {
    await resetQueue(URL_A)
    const failed = await recollectRecon([tenantA()], {
      mock: { base: mock.base, faultsOff },
      days: 6,
    })
    expect(failed).toBe(1)
  }, 180_000)

  it("계정 하나가 멈춰 작업 수 ≠ 계정 수면 판정 빨강", async () => {
    await q(
      URL_A,
      "UPDATE source_account SET paused_at = now() WHERE source_code = 'settle-l'",
    )
    const failed = await recollectRecon([tenantA()], {
      mock: { base: mock.base, faultsOff },
    })
    expect(failed).toBe(1)
  }, 180_000)
})
