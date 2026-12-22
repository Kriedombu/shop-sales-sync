// 먼저 순서 5 판정 표 C3 · C5 · C6 · C7(plan a5-plan.md · 결정 5-2 ①) — 실행을 자식 프로세스(scripts/collect-once.mjs)로 띄우고
// 바깥에서 진짜 사고를 일으킨다: 죽음(SIGKILL) · DB 연결 끊김(pg_terminate_backend) · 잠금 쥔 채 멈춤(SIGSTOP).
// 시점은 DB 관찰로 맞춘다: page_done 사건(commit 뒤) · 계정 행을 잡아 자식을 페이지 트랜잭션 안에 세움(commit 전)
import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { join } from "node:path"
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import { enqueue } from "../../lib/collect/queue.mjs"
import { runContext, runTenant } from "../../lib/collect/run.mjs"
import {
  accountId,
  newDb,
  pgConnect,
  q,
  resetQueue,
  until,
  windowAgo,
  withApp,
} from "../collect-kit.mjs"
import { startServer } from "./server.mjs"

const ROOT = join(import.meta.dirname, "../..")
/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3936
const WIN = windowAgo(6, 1)
/** @type {Awaited<ReturnType<typeof startServer>>} */
let srv
/** @type {string} */
let base
const db = newDb(URL_A, "sss-e2e-crash")
/** @type {import("node:child_process").ChildProcess[]} */
const children = []
let runNo = 0

beforeAll(async () => {
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: {
      MOCK_ADMIN_KEY: createHash("sha256")
        .update(`${Math.random()}`)
        .digest("hex"),
    },
  })
  base = srv.base
})

afterAll(async () => {
  await srv?.stop()
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함(파일 순서는 vitest가 정함)
  await db.$disconnect()
})

afterEach(() => {
  for (const c of children.splice(0)) if (c.exitCode === null) c.kill("SIGKILL")
})

/** @type {string} */
let acc
/** @type {string} */
let jobId
beforeEach(async () => {
  await resetQueue(URL_A)
  acc = await accountId(URL_A, "b1", "mall-p")
  const r = await enqueue(db, {
    kind: "manual",
    requestId: `crash-${Math.random()}`,
    accountIds: [acc],
    window: WIN,
  })
  jobId = r.jobIds[0]
})

/** 운영과 같은 연결 설정 · 연결 이름 sss-child */
function childUrl() {
  const u = new URL(withApp(URL_A, "sss-child"))
  u.searchParams.set("pgbouncer", "true")
  u.searchParams.set("connection_limit", "1")
  return u.toString()
}

/** 자식 실행 */
function spawnChild() {
  const p = spawn(
    process.execPath,
    ["scripts/collect-once.mjs", "a", "child"],
    {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        TENANTS: "a",
        DATABASE_URL_A: childUrl(),
        DIRECT_URL_A: URL_A,
        MOCK_BASE_URL: base,
      },
    },
  )
  let out = ""
  p.stdout?.on("data", (d) => (out += String(d)))
  p.stderr?.on("data", (d) => (out += String(d)))
  children.push(p)
  const exited = new Promise((ok) =>
    p.on("exit", (code, signal) => ok({ code, signal })),
  )
  return {
    p,
    out: () => out,
    exited:
      /** @type {Promise<{ code: number | null, signal: string | null }>} */ (
        exited
      ),
  }
}

const job = async () =>
  (await q(URL_A, "SELECT * FROM collect_job WHERE id = $1", [jobId]))[0]
const rawOf = async (/** @type {number | null} */ lease = null) =>
  (
    await q(
      URL_A,
      "SELECT count(*)::int AS n FROM raw_record WHERE job_id = $1 AND ($2::int IS NULL OR lease_no = $2)",
      [jobId, lease],
    )
  )[0].n
const childSessions = async () =>
  q(
    URL_A,
    "SELECT pid, state, pg_blocking_pids(pid) AS by FROM pg_stat_activity WHERE application_name = 'sss-child'",
  )
