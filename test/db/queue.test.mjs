// 먼저 순서 5 판정 표 C1 · C8 · C9 · C11 · C14 · C15(plan a5-plan.md) — 큐만(HTTP 없음) · 실제 PostgreSQL
// 동시성은 연결을 따로 열고 BEGIN으로 잠금을 쥔 채 다른 연결의 움직임을 pg_blocking_pids로 확인한다(고정 시간 기다림 없음)
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest"
import { RETRY_DELAYS_MIN } from "../../lib/collect/config.mjs"
import { LeaseLost } from "../../lib/collect/errors.mjs"
import {
  CLAIM_SQL,
  claim,
  enqueue,
  fail,
  finish,
  writePage,
  yieldJob,
} from "../../lib/collect/queue.mjs"
import {
  accountId,
  fakeRow,
  newDb,
  pgConnect,
  q,
  resetQueue,
  SEED_ACCOUNTS,
  until,
  windowAgo,
} from "../collect-kit.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const db = newDb(URL_A, "sss-q-main")
/** @type {import("@prisma/client").PrismaClient[]} */
const extra = []
const ctx = (/** @type {string} */ w) => ({
  tenant: "a",
  requestId: `q-${w}`,
  workerId: w,
})

afterAll(async () => {
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함(파일 순서는 vitest가 정함)
  await db.$disconnect()
  for (const d of extra) await d.$disconnect()
})

beforeEach(async () => {
  await resetQueue(URL_A)
})

/** 계정 하나에 지금 수집 작업 하나 */
async function oneJob(source = "mall-p") {
  const acc = await accountId(URL_A, "b1", source)
  const r = await enqueue(db, {
    kind: "manual",
    requestId: `one-${Math.random()}`,
    accountIds: [acc],
    window: windowAgo(3, 1),
  })
  return r.jobIds[0]
}

const jobRow = async (/** @type {string} */ id) =>
  (await q(URL_A, "SELECT * FROM collect_job WHERE id = $1", [id]))[0]
const events = async (/** @type {string} */ id) =>
  q(
    URL_A,
    "SELECT type::text, error_type, lease_no, attempts, request_id FROM job_event WHERE job_id = $1 ORDER BY occurred_at, id",
    [id],
  )
const expireLease = (/** @type {string} */ id) =>
  q(
    URL_A,
    "UPDATE collect_job SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1",
    [id],
  )
const rawCount = async (
  /** @type {string} */ id,
  lease = /** @type {number | null} */ (null),
) =>
  Number(
    (
      await q(
        URL_A,
        "SELECT count(*) AS n FROM raw_record WHERE job_id = $1 AND ($2::int IS NULL OR lease_no = $2)",
        [id, lease],
      )
    )[0].n,
  )
const page = (/** @type {string[]} */ ids, /** @type {string} */ by) => ({
  rows: ids.map((x) => fakeRow(x)),
  cursorBefore: {},
  cursorAfter: { by },
  notes: [],
})

