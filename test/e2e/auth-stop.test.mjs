// 먼저 순서 9 재현 기록 R-104 「인증 만료 뒤 멈춤」 — 끝내 실패 → 알림 · 저절로 멈춤 → 다시 연결 → 멈춘 커서부터 이어 받아 끝까지
// (앞서는 조각만 있었다: C24 끝내 실패 · T-72 저절로 멈춤 · T-69 다시 연결은 커서가 빈 작업을 SQL로 넣고 수집을 돌리지 않음)
// 다시 연결은 저절로 멈춤도 푼다 · 사람이 멈춘 것은 그대로(J-32 ①) · 다시 돌리기도 커서를 그대로 둔다 · 매체 G는 갱신 토큰이 거절되면 auth_invalid
import { createHash } from "node:crypto"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import { enqueue } from "../../lib/collect/queue.mjs"
import { runContext, runTenant } from "../../lib/collect/run.mjs"
import { rerunJob } from "../../lib/ops/runs"
import { reconnectSource } from "../../lib/ops/sources"
import {
  accountId,
  newDb,
  q,
  resetQueue,
  resetSettings,
  windowAgo,
} from "../collect-kit.mjs"
import { startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3958
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
/** @type {Awaited<ReturnType<typeof startServer>>} */
let srv
/** @type {string} */
let base
const db = newDb(URL_A, "sss-e2e-auth-stop")
const who = { db, operatorId: "demo-a", tenant: "a" }
/** 모의 매체 M이 두 쪽 넘게 나오는 기간 */
const WIDE = windowAgo(10, 1)
let runNo = 0

beforeAll(async () => {
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: {
      MOCK_ADMIN_KEY: ADMIN_KEY,
      MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
    },
  })
  base = srv.base
})

afterAll(async () => {
  await srv?.stop()
  await resetQueue(URL_A)
  await resetSettings(URL_A)
  await db.$disconnect()
})

beforeEach(async () => {
  await resetQueue(URL_A)
  await resetSettings(URL_A)
})

const http = () => ({
  baseUrl: base,
  timeoutMs: 5000,
  remainingMs: () => 30_000,
  sleep: async () => {},
})

/** 한 실행 — pages를 주면 그 쪽 수만 처리하고 예산이 끝난 것으로 함 */
async function run(/** @type {{ pages?: number }} */ o = {}) {
  const c = runContext(db, "a", `auth-stop-${++runNo}`, {
    baseUrl: base,
    sleep: async () => {},
  })
  if (o.pages !== undefined) {
    let reads = 0
    const n = o.pages
    Object.defineProperty(c, "pageStartAt", {
      get: () => (reads++ <= n ? Number.POSITIVE_INFINITY : 0),
    })
  }
  return runTenant(c)
}

async function jobFor(
  /** @type {string} */ source,
  kind = /** @type {"manual" | "recollect"} */ ("manual"),
) {
  const acc = await accountId(URL_A, "b1", source)
  const r = await enqueue(db, {
    kind,
    requestId: `auth-stop-${kind}-${source}-${Math.random()}`,
    accountIds: [acc],
    window: WIDE,
  })
  expect(r.jobIds).toHaveLength(1)
  return r.jobIds[0]
}
const job = async (/** @type {string} */ id) =>
  (await q(URL_A, "SELECT * FROM collect_job WHERE id = $1", [id]))[0]
const events = (/** @type {string} */ id) =>
  q(
    URL_A,
    "SELECT type::text AS type, error_type, detail, occurred_at, recovered_at FROM job_event WHERE job_id = $1 ORDER BY occurred_at, id",
    [id],
  )
const account = async (/** @type {string} */ id) =>
  (
    await q(
      URL_A,
      "SELECT paused_at, pause_reason::text, consecutive_failures FROM source_account WHERE id = $1",
      [id],
    )
  )[0]

