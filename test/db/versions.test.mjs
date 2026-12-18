// 먼저 순서 6 판정 표 V3 · V4 · V5(DB 몫) · V7 · V8 · V14 · V15 · V17 · V18(plan a6-plan.md) — 큐만(HTTP 없음) · 실제 PostgreSQL
// 페이지 트랜잭션(writePage)이 원본 → 판 규칙(6단계) → 집계(7단계)를 한 번에 하는지 본다. 시험마다 끝에 집계 견줌 SQL이 0줄
// 동시성은 연결을 따로 열고 BEGIN으로 계정 행을 쥔 채 다른 연결이 막힌 것을 pg_blocking_pids로 확인한다(고정 시간 기다림 없음)
import { orderGroups } from "../../lib/collect/sources.mjs"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import { claim, enqueue, writePage } from "../../lib/collect/queue.mjs"
import { totalsDiff } from "../../lib/collect/totals.mjs"
import {
  accountId,
  newDb,
  pgConnect,
  q,
  resetQueue,
  until,
  windowAgo,
} from "../collect-kit.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const db = newDb(URL_A, "sss-v-main")
/** @type {import("@prisma/client").PrismaClient[]} */
const extra = []
const ctx = (/** @type {string} */ w) => ({
  tenant: "a",
  requestId: `v-${w}`,
  workerId: w,
})

afterAll(async () => {
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함
  await db.$disconnect()
  for (const d of extra) await d.$disconnect()
})

beforeEach(async () => {
  await resetQueue(URL_A)
})

// 시험마다 끝에 집계가 지금 판과 맞음(V14 · T-44)
afterEach(async () => {
  expect(await totalsDiff(db)).toEqual([])
})

/**
 * 원본 한 줄
 * @param {string} id
 * @param {{ rev?: number | null, at?: string | null, amount?: number, day?: string, metrics?: Record<string, unknown> }} [o]
 */
const row = (id, o = {}) => {
  const amount = o.amount ?? 1000
  const day = o.day ?? "2026-12-01"
  return {
    external_id: id,
    revision: o.rev === undefined ? 1 : o.rev,
    revised_at: o.at ?? null,
    settled_on: null,
    occurred_at: `${day}T01:00:00.000Z`,
    business_day: day,
    amount_won: amount,
    metrics: o.metrics ?? {},
    groups: orderGroups(amount, false, []),
    body: { id, rev: o.rev, at: o.at, amount, day, metrics: o.metrics },
  }
}

/** 계정 하나에 작업 하나를 넣고 가져감 @param {string} source */
async function claimed(source, w = "w1", kind = "manual", dbx = db) {
  const acc = await accountId(URL_A, "b1", source)
  await enqueue(db, {
    kind: /** @type {"manual" | "recollect"} */ (kind),
    requestId: `${kind}-${source}-${Math.random()}`,
    accountIds: [acc],
    window: windowAgo(3, 1),
  })
  const j = await claim(dbx, ctx(w))
  if (!j) throw new Error("가져갈 작업 없음")
  return j
}

let pageNo = 0
/** 한 페이지 쓰기 */
const put = (
  /** @type {any} */ job,
  /** @type {ReturnType<typeof row>[]} */ rows,
  w = "w1",
  dbx = db,
) =>
  writePage(dbx, ctx(w), job, {
    rows,
    cursorBefore: { n: pageNo },
    cursorAfter: { n: ++pageNo },
    notes: [],
  })

/** 지금 판(외부 ID → 금액 · 날) */
async function current(/** @type {string} */ source) {
  const acc = await accountId(URL_A, "b1", source)
  const rows = await q(
    URL_A,
    `SELECT cv.external_id, cv.amount_won::text AS won, cv.business_day::text AS day, r.revision, cv.decided_by
     FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id WHERE cv.account_id = $1 ORDER BY 1`,
    [acc],
  )
  return Object.fromEntries(rows.map((r) => [r.external_id, r]))
}