describe("C1 예약이 겹쳐 두 번 불림 (T-01)", () => {
  it("같은 칸의 예약 두 번: 작업 한 벌 · 「깨웠다」 두 줄", async () => {
    const now = Date.now()
    const r1 = await enqueue(db, { kind: "cron", requestId: "c1-1", now })
    const r2 = await enqueue(db, { kind: "cron", requestId: "c1-2", now })
    expect(r1.enqueued).toBe(SEED_ACCOUNTS)
    expect(r2.enqueued).toBe(0)
    const jobs = await q(URL_A, "SELECT count(*)::int AS n FROM collect_job")
    expect(jobs[0].n).toBe(SEED_ACCOUNTS)
    const trig = await q(
      URL_A,
      "SELECT request_id, enqueued FROM trigger_log ORDER BY request_id",
    )
    expect(trig).toEqual([
      { request_id: "c1-1", enqueued: SEED_ACCOUNTS },
      { request_id: "c1-2", enqueued: 0 },
    ])
  })

  it("두 예약이 동시에(연결 둘): 작업 한 벌(시드 계정 수) · 같은 요청 ID를 다시 보내도 「깨웠다」는 한 줄", async () => {
    const other = newDb(URL_A, "sss-q-other")
    extra.push(other)
    const now = Date.now()
    const [a, b] = await Promise.all([
      enqueue(db, { kind: "cron", requestId: "c1-x", now }),
      enqueue(other, { kind: "cron", requestId: "c1-y", now }),
    ])
    expect(a.enqueued + b.enqueued).toBe(SEED_ACCOUNTS)
    await enqueue(db, { kind: "cron", requestId: "c1-x", now })
    const n = await q(
      URL_A,
      "SELECT (SELECT count(*)::int FROM collect_job) AS jobs, (SELECT count(*)::int FROM trigger_log) AS trig",
    )
    expect(n[0]).toEqual({ jobs: SEED_ACCOUNTS, trig: 2 })
  })

  it("다른 칸(06시 · 18시)은 다른 벌", async () => {
    const morning = Date.parse("2026-12-17T21:30:00Z") // 12/18 06:30 KST
    const evening = Date.parse("2026-12-18T09:30:00Z") // 12/18 18:30 KST
    await enqueue(db, { kind: "cron", requestId: "c1-m", now: morning })
    const r = await enqueue(db, {
      kind: "cron",
      requestId: "c1-e",
      now: evening,
    })
    expect(r.enqueued).toBe(SEED_ACCOUNTS)
  })
})

describe("C15 겹친 두 실행은 서로 다른 작업 (T-15)", () => {
  it("한 연결이 작업을 쥔 동안 다른 연결의 가져가기는 그 작업을 건너뜀(SKIP LOCKED)", async () => {
    await enqueue(db, { kind: "cron", requestId: "c15", now: Date.now() })
    const c1 = await pgConnect(URL_A, "sss-q-c15-1")
    const c2 = await pgConnect(URL_A, "sss-q-c15-2")
    try {
      await c1.query("BEGIN")
      await c2.query("BEGIN")
      // 위반 주입(SKIP LOCKED 뺌)에서 끝없이 기다리지 않게
      await c2.query("SET LOCAL lock_timeout = '2s'")
      const a = (await c1.query(CLAIM_SQL, ["w1", 360, 5])).rows[0]
      const b = (await c2.query(CLAIM_SQL, ["w2", 360, 5])).rows[0]
      expect(a.id).toBeTruthy()
      expect(b.id).toBeTruthy()
      expect(a.id).not.toBe(b.id)
      await c1.query("COMMIT")
      await c2.query("COMMIT")
    } finally {
      await c1.end()
      await c2.end()
    }
  })
})