const expireLease = () =>
  q(
    URL_A,
    "UPDATE collect_job SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1",
    [jobId],
  )

/** 다른 작업자(시험 프로세스 안)가 한 실행 */
async function runHere() {
  return runTenant(
    runContext(db, "a", `here-${++runNo}`, {
      baseUrl: base,
      sleep: async () => {},
    }),
  )
}

/** 끝까지 돌리고 · 같은 기간을 다시 받아 새로 들어간 건 0인지(빠짐 · 두 번 들어감 없음) */
async function finishAndCatchUp() {
  const out = await runHere()
  expect(out.done, JSON.stringify(out)).toBe(1)
  const j = await job()
  expect(j.status).toBe("done")
  const r = await enqueue(db, {
    kind: "recollect",
    requestId: `catch-${Math.random()}`,
    accountIds: [acc],
    window: WIN,
  })
  await runHere()
  const c = (
    await q(
      URL_A,
      "SELECT status::text, fetched, inserted FROM collect_job WHERE id = $1",
      [r.jobIds[0]],
    )
  )[0]
  expect(c.status).toBe("done")
  expect(c.fetched).toBeGreaterThan(0)
  expect(c.inserted).toBe(0)
  return j
}

/**
 * 계정 행을 잡아 자식을 페이지 트랜잭션 안(작업 행은 잡고 계정 행을 기다림)에 세운다
 * @returns {Promise<{ holder: import("pg").Client, childPid: number }>}
 */
async function holdChildInPage() {
  const holder = await pgConnect(URL_A, "sss-holder")
  await holder.query("BEGIN")
  await holder.query("SELECT id FROM source_account WHERE id = $1 FOR UPDATE", [
    acc,
  ])
  const hp = (await holder.query("SELECT pg_backend_pid() AS p")).rows[0].p
  const s = /** @type {any} */ (
    await until(
      async () => (await childSessions()).find((x) => x.by.includes(hp)),
      { what: "자식이 페이지 트랜잭션 안에서 계정 행을 기다림" },
    )
  )
  return { holder, childPid: s.pid }
}

describe("C3 첫 예약이 도중 실패 · C7 commit 직후 죽음 (T-03 · T-07)", () => {
  it("페이지를 commit한 직후 SIGKILL → 커서와 원본이 맞음 · 임대가 끝나기 전엔 아무도 안 가져감 · 끝난 뒤 이어 감 · 두 번 0건", async () => {
    const c = spawnChild()
    await until(
      async () =>
        (
          await q(
            URL_A,
            "SELECT 1 FROM job_event WHERE job_id = $1 AND type = 'page_done'",
            [jobId],
          )
        ).length > 0,
      { what: "첫 페이지 commit" },
    )
    c.p.kill("SIGKILL")
    expect((await c.exited).signal).toBe("SIGKILL")
    await until(async () => (await childSessions()).length === 0, {
      what: "자식 연결이 닫힘",
    })
    const j = await job()
    expect(j.status).toBe("running")
    expect(j.pages_done).toBeGreaterThan(0)
    // 커서와 원본이 맞음: 넣은 건 = 받은 건(첫 실행은 중복 없음) · 다음 쪽 = 끝낸 쪽 + 1
    expect(await rawOf()).toBe(j.fetched)
    expect(j.inserted).toBe(j.fetched)
    expect(j.cursor.page).toBe(j.pages_done + 1)
    // 임대가 끝나기 전에는 아무도 안 가져감
    expect((await runHere()).done).toBe(0)
    expect((await job()).lease_no).toBe(j.lease_no)
    await expireLease()
    const done = await finishAndCatchUp()
    expect(done.attempts).toBe(1)
    const claimed = await q(
      URL_A,
      "SELECT detail FROM job_event WHERE job_id = $1 AND type = 'claimed' ORDER BY occurred_at",
      [jobId],
    )
    expect(claimed[1].detail.cursor.page).toBe(j.cursor.page)
  })

  it("commit 전(페이지 트랜잭션 안)에서 SIGKILL → 그 페이지 변경 0건 · 다음 실행이 같은 페이지부터", async () => {
    const c = spawnChild()
    const { holder } = await holdChildInPage()
    c.p.kill("SIGKILL")
    await c.exited
    await holder.query("COMMIT")
    await holder.end()
    await until(async () => (await childSessions()).length === 0, {
      what: "자식 연결이 닫히고 트랜잭션이 되돌려짐",
    })
    const j = await job()
    expect(j).toMatchObject({ status: "running", pages_done: 0, fetched: 0 })
    expect(await rawOf()).toBe(0)
    await expireLease()
    await finishAndCatchUp()
  })
})