/** 집계(날 → 금액 · 건수 · 잠정) */
async function totals(/** @type {string} */ source) {
  const acc = await accountId(URL_A, "b1", source)
  const rows = await q(
    URL_A,
    "SELECT business_day::text AS day, amount_won::text AS won, item_count, provisional FROM daily_total WHERE account_id = $1 ORDER BY 1",
    [acc],
  )
  return Object.fromEntries(
    rows.map((r) => [
      r.day,
      { won: r.won, items: r.item_count, provisional: r.provisional },
    ]),
  )
}

const conflicts = () =>
  q(
    URL_A,
    "SELECT external_id, rule::text AS rule, current_raw_id::text AS cur, incoming_raw_id::text AS inc FROM version_conflict ORDER BY detected_at",
  )

describe("V3 같은 원본을 다시 받음 (T-18)", () => {
  it("넣지 않음(deduped) · 지금 판 · 집계 그대로", async () => {
    const j = await claimed("mall-p")
    const a = await put(j, [
      row("A", { amount: 1000 }),
      row("B", { amount: 2000 }),
    ])
    expect(a).toMatchObject({ inserted: 2, deduped: 0, changed: 2 })
    const b = await put(j, [
      row("A", { amount: 1000 }),
      row("B", { amount: 2000 }),
    ])
    expect(b).toMatchObject({ inserted: 0, deduped: 2, changed: 0, stale: 0 })
    expect(await totals("mall-p")).toEqual({
      "2026-12-01": { won: "3000", items: 2, provisional: false },
    })
  })
})

describe("V4 판이 거꾸로 옴 (T-19)", () => {
  it("다른 페이지로: 큰 판 뒤 작은 판은 원본에만 · stale 1 · 집계는 큰 판", async () => {
    const j = await claimed("mall-p")
    await put(j, [row("A", { rev: 3, amount: 3000 })])
    const r = await put(j, [row("A", { rev: 1, amount: 1000 })])
    expect(r).toMatchObject({ inserted: 1, changed: 0, stale: 1 })
    expect((await current("mall-p")).A).toMatchObject({
      won: "3000",
      revision: 3,
    })
    const job = (
      await q(URL_A, "SELECT stale FROM collect_job WHERE id = $1", [j.id])
    )[0]
    expect(job.stale).toBe(1)
  })
  it("한 페이지 안에 같은 외부 ID 세 판(역순): 지금 판은 가장 큰 판 · 줄 하나", async () => {
    const j = await claimed("mall-p")
    const r = await put(j, [
      row("A", { rev: 3, amount: 3000 }),
      row("A", { rev: 1, amount: 1000 }),
      row("A", { rev: 2, amount: 2000 }),
    ])
    expect(r).toMatchObject({ inserted: 3, changed: 1, stale: 0 })
    expect((await current("mall-p")).A).toMatchObject({
      won: "3000",
      revision: 3,
    })
    expect(await totals("mall-p")).toEqual({
      "2026-12-01": { won: "3000", items: 1, provisional: false },
    })
  })
  it("time 곳(모의몰 C): 늦은 수정 시각이 이김", async () => {
    const j = await claimed("mall-c")
    await put(j, [
      row("A", { rev: null, at: "2026-12-01T03:00:00.000Z", amount: 3000 }),
    ])
    const r = await put(j, [
      row("A", { rev: null, at: "2026-12-01T02:00:00.000Z", amount: 2000 }),
    ])
    expect(r).toMatchObject({ changed: 0, stale: 1 })
    expect((await current("mall-c")).A).toMatchObject({
      won: "3000",
      decided_by: 2,
    })
  })
  it("none 곳(모의몰 O): 늦게 받은 원본이 이김", async () => {
    const j = await claimed("mall-o")
    await put(j, [row("A", { rev: null, amount: 3000 })])
    await put(j, [row("A", { rev: null, amount: 2000 })])
    expect((await current("mall-o")).A).toMatchObject({
      won: "2000",
      decided_by: 3,
    })
  })
})