describe("R-104 인증 만료 뒤 멈춤 → 다시 연결 → 멈춘 곳부터 이어 받기", () => {
  it("모의 매체 M: 끝내 실패(auth_invalid · 재시도 없음 · 커서 그대로) → 알림 · 저절로 멈춤 → 다시 연결이 멈춤을 풀고 작업을 다시 대기로 → 멈춘 커서부터 받아 끝 · 빠짐 0", async () => {
    const acc = await accountId(URL_A, "b1", "ad-m")
    const [{ secret }] = await q(
      URL_A,
      "SELECT secret FROM source_credential WHERE account_id = $1",
      [acc],
    )
    const [{ client_id: clientId }] = await q(
      URL_A,
      "SELECT client_id FROM source_credential WHERE account_id = $1",
      [acc],
    )
    await q(
      URL_A,
      "UPDATE source_account SET auto_pause_threshold = 1 WHERE id = $1",
      [acc],
    )
    try {
      const id = await jobFor("ad-m")
      // 한 쪽만 받고 예산이 끝남 → 커서는 둘째 쪽
      await run({ pages: 1 })
      const mid = await job(id)
      expect(mid.status).toBe("queued")
      expect(mid.pages_done).toBe(1)
      const saved = mid.cursor
      expect(Object.keys(saved).length).toBeGreaterThan(0)

      // 연결 정보가 틀어짐(비밀이 바뀜 · 접근 토큰 끝남)
      await q(
        URL_A,
        "UPDATE source_credential SET secret = 'rotated-elsewhere', access_token = NULL, access_expires_at = NULL WHERE account_id = $1",
        [acc],
      )
      await q(
        URL_A,
        "UPDATE collect_job SET next_run_at = clock_timestamp() WHERE id = $1",
        [id],
      )
      await run()
      const failed = await job(id)
      expect(failed).toMatchObject({
        status: "failed_final",
        attempts: 1,
        last_error_type: "auth_invalid",
        pages_done: 1,
      })
      expect(failed.cursor).toEqual(saved)
      expect(await account(acc)).toMatchObject({
        pause_reason: "auto",
        consecutive_failures: 1,
      })
      expect((await account(acc)).paused_at).not.toBeNull()
      const kinds = (
        await q(
          URL_A,
          "SELECT kind::text AS kind FROM notification WHERE subject->>'job' = $1 ORDER BY id",
          [id],
        )
      ).map((n) => n.kind)
      expect(kinds).toEqual(["job_failed_final", "source_auto_paused"])
      expect((await events(id)).map((e) => e.type)).toEqual(
        expect.arrayContaining(["failed_final", "auto_paused"]),
      )

      // 멈춘 동안은 새 작업을 넣지 않음
      const skipped = await enqueue(db, {
        kind: "manual",
        requestId: "r104-paused",
        accountIds: [acc],
        window: WIDE,
      })
      expect(skipped).toMatchObject({
        jobIds: [],
        skipped: [{ account_id: acc, reason: "paused" }],
      })

      // 다시 연결(맞는 비밀) → 멈춤이 풀리고 작업이 다시 대기 · 재시도 0 · 커서 그대로
      const r = await reconnectSource(
        who,
        "r104-reconnect",
        { accountId: acc, clientId, secret },
        http(),
      )
      expect(r).toEqual({ ok: true, data: { ok: true, requeued: 1 } })
      expect(await account(acc)).toMatchObject({
        paused_at: null,
        pause_reason: null,
        consecutive_failures: 0,
      })
      const requeued = await job(id)
      expect(requeued).toMatchObject({ status: "queued", attempts: 0 })
      expect(requeued.cursor).toEqual(saved)

      // 이어 받기: 다시 가져간 뒤 첫 페이지는 멈춘 커서에서 · 끝 · 복구
      await run()
      const done = await job(id)
      expect(done.status).toBe("done")
      const evs = await events(id)
      const afterRerun = evs.slice(evs.findIndex((e) => e.type === "rerun"))
      const firstPage = afterRerun.find((e) => e.type === "page_done")
      expect(firstPage?.detail.before).toEqual(saved)
      expect(afterRerun.map((e) => e.type)).toContain("done")
      // 복구: 앞 끝내 실패 사건에 복구 시각(실패 뒤 · 끝 전) · recovered 사건 하나(명세 data-model 272행 · G-2)
      const final = evs.find((e) => e.type === "failed_final")
      const doneAt = evs.findLast((e) => e.type === "done")?.occurred_at
      expect(final?.recovered_at).not.toBeNull()
      expect(+final?.recovered_at).toBeGreaterThanOrEqual(+final?.occurred_at)
      expect(+final?.recovered_at).toBeLessThanOrEqual(+doneAt)
      expect(evs.filter((e) => e.type === "recovered")).toHaveLength(1)

      // 빠진 것 없음: 같은 기간을 다시 받아도 새로 들어간 건 0
      const again = await jobFor("ad-m", "recollect")
      await run()
      expect(await job(again)).toMatchObject({ status: "done", inserted: 0 })
    } finally {
      await q(
        URL_A,
        "UPDATE source_credential SET secret = $2 WHERE account_id = $1",
        [acc, secret],
      )
      await q(
        URL_A,
        "UPDATE source_account SET auto_pause_threshold = 3, paused_at = NULL, paused_by = NULL, pause_reason = NULL, consecutive_failures = 0 WHERE id = $1",
        [acc],
      )
    }
  })

  it("사람이 멈춘 연결은 다시 연결해도 멈춘 채 · 작업은 다시 대기(다시 켜면 이어 받음)", async () => {
    const acc = await accountId(URL_A, "b1", "ad-m")
    const [c] = await q(
      URL_A,
      "SELECT client_id, secret FROM source_credential WHERE account_id = $1",
      [acc],
    )
    await q(
      URL_A,
      "UPDATE source_account SET paused_at = clock_timestamp(), paused_by = 'demo-a', pause_reason = 'manual' WHERE id = $1",
      [acc],
    )
    try {
      const r = await reconnectSource(
        who,
        "r104-manual",
        { accountId: acc, clientId: c.client_id, secret: c.secret },
        http(),
      )
      expect(r.ok).toBe(true)
      expect(await account(acc)).toMatchObject({ pause_reason: "manual" })
      expect((await account(acc)).paused_at).not.toBeNull()
    } finally {
      await q(
        URL_A,
        "UPDATE source_account SET paused_at = NULL, paused_by = NULL, pause_reason = NULL WHERE id = $1",
        [acc],
      )
    }
  })

  it("다시 돌리기도 커서를 그대로 두고 멈춘 페이지부터 받음", async () => {
    const id = await jobFor("ad-m")
    await run({ pages: 1 })
    const saved = (await job(id)).cursor
    await q(
      URL_A,
      "UPDATE collect_job SET status = 'failed_final', attempts = 5, last_error_type = 'http_5xx', finished_at = clock_timestamp(), lease_until = NULL WHERE id = $1",
      [id],
    )
    const r = await rerunJob(who, "r104-rerun", { jobId: id })
    expect(r).toEqual({ ok: true, data: { jobId: id } })
    expect((await job(id)).cursor).toEqual(saved)
    await run()
    const evs = await events(id)
    const after = evs.slice(evs.findIndex((e) => e.type === "rerun"))
    expect(after.find((e) => e.type === "page_done")?.detail.before).toEqual(
      saved,
    )
    expect((await job(id)).status).toBe("done")
  })

  it("매체 G: 갱신 토큰이 거절되면(invalid_grant) 재시도 없이 끝내 실패 · auth_invalid", async () => {
    const acc = await accountId(URL_A, "b1", "ad-g")
    const [{ refresh_token: refresh }] = await q(
      URL_A,
      "SELECT refresh_token FROM source_credential WHERE account_id = $1",
      [acc],
    )
    await q(
      URL_A,
      "UPDATE source_credential SET refresh_token = 'revoked-elsewhere', access_token = NULL, access_expires_at = NULL WHERE account_id = $1",
      [acc],
    )
    try {
      const id = await jobFor("ad-g")
      await run()
      expect(await job(id)).toMatchObject({
        status: "failed_final",
        attempts: 1,
        last_error_type: "auth_invalid",
      })
      expect(
        (await events(id)).filter((e) => e.type === "claimed"),
      ).toHaveLength(1)
    } finally {
      await q(
        URL_A,
        "UPDATE source_credential SET refresh_token = $2 WHERE account_id = $1",
        [acc, refresh],
      )
    }
  })
})
