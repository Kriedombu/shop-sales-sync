// 먼저 순서 5 판정 표 C2 · C4 · C16-C24 · C26 · C27(plan a5-plan.md) — 수집기가 빌드한 앱의 모의 서버를 HTTP로 부른다
// 시간 값은 인자로 줄인다(결정 5-1 ①): 기다림은 기록만 하고 바로 넘김 · 예산은 「n쪽 뒤 끝」으로 · 타임아웃은 1초
// 「빠진 것 없음」은 따라잡기로 본다: 같은 기간을 다시 받아(기간 다시 수집) 새로 들어간 건이 0이면 앞 작업이 모두 받았다.
// 모의 데이터는 지금 시각까지만 보이므로 오늘을 뺀 기간(사흘 전-그제)을 쓴다 · 위 끝이 없는 L은 따라잡기로 보지 않는다
import { createHash } from "node:crypto"
import { createServer } from "node:http"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import { JOBS_PER_RUN, RETRY_DELAYS_MIN } from "../../lib/collect/config.mjs"
import { enqueue } from "../../lib/collect/queue.mjs"
import { runContext, runTenant } from "../../lib/collect/run.mjs"
import { ADAPTERS, loadAccount } from "../../lib/collect/sources.mjs"
import {
  accountId,
  newDb,
  q,
  resetQueue,
  SEED_ACCOUNTS,
  windowAgo,
} from "../collect-kit.mjs"
import { startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3932
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
/** @type {Awaited<ReturnType<typeof startServer>>} */
let srv
/** @type {string} */
let base
const db = newDb(URL_A, "sss-e2e-collect")
/** @type {import("@prisma/client").PrismaClient[]} */
const extra = []
const WIN = windowAgo(3, 1)
/** O · M이 두 쪽 넘게 나오는 기간(같은 페이지 다시 사고는 두 번째 쪽부터 걸림) */
const WIDE = windowAgo(10, 1)
/** @type {number[]} 기다린 시간(ms) — 실제로는 기다리지 않음 */
let slept = []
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
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함(파일 순서는 vitest가 정함)
  await db.$disconnect()
  for (const d of extra) await d.$disconnect()
})

beforeEach(async () => {
  await resetQueue(URL_A)
  slept = []
})

/** 사고 손잡이 */
async function fault(
  /** @type {string} */ source,
  /** @type {string} */ name,
  /** @type {string | undefined} */ param = undefined,
) {
  const r = await fetch(`${base}/mock/_admin/faults`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ADMIN_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tenant: "a", source, fault: name, on: true, param }),
  })
  expect(r.status, await r.clone().text()).toBe(200)
}

/**
 * 한 실행(고객사 A). pages를 주면 그 쪽 수만 처리하고 예산이 끝난 것으로 함(pageStartAt을 n+1번째 읽을 때부터 지난 값으로)
 * onSleep: 기다림마다 부름(실행 도중 일을 끼워 넣음 — J-37)
 * @param {{ pages?: number, timeoutMs?: number, baseUrl?: string, dbx?: import("@prisma/client").PrismaClient, onSleep?: (ms: number) => Promise<void> }} [o]
 */