describe("V5 · V7 · V8 같은 판 다른 내용 → 충돌 (T-20)", () => {
  it("충돌 한 줄 · 사건 conflict · 지금 판 · 집계 그대로 → 다시 받아도 충돌 그대로 한 줄 → 더 큰 판은 이김", async () => {
    const j = await claimed("mall-p")
    await put(j, [row("A", { rev: 2, amount: 1000 })])
    const r = await put(j, [row("A", { rev: 2, amount: 1200 })])
    expect(r).toMatchObject({ inserted: 1, changed: 0, conflicts: 1 })
    const c = await conflicts()
    expect(c).toHaveLength(1)
    expect(c[0]).toMatchObject({ external_id: "A", rule: "same_revision" })
    const ev = await q(
      URL_A,
      "SELECT error_type, detail FROM job_event WHERE job_id = $1 AND type = 'conflict'",
      [j.id],
    )
    expect(ev).toHaveLength(1)
    expect(ev[0].error_type).toBe("version_conflict")
    expect(ev[0].detail).toMatchObject({
      external_id: "A",
      rule: "same_revision",
      current: { amount_won: "1000", revision: 2 },
      incoming: { amount_won: "1200", revision: 2 },
    })
    expect(await totals("mall-p")).toEqual({
      "2026-12-01": { won: "1000", items: 1, provisional: false },
    })
    // V8: 같은 충돌 판을 다시 받음 → 원본 고유 제약이 걸러 충돌은 그대로 한 줄
    const again = await put(j, [row("A", { rev: 2, amount: 1200 })])
    expect(again).toMatchObject({ inserted: 0, deduped: 1, conflicts: 0 })
    expect(await conflicts()).toHaveLength(1)
    // V7: 충돌 뒤 더 큰 판
    const up = await put(j, [row("A", { rev: 3, amount: 1500 })])
    expect(up).toMatchObject({ changed: 1, conflicts: 0 })
    expect(await totals("mall-p")).toEqual({
      "2026-12-01": { won: "1500", items: 1, provisional: false },
    })
    // V8: 밀려난 옛 판(rev 2 · 1000)을 다시 받음 → 넣지 않음 · 지금 판 그대로
    const old = await put(j, [row("A", { rev: 2, amount: 1000 })])
    expect(old).toMatchObject({ inserted: 0, deduped: 1, changed: 0 })
    expect((await current("mall-p")).A).toMatchObject({ won: "1500" })
    const job = (
      await q(URL_A, "SELECT conflicts FROM collect_job WHERE id = $1", [j.id])
    )[0]
    expect(job.conflicts).toBe(1)
  })
  it("time 곳: same_revised_at", async () => {
    const at = "2026-12-01T02:00:00.000Z"
    const j = await claimed("mall-l")
    await put(j, [row("A", { rev: null, at, amount: 1000 })])
    await put(j, [row("A", { rev: null, at, amount: 900 })])
    expect((await conflicts()).map((c) => c.rule)).toEqual(["same_revised_at"])
    expect((await current("mall-l")).A).toMatchObject({ won: "1000" })
  })
})

describe("V15 매체 G 잠정(partial) → 확정(final) (E25 · T-45 데이터 몫)", () => {
  it("partial 줄이 있는 날은 잠정 · 확정 줄이 오면 풀림", async () => {
    const j = await claimed("ad-g")
    const m = (/** @type {string} */ status, n = 10) => ({
      impressions: n * 100,
      clicks: n,
      status,
    })
    await put(j, [
      row("C1", { rev: null, amount: 500, metrics: m("partial") }),
      row("C2", { rev: null, amount: 700, metrics: m("final", 20) }),
    ])
    const t1 = await q(
      URL_A,
      "SELECT provisional, impressions::int, clicks::int FROM daily_total",
    )
    expect(t1).toEqual([{ provisional: true, impressions: 3000, clicks: 30 }])
    await put(j, [
      row("C1", { rev: null, amount: 800, metrics: m("final", 12) }),
    ])
    const t2 = await q(
      URL_A,
      "SELECT provisional, amount_won::text AS won, impressions::int, clicks::int FROM daily_total",
    )
    expect(t2).toEqual([
      { provisional: false, won: "1500", impressions: 3200, clicks: 32 },
    ])
  })
})