describe("C11 최대 횟수 · 재시도 시각 (T-11)", () => {
  it("실패마다 1분 · 5분 · 30분 · 2시간 뒤 · 다섯 번째 실패는 끝내 실패", async () => {
    const id = await oneJob()
    for (let i = 0; i < 5; i++) {
      const job = await claim(db, ctx("w"))
      expect(job?.id).toBe(id)
      const out = await fail(db, ctx("w"), /** @type {any} */ (job), {
        type: "http_5xx",
      })
      const row = await jobRow(id)
      expect(row.attempts).toBe(i + 1)
      if (i < 4) {
        expect(out).toBe("retry_wait")
        const mins = (
          await q(
            URL_A,
            "SELECT extract(epoch FROM next_run_at - clock_timestamp()) / 60 AS m FROM collect_job WHERE id = $1",
            [id],
          )
        )[0].m
        expect(Number(mins)).toBeGreaterThan(RETRY_DELAYS_MIN[i] - 0.1)
        expect(Number(mins)).toBeLessThanOrEqual(RETRY_DELAYS_MIN[i])
        // 재시도 시각 전에는 안 돎
        expect(await claim(db, ctx("w"))).toBeNull()
        await q(
          URL_A,
          "UPDATE collect_job SET next_run_at = clock_timestamp() WHERE id = $1",
          [id],
        )
      } else {
        expect(out).toBe("failed_final")
        expect(row.status).toBe("failed_final")
      }
    }
    expect(await claim(db, ctx("w"))).toBeNull()
    const ev = await events(id)
    expect(ev.filter((e) => e.type === "retry_scheduled")).toHaveLength(4)
    expect(ev.at(-1)).toMatchObject({
      type: "failed_final",
      error_type: "http_5xx",
      attempts: 5,
    })
  })

  it("다시 해도 같은 실패(연결 정보 틀림)는 첫 번에 끝내 실패", async () => {
    const id = await oneJob()
    const job = await claim(db, ctx("w"))
    expect(
      await fail(db, ctx("w"), /** @type {any} */ (job), {
        type: "auth_invalid",
        final: true,
      }),
    ).toBe("failed_final")
    expect((await jobRow(id)).attempts).toBe(1)
  })

  it("호출 제한을 길게 미룸: 시도 횟수 그대로 · Retry-After(최소 60초) 뒤", async () => {
    const id = await oneJob()
    let job = await claim(db, ctx("w"))
    await fail(db, ctx("w"), /** @type {any} */ (job), {
      type: "rate_limited",
      retryAfterSec: 600,
    })
    let row = await jobRow(id)
    expect(row).toMatchObject({ attempts: 0, status: "retry_wait" })
    const sec = async () =>
      Number(
        (
          await q(
            URL_A,
            "SELECT extract(epoch FROM next_run_at - clock_timestamp()) AS s FROM collect_job WHERE id = $1",
            [id],
          )
        )[0].s,
      )
    expect(await sec()).toBeGreaterThan(590)
    await q(
      URL_A,
      "UPDATE collect_job SET next_run_at = clock_timestamp() WHERE id = $1",
      [id],
    )
    job = await claim(db, ctx("w"))
    await fail(db, ctx("w"), /** @type {any} */ (job), {
      type: "rate_limited",
      retryAfterSec: 5,
    })
    row = await jobRow(id)
    expect(row.attempts).toBe(0)
    expect(await sec()).toBeGreaterThan(55)
  })

  it("임대가 끝난 running을 가져가면 시도 +1 · 그 값이 최대면 가져가지 않고 끝내 실패", async () => {
    const id = await oneJob()
    await claim(db, ctx("w1"))
    await q(
      URL_A,
      "UPDATE collect_job SET attempts = 4, lease_until = clock_timestamp() - interval '1 second' WHERE id = $1",
      [id],
    )
    expect(await claim(db, ctx("w2"))).toBeNull()
    const row = await jobRow(id)
    expect(row).toMatchObject({ status: "failed_final", attempts: 5 })
    const ev = await events(id)
    expect(ev.map((e) => e.type)).toEqual([
      "claimed",
      "lease_expired",
      "failed_final",
    ])
  })
})

describe("C8 옛 작업자의 늦은 쓰기 (T-08)", () => {
  it("멈췄다 돌아온 옛 작업자의 페이지 · 다시 처리 · 끝 · 실패 · 내려놓기는 모두 거절 · 변경 0건 · 거절 사건", async () => {
    const id = await oneJob()
    const old = /** @type {any} */ (await claim(db, ctx("old")))
    await expireLease(id)
    const cur = /** @type {any} */ (await claim(db, ctx("new")))
    expect(cur.lease_no).toBe(old.lease_no + 1)
    expect(cur.attempts).toBe(1)

    // 옛 작업자의 늦은 페이지
    await expect(
      writePage(db, ctx("old"), old, page(["x1", "x2"], "old")),
    ).rejects.toMatchObject({ reason: "stale_lease" })
    expect(await rawCount(id)).toBe(0)

    // 새 작업자가 처리한 페이지를 옛 작업자가 다시 처리
    await writePage(db, ctx("new"), cur, page(["y1", "y2"], "new"))
    await expect(
      writePage(db, ctx("old"), old, page(["y1", "y2", "y3"], "old")),
    ).rejects.toBeInstanceOf(LeaseLost)
    expect(await rawCount(id)).toBe(2)

    // 번호가 다른 진행 갱신(끝 · 실패 · 내려놓기)
    await expect(finish(db, ctx("old"), old, {})).rejects.toBeInstanceOf(
      LeaseLost,
    )
    await expect(
      fail(db, ctx("old"), old, { type: "http_5xx" }),
    ).rejects.toBeInstanceOf(LeaseLost)
    await expect(yieldJob(db, ctx("old"), old)).rejects.toBeInstanceOf(
      LeaseLost,
    )

    const row = await jobRow(id)
    expect(row).toMatchObject({
      status: "running",
      lease_no: cur.lease_no,
      attempts: 1,
      pages_done: 1,
      cursor: { by: "new" },
    })
    const rej = (await events(id)).filter(
      (e) => e.type === "stale_write_rejected",
    )
    expect(rej).toHaveLength(5)
    for (const e of rej)
      expect(e).toMatchObject({
        error_type: "stale_lease",
        lease_no: old.lease_no,
        request_id: "q-old",
      })
  })
})