async function run(o = {}) {
  const c = runContext(o.dbx ?? db, "a", `run-${++runNo}`, {
    baseUrl: o.baseUrl ?? base,
    timeoutMs: o.timeoutMs,
    sleep: async (ms) => {
      slept.push(ms)
      await o.onSleep?.(ms)
    },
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

/** 계정 하나의 작업 @param {string} source */
async function jobFor(
  source,
  kind = /** @type {"manual" | "recollect"} */ ("manual"),
  win = WIN,
) {
  const acc = await accountId(URL_A, "b1", source)
  const r = await enqueue(db, {
    kind,
    requestId: `${kind}-${source}-${Math.random()}`,
    accountIds: [acc],
    window: win,
  })
  expect(r.jobIds).toHaveLength(1)
  return r.jobIds[0]
}

const job = async (/** @type {string} */ id) =>
  (await q(URL_A, "SELECT * FROM collect_job WHERE id = $1", [id]))[0]
const events = async (/** @type {string} */ id) =>
  q(
    URL_A,
    "SELECT type::text AS type, error_type, attempts, detail, request_id, occurred_at, recovered_at FROM job_event WHERE job_id = $1 ORDER BY occurred_at, id",
    [id],
  )
const notesOf = async (/** @type {string} */ id) =>
  (await events(id))
    .filter((e) => e.type === "page_done")
    .flatMap((e) => e.detail.notes)
const nowRun = (/** @type {string} */ id) =>
  q(
    URL_A,
    "UPDATE collect_job SET next_run_at = clock_timestamp() WHERE id = $1",
    [id],
  )

/** 따라잡기: 같은 기간을 다시 받아 새로 들어간 건 수(0이어야 앞 작업이 빠짐없이 받음) */
async function catchUp(/** @type {string} */ source, win = WIN) {
  const id = await jobFor(source, "recollect", win)
  const r = await run()
  const j = await job(id)
  expect(j.status, JSON.stringify(r)).toBe("done")
  expect(j.fetched).toBeGreaterThan(0)
  return j.inserted
}

/** 작업 하나를 끝까지 돌리고 끝났는지 */
async function runDone(/** @type {string} */ id, o = {}) {
  await run(o)
  const j = await job(id)
  expect(j.status, JSON.stringify(await events(id))).toBe("done")
  return j
}

describe("C26 곳마다 금액 단위 · 날짜 기준 (T-46)", () => {
  it("모든 계정을 한 실행으로: 모두 끝 · 원 정수 · 한국 날짜(O 정산일 · G UTC 날짜) · 다시 받아도 새로 들어간 건 0", async () => {
    const r = await enqueue(db, {
      kind: "manual",
      requestId: "c26",
      window: WIN,
    })
    expect(r.enqueued).toBe(SEED_ACCOUNTS)
    const out = await run()
    expect(out).toMatchObject({
      done: SEED_ACCOUNTS,
      waiting: 0,
      failed_final: 0,
    })
    const rows = await q(
      URL_A,
      `SELECT a.source_code AS src, r.business_day::text AS day, r.amount_won::text AS won, r.body
       FROM raw_record r JOIN source_account a ON a.id = r.account_id`,
    )
    const kst = (/** @type {number} */ ms) =>
      new Date(ms + 9 * 3600000).toISOString().slice(0, 10)
    /** 소수 문자열 0.5 올림(BigInt로 따로 셈) */
    const dec = (/** @type {string} */ s) => {
      const [w, f] = s.split(".")
      return String(BigInt(w) + (Number(f) >= 50 ? 1n : 0n))
    }
    /** @type {Record<string, (b: any) => [string, string]>} 곳마다 (날짜, 원) */
    const expectOf = {
      "mall-p": (b) => [
        b.ordered_at.slice(0, 10),
        String(b.status === "cancelled" ? 0 : b.amount),
      ],
      "mall-c": (b) => [kst(Date.parse(b.sold_at)), dec(b.amount)],
      "mall-o": (b) => [b.settle_date, String(b.supply + b.vat)],
      "mall-l": (b) => [kst(b.created_ms), String(b.total_price - b.discount)],
      "ad-g": (b) => [
        b.date,
        String((BigInt(b.cost_micros) * 11n + 5_000_000n) / 10_000_000n),
      ],
      "ad-m": (b) => [b.date, String(b.spend)],
      // 뒤 순서 13: 정산서는 지급 예정일 · 지급액 · 은행은 거래 시각의 한국 날짜 · 금액(출금은 음수)
      ...Object.fromEntries(
        ["settle-p", "settle-c", "settle-o", "settle-l"].map((c) => [
          c,
          (/** @type {any} */ b) => [b.pay_date, String(b.payout)],
        ]),
      ),
      "bank-k": (b) => [kst(Date.parse(b.posted_at)), String(b.amount)],
    }
    /** @type {Record<string, number>} */
    const per = {}
    for (const x of rows) {
      per[x.src] = (per[x.src] ?? 0) + 1
      expect([x.day, x.won], `${x.src} ${JSON.stringify(x.body)}`).toEqual(
        expectOf[x.src](x.body),
      )
    }
    // 정산서 C(주 단위) · L(반달)은 사흘 기간에 발행이 없을 수 있어 빼고 견줌
    expect(Object.keys(per).sort()).toEqual(
      Object.keys(expectOf)
        .filter((k) => !["settle-c", "settle-l"].includes(k) || per[k])
        .sort(),
    )
    // 경계가 실제로 시험됨: 한국 날짜가 UTC 날짜와 다른 C 건 · 반올림이 걸린 G · C 건
    const cCross = rows.filter(
      (x) => x.src === "mall-c" && x.body.sold_at.slice(0, 10) !== x.day,
    )
    expect(cCross.length).toBeGreaterThan(0)
    expect(
      rows.some(
        (x) =>
          x.src === "ad-g" &&
          (BigInt(x.body.cost_micros) * 11n) % 10_000_000n !== 0n,
      ),
    ).toBe(true)
    expect(
      rows.some((x) => x.src === "mall-c" && !x.body.amount.endsWith(".00")),
    ).toBe(true)
    // 다시 받기: 결과는 한 번
    for (const s of ["mall-p", "mall-c", "mall-o", "ad-g", "ad-m"])
      expect(await catchUp(s), s).toBe(0)
  })
})

describe("C4 예산이 끝남 (T-04)", () => {
  // 저장 커서는 다음 쪽(3)이고, 다시 가져간 실행은 P의 재개 규칙으로 앞 쪽(2)을 겹쳐 받는다(먼저 순서 6 · T-48 — versions.test.mjs V12)
  it("쥔 작업을 내려놓음(시도 그대로 · yielded) → 다음 실행이 그 자리에서 이어 감 · 빠짐 0", async () => {
    const id = await jobFor("mall-p")
    const out = await run({ pages: 2 })
    expect(out.yielded).toBe(1)
    let j = await job(id)
    expect(j).toMatchObject({ status: "queued", attempts: 0, pages_done: 2 })
    expect(j.cursor.page).toBe(3)
    const ev = await events(id)
    expect(ev.at(-1)).toMatchObject({
      type: "yielded",
      error_type: "budget_exhausted",
    })
    j = await runDone(id)
    const claimed = (await events(id)).filter((e) => e.type === "claimed")
    expect(claimed[1].detail.cursor.page).toBe(3)
    expect(j.attempts).toBe(0)
    expect(await catchUp("mall-p")).toBe(0)
  })

  it("예산이 끝나면 새 작업을 가져가지 않음", async () => {
    await enqueue(db, { kind: "manual", requestId: "c4b", window: WIN })
    // 처음 가져간 작업은 무작위(id 순)라 한 쪽짜리(매체 M)면 그 쪽으로 끝날 수 있다 — 판정은 「한 작업만 가져감」
    const out = await run({ pages: 1 })
    expect(out.yielded + out.done).toBe(1)
    const claimed = await q(
      URL_A,
      "SELECT count(DISTINCT job_id)::int AS n FROM job_event WHERE type = 'claimed'",
    )
    expect(claimed[0].n).toBe(1)
    const st = await q(
      URL_A,
      "SELECT count(*)::int AS n FROM collect_job WHERE status = 'queued' AND started_at IS NULL",
    )
    expect(st[0].n).toBe(SEED_ACCOUNTS - 1)
  })
})

describe("C2 예약이 한 번 빠짐 (T-02)", () => {
  it("못 끝낸 작업(임대 끝) · 재시도 대기 · 넣기만 된 작업을 다음 실행이 찾아 끝냄", async () => {
    const r = await enqueue(db, {
      kind: "cron",
      requestId: "c2",
      now: Date.now() - 86400000,
      window: WIN,
    })
    const [a, b, c] = r.jobIds
    await q(
      URL_A,
      `UPDATE collect_job SET status = 'running', lease_no = 1, leased_by = 'gone',
         lease_until = clock_timestamp() - interval '1 minute' WHERE id = $1;`,
      [a],
    )
    await q(
      URL_A,
      `UPDATE collect_job SET status = 'retry_wait', attempts = 2,
         next_run_at = clock_timestamp() - interval '1 minute' WHERE id = ANY($1)`,
      [[b, c]],
    )
    const out = await run()
    expect(out).toMatchObject({ done: SEED_ACCOUNTS, waiting: 0 })
    expect((await job(a)).attempts).toBe(1)
    expect((await events(a)).map((e) => e.type)).toContain("lease_expired")
  })
})

describe("C16 인증 만료 → 갱신 한 번 · 같은 페이지부터 · 시도 그대로 (T-29)", () => {
  for (const s of ["mall-p", "mall-l", "ad-g", "ad-m"])
    it(s, async () => {
      await fault(s, "expire_token")
      const id = await jobFor(s)
      const j = await runDone(id)
      expect(j.attempts).toBe(0)
      expect(await notesOf(id)).toContain("auth_expired")
      if (s !== "mall-l") expect(await catchUp(s)).toBe(0)
    })
})

describe("C17 호출 제한 (T-30)", () => {
  it("짧음(Retry-After 2초 · 세 번): 기다렸다 같은 페이지 · 시도 그대로", async () => {
    await fault("mall-p", "rate_limit")
    const id = await jobFor("mall-p")
    const j = await runDone(id)
    expect(j.attempts).toBe(0)
    expect(slept).toEqual([2000, 2000, 2000])
    expect(await notesOf(id)).toContain("rate_limited")
    expect(await catchUp("mall-p")).toBe(0)
  })

  it("긺(Retry-After 600초): 다음 재시도 시각으로 미룸 · 시도 그대로 · 커서 그대로", async () => {
    const id = await jobFor("mall-c")
    await run({ pages: 1 })
    const before = (await job(id)).cursor
    await fault("mall-c", "rate_limit", "long")
    await run()
    const j = await job(id)
    expect(j).toMatchObject({
      status: "retry_wait",
      attempts: 0,
      last_error_type: "rate_limited",
    })
    expect(j.cursor).toEqual(before)
    const left = (
      await q(
        URL_A,
        "SELECT extract(epoch FROM next_run_at - clock_timestamp()) AS s FROM collect_job WHERE id = $1",
        [id],
      )
    )[0].s
    expect(Number(left)).toBeGreaterThan(590)
    expect(slept).toEqual([])
  })
})

describe("C18 페이지 중간 5xx (T-31)", () => {
  it("한 번: 요청 안 재시도(1초)로 넘어감 · 시도 그대로", async () => {
    await fault("mall-p", "fail_page")
    const id = await jobFor("mall-p")
    const j = await runDone(id)
    expect(j.attempts).toBe(0)
    expect(slept).toEqual([1000])
    expect(await catchUp("mall-p")).toBe(0)
    // 넘어가도 그 페이지 사건에 오류 유형(REQ-10 — 켠 사고가 로그에 남음)
    expect(
      (await events(id)).filter((e) => e.type === "page_done" && e.error_type),
    ).toMatchObject([
      { error_type: "http_5xx", detail: { notes: ["http_5xx"] } },
    ])
    // 복구 시각은 실패 사건에만 — 오류 유형이 붙은 page_done(넘어간 요청)은 비어 있고 recovered 사건도 없음(SC-4.1 옛 결함 · G-2)
    const evs = await events(id)
    expect(
      evs.filter((e) => e.recovered_at !== null).map((e) => e.type),
    ).toEqual([])
    expect(evs.map((e) => e.type)).not.toContain("recovered")
  })

  it("계속(세 번): 1초 · 3초 뒤 다시 → 재시도 대기 1분 · 커서는 실패한 페이지 · 다음 실행이 이어 감", async () => {
    await fault("mall-p", "fail_page", "sticky")
    const id = await jobFor("mall-p")
    await run()
    let j = await job(id)
    expect(j).toMatchObject({
      status: "retry_wait",
      attempts: 1,
      last_error_type: "http_5xx",
      pages_done: 1,
    })
    expect(j.cursor.page).toBe(2)
    expect(slept).toEqual([1000, 3000])
    const ev = (await events(id)).at(-1)
    expect(ev).toMatchObject({
      type: "retry_scheduled",
      detail: { after_min: RETRY_DELAYS_MIN[0] },
    })
    await nowRun(id)
    j = await runDone(id)
    expect(j.attempts).toBe(1)
    // 재시도 대기였다 끝나면 그 실패 사건에 복구 시각 · 끝내 실패가 아니었으므로 recovered 사건은 없음(명세 data-model · G-2)
    const evs = await events(id)
    const retried = evs.filter((e) => e.type === "retry_scheduled")
    expect(retried).toHaveLength(1)
    const doneAt = evs.find((e) => e.type === "done")?.occurred_at
    expect(retried[0].recovered_at).not.toBeNull()
    expect(+retried[0].recovered_at).toBeGreaterThanOrEqual(
      +retried[0].occurred_at,
    )
    expect(+retried[0].recovered_at).toBeLessThanOrEqual(+doneAt)
    expect(evs.map((e) => e.type)).not.toContain("recovered")
    expect(await catchUp("mall-p")).toBe(0)
  })
})

describe("J-37 한 실행 안에서 재시도 시각이 지남(판정 J-37 ① — 코드 그대로를 시험으로 고정)", () => {
  it("재시도 대기가 된 작업의 시각이 같은 실행 도중 지나면 그 실행이 다시 가져가 끝냄 · 시도 1 · 가져간 수는 한 실행 상한 안", async () => {
    await fault("mall-p", "fail_page", "sticky")
    await fault("mall-c", "rate_limit")
    const x = await jobFor("mall-p") // 먼저 넣음 — 가져가는 차례(next_run_at, id)에서 앞섬
    const y = await jobFor("mall-c")
    let pulled = 0
    const r = await run({
      // y가 호출 제한으로 기다리는 동안 x의 재시도 시각이 지남(1분 기다림을 시계 대신 당김)
      onSleep: async () => {
        const [{ status }] = await q(
          URL_A,
          "SELECT status::text AS status FROM collect_job WHERE id = $1",
          [x],
        )
        if (status !== "retry_wait" || pulled) return
        pulled++
        await nowRun(x)
      },
    })
    expect(pulled).toBe(1)
    expect(r).toMatchObject({ done: 2, retry_wait: 1, failed_final: 0 })
    expect(r.done + r.retry_wait + r.yielded).toBeLessThanOrEqual(JOBS_PER_RUN)
    expect(await job(x)).toMatchObject({ status: "done", attempts: 1 })
    expect(await job(y)).toMatchObject({ status: "done", attempts: 0 })
    // 재시도 예약과 끝이 같은 실행(request_id)
    const evs = await events(x)
    const retried = evs.find((e) => e.type === "retry_scheduled")
    const done = evs.find((e) => e.type === "done")
    expect(retried?.request_id).toBeTruthy()
    expect(done?.request_id).toBe(retried?.request_id)
    expect(slept).toEqual([1000, 3000, 2000, 2000, 2000])
  })
})

describe("C19 일부 구간만 응답 (T-32)", () => {
  for (const s of ["mall-p", "mall-c", "mall-o", "ad-m"])
    it(`${s}: 받은 것 반영 · 남은 구간만 다시 · 실패로 안 침`, async () => {
      await fault(s, "partial_range")
      const id = await jobFor(s)
      const j = await runDone(id)
      expect(j.attempts).toBe(0)
      expect(await notesOf(id)).toContain("partial_range")
      expect(await catchUp(s)).toBe(0)
    })
})

describe("C20 타임아웃 (T-33)", () => {
  it("한 번: 그 요청만 다시", async () => {
    await fault("mall-o", "slow")
    const id = await jobFor("mall-o")
    const j = await runDone(id, { timeoutMs: 1000 })
    expect(j.attempts).toBe(0)
    expect(slept).toEqual([1000])
    expect(await catchUp("mall-o")).toBe(0)
    expect(
      (await events(id)).filter((e) => e.type === "page_done" && e.error_type),
    ).toMatchObject([{ error_type: "timeout", detail: { notes: ["timeout"] } }])
  })

  it("계속(세 번): 재시도 대기 · timeout", async () => {
    await fault("mall-o", "slow", "sticky")
    const id = await jobFor("mall-o")
    await run({ timeoutMs: 1000 })
    expect(await job(id)).toMatchObject({
      status: "retry_wait",
      attempts: 1,
      last_error_type: "timeout",
    })
  })
})

describe("C21 같은 페이지가 두 번 옴 (T-34)", () => {
  for (const s of ["mall-p", "mall-c", "mall-o", "ad-m"])
    it(`${s}: 넣지 않고 다시 요청 · 커서를 넘기지 않음 · 빠짐 0`, async () => {
      await fault(s, "repeat_page")
      const id = await jobFor(s, "manual", WIDE)
      const j = await runDone(id)
      expect(j.attempts).toBe(0)
      expect(j.pages_done).toBeGreaterThan(1)
      const f = await q(
        URL_A,
        "SELECT fired FROM mock.fault WHERE source_code = $1 AND fault = 'repeat_page'",
        [s],
      )
      expect(f[0].fired).toBe(1)
      expect(await catchUp(s, WIDE)).toBe(0)
    })

  it("mall-l: 넣지 않고 다시 요청 · 끝", async () => {
    await fault("mall-l", "repeat_page")
    const id = await jobFor("mall-l")
    const j = await runDone(id)
    expect(j.attempts).toBe(0)
    expect(j.deduped).toBe(0)
  })
})

describe("C22 모의몰 C 커서 만료 (T-36)", () => {
  const expireCursors = () =>
    q(
      URL_A,
      "UPDATE mock.cursor SET issued_at = issued_at - interval '2 hours'",
    )

  it("그 기간을 처음부터 · 중복 0건 · 빠짐 0", async () => {
    const id = await jobFor("mall-c")
    await run({ pages: 1 })
    expect((await job(id)).cursor.cur).toBeTruthy()
    await expireCursors()
    const j = await runDone(id)
    expect(j.attempts).toBe(0)
    expect(await notesOf(id)).toContain("cursor_expired")
    expect(j.inserted + j.deduped).toBe(j.fetched)
    expect(j.deduped).toBeGreaterThan(0)
    expect(await catchUp("mall-c")).toBe(0)
  })

  it("처음부터 다시 받은 뒤 또 만료면 작업 실패 한 번", async () => {
    const id = await jobFor("mall-c")
    await run({ pages: 1 })
    await expireCursors()
    await run({ pages: 2 }) // 만료 알아챔(빈 페이지) + 처음부터 한 쪽
    expect((await job(id)).cursor).toMatchObject({ restarts: 1 })
    await expireCursors()
    await run()
    expect(await job(id)).toMatchObject({
      status: "retry_wait",
      attempts: 1,
      last_error_type: "cursor_expired",
    })
  })
})

describe("C23 두 실행이 같은 갱신 토큰으로 동시에 갱신(매체 G) (T-37)", () => {
  it("갱신은 한 번 · 둘 다 같은 접근 토큰으로 이어 감", async () => {
    const acc = await accountId(URL_A, "b1", "ad-g")
    const issued = async () =>
      Number(
        (
          await q(
            URL_A,
            `SELECT count(*) AS n FROM mock.token t JOIN mock.account a ON a.client_id = t.client_id
             WHERE a.brand_id = 'b1' AND a.source_code = 'ad-g' AND t.kind = 'refresh'`,
          )
        )[0].n,
      )
    const before = await issued()
    const d1 = newDb(URL_A, "sss-e2e-g1")
    const d2 = newDb(URL_A, "sss-e2e-g2")
    extra.push(d1, d2)
    const http = {
      baseUrl: base,
      timeoutMs: 10000,
      remainingMs: () => 60000,
      sleep: async () => {},
    }
    const [a1, a2] = await Promise.all([
      loadAccount(d1, acc),
      loadAccount(d2, acc),
    ])
    const g = ADAPTERS["ad-g"]
    const [t1, t2] = await Promise.all([
      /** @type {any} */ (g.auth(d1, http, a1)).token(),
      /** @type {any} */ (g.auth(d2, http, a2)).token(),
    ])
    expect(t1).toBeTruthy()
    expect(t1).toBe(t2)
    expect(await issued()).toBe(before + 1)
    // 둘 다 이어 감: 그 토큰으로 데이터 요청
    for (const t of [t1, t2]) {
      const r = await fetch(
        `${base}/mock/ad-g/reports/daily?date=${new Date(WIN.from).toISOString().slice(0, 10)}`,
        { headers: { Authorization: `Bearer ${t}` } },
      )
      expect(r.status).toBe(200)
    }
  })
})

describe("C24 연결 정보가 틀림 (T-38)", () => {
  for (const s of ["mall-p", "mall-c", "mall-l", "ad-m"])
    it(`${s}: 재시도 없이 끝내 실패 · auth_invalid`, async () => {
      const acc = await accountId(URL_A, "b1", s)
      const [{ secret }] = await q(
        URL_A,
        "SELECT secret FROM source_credential WHERE account_id = $1",
        [acc],
      )
      await q(
        URL_A,
        "UPDATE source_credential SET secret = 'wrong-secret' WHERE account_id = $1",
        [acc],
      )
      try {
        const id = await jobFor(s)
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
          "UPDATE source_credential SET secret = $2 WHERE account_id = $1",
          [acc, secret],
        )
      }
    })
})

describe("C27 응답 꼴이 계약과 다름 (T-47)", () => {
  /**
   * 모의 서버 앞에 끼운 프록시: 모의몰 P 주문 목록 응답을 바꿔치기
   * @param {(body: any) => any} change
   */
  async function proxy(change) {
    const s = createServer(async (req, res) => {
      const chunks = []
      for await (const c of req) chunks.push(c)
      const r = await fetch(`${base}${req.url}`, {
        method: req.method,
        headers: /** @type {any} */ ({ ...req.headers, host: undefined }),
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      })
      let text = await r.text()
      if (req.url?.startsWith("/mock/mall-p/v1/orders") && r.status === 200)
        text = JSON.stringify(change(JSON.parse(text)))
      res.writeHead(r.status, { "content-type": "application/json" })
      res.end(text)
    })
    await new Promise((ok) => s.listen(0, "127.0.0.1", () => ok(null)))
    const addr = /** @type {import("node:net").AddressInfo} */ (s.address())
    return { url: `http://127.0.0.1:${addr.port}`, close: () => s.close() }
  }

  const cases = {
    "수정 정보 칸(rev) 빠짐": (/** @type {any} */ b) => ({
      ...b,
      items: b.items.map((/** @type {any} */ x) => {
        const y = { ...x }
        delete y.rev
        return y
      }),
    }),
    "size가 문자열": (/** @type {any} */ b) => ({ ...b, size: String(b.size) }),
  }
  for (const [name, change] of Object.entries(cases))
    it(`${name}: 그 페이지 넣지 않음 · 재시도 대기 · 다섯 번째면 끝내 실패`, async () => {
      const p = await proxy(change)
      try {
        const id = await jobFor("mall-p")
        await run({ baseUrl: p.url })
        expect(await job(id)).toMatchObject({
          status: "retry_wait",
          attempts: 1,
          last_error_type: "invalid_response",
          pages_done: 0,
          fetched: 0,
        })
        const raw = await q(
          URL_A,
          "SELECT count(*)::int AS n FROM raw_record WHERE job_id = $1",
          [id],
        )
        expect(raw[0].n).toBe(0)
        await q(
          URL_A,
          "UPDATE collect_job SET attempts = 4, next_run_at = clock_timestamp() WHERE id = $1",
          [id],
        )
        await run({ baseUrl: p.url })
        expect(await job(id)).toMatchObject({
          status: "failed_final",
          attempts: 5,
        })
      } finally {
        p.close()
      }
    })
})