describe("V17 새 판이 날을 옮김", () => {
  it("옛 날 집계에서 빠지고(줄이 없으면 지움) 새 날에 들어감", async () => {
    const j = await claimed("mall-p")
    await put(j, [
      row("A", { rev: 1, amount: 1000, day: "2026-12-01" }),
      row("B", { rev: 1, amount: 2000, day: "2026-12-01" }),
      row("C", { rev: 1, amount: 4000, day: "2026-12-03" }),
    ])
    await put(j, [row("A", { rev: 2, amount: 1100, day: "2026-12-02" })])
    expect(await totals("mall-p")).toEqual({
      "2026-12-01": { won: "2000", items: 1, provisional: false },
      "2026-12-02": { won: "1100", items: 1, provisional: false },
      "2026-12-03": { won: "4000", items: 1, provisional: false },
    })
    await put(j, [row("C", { rev: 2, amount: 4000, day: "2026-12-02" })])
    expect(await totals("mall-p")).toEqual({
      "2026-12-01": { won: "2000", items: 1, provisional: false },
      "2026-12-02": { won: "5100", items: 2, provisional: false },
    })
  })
})

describe("V18 같은 계정을 두 작업이 동시에 씀", () => {
  /**
   * 순서를 정한 경쟁: 붙든 연결이 지금 판 줄(A)을 쥠 → 큰 판(w1 · 3)이 그 줄에서 막힘 → 작은 판(w2 · 2)이 들어와 막힘 → 풂.
   * 계정 행 잠금이 있으면 w2는 w1이 끝날 때까지 계정에서 기다렸다가 지금 판 3을 보고 stale로 둔다.
   * 잠금이 없으면 w2도 지금 판 1을 보고 「받음」으로 정해 w1 뒤에 덮어쓴다(잃어버린 갱신 — 위반 주입 10이 빨강)
   */
  it("계정 행 잠금으로 차례로 · 작은 판이 큰 판을 덮지 않음 · 집계 맞음", async () => {
    const w1 = newDb(URL_A, "sss-v-w1")
    const w2 = newDb(URL_A, "sss-v-w2")
    extra.push(w1, w2)
    const j1 = await claimed("mall-p", "w1", "manual", w1)
    const j2 = await claimed("mall-p", "w2", "recollect", w2)
    expect(j1.account_id).toBe(j2.account_id)
    await put(j1, [row("A", { rev: 1, amount: 1000 })], "w1", w1)
    const blocked = async (/** @type {string} */ app) =>
      (
        await q(
          URL_A,
          `SELECT 1 FROM pg_stat_activity
           WHERE application_name = $1 AND cardinality(pg_blocking_pids(pid)) > 0`,
          [app],
        )
      ).length > 0
    const holder = await pgConnect(URL_A, "sss-v-holder")
    /** @type {Promise<any>[]} */
    const writes = []
    try {
      await holder.query("BEGIN")
      await holder.query(
        "SELECT 1 FROM current_version WHERE account_id = $1 AND external_id = 'A' FOR UPDATE",
        [j1.account_id],
      )
      writes.push(put(j1, [row("A", { rev: 3, amount: 3000 })], "w1", w1))
      await until(() => blocked("sss-v-w1"), { what: "w1이 막힘" })
      writes.push(put(j2, [row("A", { rev: 2, amount: 2000 })], "w2", w2))
      await until(() => blocked("sss-v-w2"), { what: "w2가 막힘" })
      await holder.query("COMMIT")
    } finally {
      await holder.end()
    }
    const [r1, r2] = await Promise.all(writes)
    expect(r1).toMatchObject({ changed: 1, stale: 0 })
    expect(r2).toMatchObject({ changed: 0, stale: 1 })
    expect((await current("mall-p")).A).toMatchObject({
      won: "3000",
      revision: 3,
    })
    expect(await totals("mall-p")).toEqual({
      "2026-12-01": { won: "3000", items: 1, provisional: false },
    })
  })
})