describe("C9 아무도 안 가져간 만료 임대의 늦은 쓰기 (T-09)", () => {
  it("번호가 같아도 만료면 거절", async () => {
    const id = await oneJob()
    const job = /** @type {any} */ (await claim(db, ctx("w")))
    await expireLease(id)
    await expect(
      writePage(db, ctx("w"), job, page(["z1"], "w")),
    ).rejects.toMatchObject({ reason: "lease_expired" })
    expect(await rawCount(id)).toBe(0)
    expect((await jobRow(id)).pages_done).toBe(0)
  })

  it("잠금을 기다리는 동안 임대가 끝나면 거절(만료는 트랜잭션 시작 시각이 아니라 잠금을 얻은 뒤의 시각으로)", async () => {
    const id = await oneJob()
    const job = /** @type {any} */ (await claim(db, ctx("w")))
    const holder = await pgConnect(URL_A, "sss-q-c9-hold")
    const w = newDb(URL_A, "sss-q-c9-w")
    extra.push(w)
    try {
      await holder.query("BEGIN")
      await holder.query(
        "UPDATE collect_job SET lease_until = clock_timestamp() + interval '1500 milliseconds' WHERE id = $1",
        [id],
      )
      const writing = writePage(w, ctx("w"), job, page(["z9"], "w")).then(
        () => "ok",
        (e) => e,
      )
      await until(
        async () =>
          (
            await q(
              URL_A,
              `SELECT 1 FROM pg_stat_activity
               WHERE application_name = 'sss-q-c9-w' AND cardinality(pg_blocking_pids(pid)) > 0`,
            )
          ).length > 0,
        { what: "작업자가 잠금을 기다림" },
      )
      await until(
        async () =>
          (
            await holder.query(
              "SELECT clock_timestamp() > lease_until AS over FROM collect_job WHERE id = $1",
              [id],
            )
          ).rows[0].over,
        { what: "임대가 끝남" },
      )
      await holder.query("COMMIT")
      const r = await writing
      expect(r).toBeInstanceOf(LeaseLost)
      expect(r.reason).toBe("lease_expired")
      expect(await rawCount(id)).toBe(0)
    } finally {
      await holder.end()
    }
  })
})