describe("C5 페이지 도중 DB 연결 끊김 (T-05)", () => {
  it("pg_terminate_backend → 그 페이지 변경 0건 · 자식은 실패로 끝남 · 다음 실행이 같은 페이지부터", async () => {
    const c = spawnChild()
    const { holder, childPid } = await holdChildInPage()
    const t = await q(URL_A, "SELECT pg_terminate_backend($1) AS ok", [
      childPid,
    ])
    expect(t[0].ok).toBe(true)
    await holder.query("COMMIT")
    await holder.end()
    const ex = await c.exited
    expect(ex.code, c.out()).toBe(1)
    expect(c.out()).toContain("collect-once 실패")
    expect(c.out()).not.toMatch(/postgresql:\/\//)
    const j = await job()
    expect(j).toMatchObject({ status: "running", pages_done: 0, fetched: 0 })
    expect(await rawOf()).toBe(0)
    await expireLease()
    await finishAndCatchUp()
    const claimed = await q(
      URL_A,
      "SELECT detail FROM job_event WHERE job_id = $1 AND type = 'claimed' ORDER BY occurred_at",
      [jobId],
    )
    expect(claimed[1].detail.cursor).toEqual({})
  })
})

describe("C6 작업자가 행 잠금을 쥔 채 멈춤 (T-06)", () => {
  it("SIGSTOP → DB 쪽 한도가 세션을 끊어 잠금을 풂 → 임대가 끝난 뒤 다른 작업자가 가져감 · 시도 +1 · lease_expired", async () => {
    const c = spawnChild()
    const { holder, childPid } = await holdChildInPage()
    c.p.kill("SIGSTOP")
    await holder.query("COMMIT")
    await holder.end()
    // 자식 세션은 잠금을 쥔 채 트랜잭션 안에서 놂
    await until(
      async () =>
        (await childSessions()).some(
          (s) => s.pid === childPid && s.state === "idle in transaction",
        ),
      { what: "멈춘 자식이 트랜잭션 안에서 놂" },
    )
    const locks = await q(
      URL_A,
      "SELECT count(*)::int AS n FROM pg_locks WHERE pid = $1 AND relation = 'collect_job'::regclass AND granted",
      [childPid],
    )
    expect(locks[0].n).toBeGreaterThan(0)
    // 쥔 동안 다른 작업자는 그 작업을 못 가져감(잠긴 행은 건너뜀)
    expect((await runHere()).done).toBe(0)
    const t0 = Date.now()
    await until(
      async () => !(await childSessions()).some((s) => s.pid === childPid),
      { timeoutMs: 30000, everyMs: 200, what: "DB 쪽 한도가 멈춘 세션을 끊음" },
    )
    const freedMs = Date.now() - t0
    console.log(
      `C6 멈춘 세션이 끊기기까지 ${freedMs}ms(idle 15초 · 트랜잭션 20초 한도)`,
    )
    expect(freedMs).toBeLessThan(25000)
    c.p.kill("SIGKILL")
    await c.exited
    expect(await rawOf()).toBe(0)
    await expireLease()
    const j = await finishAndCatchUp()
    expect(j.attempts).toBe(1)
    const ev = await q(
      URL_A,
      "SELECT type::text FROM job_event WHERE job_id = $1 ORDER BY occurred_at, id",
      [jobId],
    )
    expect(ev.map((e) => e.type)).toContain("lease_expired")
  }, 90000)
})