describe("C14 잠금 경쟁 — 연결 셋 · READ COMMITTED (T-14)", () => {
  /**
   * 옛 작업자(Prisma · sss-w1)가 페이지를 쓰려 할 때 새 작업자(pg · sss-w2)가 작업 행을 쥐고 페이지를 넣는 중.
   * 지켜보는 연결(sss-obs)이 옛 작업자가 새 작업자에게 막힌 것을 pg_blocking_pids로 확인한 뒤 새 작업자를 commit
   * @param {(w1: import("@prisma/client").PrismaClient, job: any) => Promise<unknown>} oldWrite 옛 작업자의 쓰기
   */
  async function race(oldWrite) {
    const id = await oneJob()
    const old = /** @type {any} */ (await claim(db, ctx("w1")))
    await expireLease(id)
    const w2 = await pgConnect(URL_A, "sss-w2")
    const obs = await pgConnect(URL_A, "sss-obs")
    const w1 = newDb(URL_A, "sss-w1")
    extra.push(w1)
    try {
      const got = (await w2.query(CLAIM_SQL, ["w2", 360, 5])).rows[0]
      expect(got.id).toBe(id)
      await w2.query("BEGIN")
      const locked = await w2.query(
        "SELECT lease_no FROM collect_job WHERE id = $1 FOR UPDATE",
        [id],
      )
      expect(locked.rows[0].lease_no).toBe(got.lease_no)
      await w2.query(
        `INSERT INTO raw_record (account_id, external_id, revision, business_day, amount_won, metrics,
           content_hash, body, job_id, lease_no)
         SELECT account_id, 'n1', 1, '2026-12-01', 500, '{}', '\\x01', '{}', id, $2 FROM collect_job WHERE id = $1`,
        [id, got.lease_no],
      )
      await w2.query(
        `UPDATE collect_job SET cursor = '{"by":"w2"}', pages_done = pages_done + 1 WHERE id = $1`,
        [id],
      )
      const writing = oldWrite(w1, old).then(
        () => "ok",
        (e) => e,
      )
      const w2pid = (await w2.query("SELECT pg_backend_pid() AS p")).rows[0].p
      const obsPid = (await obs.query("SELECT pg_backend_pid() AS p")).rows[0].p
      const blocked = /** @type {any} */ (
        await until(
          async () =>
            (
              await obs.query(
                `SELECT pid, pg_blocking_pids(pid) AS by FROM pg_stat_activity
                 WHERE application_name = 'sss-w1' AND $1 = ANY(pg_blocking_pids(pid))`,
                [w2pid],
              )
            ).rows[0],
          { what: "옛 작업자가 새 작업자에게 막힘" },
        )
      )
      expect(new Set([blocked.pid, w2pid, obsPid]).size).toBe(3)
      await w2.query("COMMIT")
      const r = await writing
      const row = await jobRow(id)
      return {
        r,
        row,
        oldRows: await rawCount(id, old.lease_no),
        isolation: (await obs.query("SHOW transaction_isolation")).rows[0]
          .transaction_isolation,
      }
    } finally {
      await w2.end()
      await obs.end()
    }
  }

  it("옛 꼴(번호 확인 없음): 옛 작업자의 쓰기가 들어가 커서를 덮음 — 막아야 할 일을 보임", async () => {
    const out = await race((w1, old) =>
      w1.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM collect_job WHERE id = ${old.id}::uuid FOR UPDATE`
        await tx.$executeRaw`
          INSERT INTO raw_record (account_id, external_id, revision, business_day, amount_won, metrics,
            content_hash, body, job_id, lease_no)
          SELECT account_id, 'o1', 1, '2026-12-01', 900, '{}', '\\x02', '{}', id, ${old.lease_no}
          FROM collect_job WHERE id = ${old.id}::uuid`
        await tx.$executeRaw`UPDATE collect_job SET cursor = '{"by":"w1"}' WHERE id = ${old.id}::uuid`
      }),
    )
    expect(out.isolation).toBe("read committed")
    expect(out.r).toBe("ok")
    expect(out.oldRows).toBe(1)
    expect(out.row.cursor).toEqual({ by: "w1" })
  })

  it("새 꼴(writePage): 옛 작업자 거절 · 옛 번호로 넣은 줄 0 · 커서는 새 작업자의 것", async () => {
    const out = await race((w1, old) =>
      writePage(w1, ctx("w1"), old, page(["o1", "o2"], "w1")),
    )
    expect(out.isolation).toBe("read committed")
    expect(out.r).toBeInstanceOf(LeaseLost)
    expect(out.r.reason).toBe("stale_lease")
    expect(out.oldRows).toBe(0)
    expect(out.row.cursor).toEqual({ by: "w2" })
    expect(out.row.pages_done).toBe(1)
  })
})
