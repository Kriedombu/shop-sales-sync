// 먼저 순서 6 판정 표 V1 · V2 · V5 · V6 · V9-V13 · V16(plan a6-plan.md) — 수집기가 빌드한 앱의 모의 서버를 HTTP로 부른다
// 판 규칙 · 집계는 test/db/versions.test.mjs가 페이지 트랜잭션 단위로 보고, 여기서는 모의 사고(F07-F12)가 실제 수집에서
// 원본 · 지금 판 · 집계 · 사건으로 어떻게 남는지 본다. 시험마다 끝에 집계 견줌 SQL이 0줄(V14 · T-44)
// 「빠진 것 없음」은 따라잡기(같은 기간 다시 수집에서 새로 들어간 건 0)로 본다 — collect.test.mjs와 같음
import { createHash } from "node:crypto"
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
import { totalsDiff } from "../../lib/collect/totals.mjs"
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
const PORT = 3937
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
/** @type {Awaited<ReturnType<typeof startServer>>} */
let srv
/** @type {string} */
let base
const db = newDb(URL_A, "sss-e2e-versions")
const WIN = windowAgo(3, 1)
/** O · P가 여러 쪽 나오는 기간 */
const WIDE = windowAgo(10, 1)
/** 며칠 뒤 바뀌는 정산(F07)이 고르는 날(2-5일 전)을 덮는 기간 */
const REVISE = windowAgo(6, 1)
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
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함
  await db.$disconnect()
})

beforeEach(async () => {
  await resetQueue(URL_A)
})

afterEach(async () => {
  expect(await totalsDiff(db)).toEqual([])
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

/** 한 실행(고객사 A) · pages를 주면 그 쪽 수만 처리하고 예산이 끝난 것으로 함 */
async function run(/** @type {{ pages?: number }} */ o = {}) {
  const c = runContext(db, "a", `vrun-${++runNo}`, {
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

/** 계정 하나(b1)의 작업 */
async function jobFor(
  /** @type {string} */ source,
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
    "SELECT type::text AS type, error_type, detail FROM job_event WHERE job_id = $1 ORDER BY occurred_at, id",
    [id],
  )

/** 작업 하나를 끝까지 돌림 */
async function collect(
  /** @type {string} */ source,
  kind = /** @type {"manual" | "recollect"} */ ("manual"),
  win = WIN,
) {
  const id = await jobFor(source, kind, win)
  await run()
  const j = await job(id)
  expect(j.status, JSON.stringify(await events(id))).toBe("done")
  return j
}

/** 따라잡기: 같은 기간을 다시 받아 새로 들어간 건 수 */
const catchUp = async (/** @type {string} */ source, win = WIN) =>
  (await collect(source, "recollect", win)).inserted

/** b1 계정의 집계(날 → 금액 · 건수) */
async function totals(/** @type {string} */ source) {
  const acc = await accountId(URL_A, "b1", source)
  return q(
    URL_A,
    "SELECT business_day::text AS day, amount_won::text AS won, item_count FROM daily_total WHERE account_id = $1 ORDER BY 1",
    [acc],
  )
}

/**
 * 모의 서버가 고친 건(F07) — b1 계정 · 건마다 마지막 바뀜(모의 서버가 바뀜을 id 순으로 얹음 · 앞 시험의 바뀜도 남아 있음).
 * after를 주면 그 뒤에 생긴 바뀜만. 광고(G · M)는 수집기의 외부 ID가 「날|캠페인 · 광고 ID」라 날을 붙임
 */
async function revised(/** @type {string} */ source, after = 0) {
  const rows = await q(
    URL_A,
    `SELECT * FROM (
       SELECT DISTINCT ON (day, external_id) id, external_id, day::text AS day, kind::text AS kind, item
       FROM mock.change
       WHERE client_id = (SELECT c.client_id FROM source_credential c WHERE c.account_id = $1)
       ORDER BY day, external_id, id DESC) x
     WHERE kind = 'revise' AND id > $2`,
    [await accountId(URL_A, "b1", source), after],
  )
  return rows.map((r) => ({
    external_id: source.startsWith("ad-")
      ? `${r.day}|${r.external_id}`
      : r.external_id,
    item: r.item,
  }))
}

/** 지금까지 생긴 바뀜의 마지막 id */
const changeMark = async () =>
  Number(
    (await q(URL_A, "SELECT coalesce(max(id), 0) AS n FROM mock.change"))[0].n,
  )

/** 지금 판의 원본 본문(외부 ID → body) */
async function currentBodies(/** @type {string} */ source) {
  const rows = await q(
    URL_A,
    `SELECT cv.external_id, r.body FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
     WHERE cv.account_id = $1`,
    [await accountId(URL_A, "b1", source)],
  )
  return new Map(rows.map((r) => [r.external_id, r.body]))
}

const ALL = ["mall-p", "mall-c", "mall-o", "mall-l", "ad-g", "ad-m"]

describe("V2 며칠 뒤 바뀌는 정산 (F07 · T-17)", () => {
  for (const s of ALL)
    it(`${s}: 다시 받으면 고친 건이 지금 판 · 집계가 따라 바뀜`, async () => {
      await collect(s, "manual", REVISE)
      const before = await totals(s)
      const mark = await changeMark()
      await fault(s, "revise_amounts")
      const j = await collect(s, "recollect", REVISE)
      const ch = await revised(s, mark)
      expect(ch.length).toBeGreaterThan(0)
      const cur = await currentBodies(s)
      for (const c of ch)
        expect(cur.get(c.external_id), c.external_id).toMatchObject(c.item)
      const changed = (await events(j.id))
        .filter((e) => e.type === "page_done")
        .reduce((n, e) => n + e.detail.changed, 0)
      expect(changed).toBe(ch.length)
      expect(await totals(s)).not.toEqual(before)
    })
})

describe("V1 늦게 온 옛 판 (F08 · T-16)", () => {
  for (const s of ["mall-p", "mall-c", "mall-l", "ad-m"])
    it(`${s}: 옛 판은 원본에만 · stale로 셈 · 지금 판 · 집계 그대로`, async () => {
      // 고친 판을 먼저 받음(옛 판을 본 적 없음) → 옛 판 사고를 켜고 다시 받음
      const mark = await changeMark()
      await fault(s, "revise_amounts")
      await collect(s, "manual", REVISE)
      expect((await revised(s, mark)).length).toBeGreaterThan(0)
      const ch = await revised(s)
      expect(ch.length).toBeGreaterThan(0)
      const before = await totals(s)
      await fault(s, "stale_read")
      const j = await collect(s, "recollect", REVISE)
      expect(j.stale).toBeGreaterThan(0)
      expect(j.inserted).toBe(j.stale)
      const cur = await currentBodies(s)
      for (const c of ch)
        expect(cur.get(c.external_id), c.external_id).toMatchObject(c.item)
      expect(await totals(s)).toEqual(before)
    })
})

describe("V5 · V6 판 정보는 같은데 내용이 다름 (F11 · F12 · T-20 · T-35)", () => {
  for (const [s, f, rule] of [
    ["mall-p", "same_rev_diff", "same_revision"],
    ["ad-m", "same_rev_diff", "same_revision"],
    ["mall-c", "same_time_diff", "same_revised_at"],
    ["mall-l", "same_time_diff", "same_revised_at"],
  ])
    it(`${s}: 충돌 한 줄 · 사건 conflict · 지금 판 · 집계 그대로`, async () => {
      await collect(s)
      const before = await totals(s)
      await fault(s, f)
      const j = await collect(s, "recollect")
      expect(j.conflicts).toBe(1)
      const c = await q(
        URL_A,
        "SELECT rule::text AS rule, job_id::text AS job_id FROM version_conflict",
      )
      expect(c).toEqual([{ rule, job_id: j.id }])
      const ev = (await events(j.id)).filter((e) => e.type === "conflict")
      expect(ev).toHaveLength(1)
      expect(ev[0].error_type).toBe("version_conflict")
      expect(ev[0].detail.rule).toBe(rule)
      expect(ev[0].detail.current.amount_won).not.toBe(
        ev[0].detail.incoming.amount_won,
      )
      expect(await totals(s)).toEqual(before)
    })
})

describe("V9 · V10 모의몰 O 경계 밀림 — 빠짐 (F10 · T-21)", () => {
  it("5건: 20건 겹쳐 받아 빠짐 0(따라잡기 0) · 「빠졌을 수 있음」 없음", async () => {
    await fault("mall-o", "shift_remove")
    const j = await collect("mall-o", "manual", WIDE)
    expect(j.pages_done).toBeGreaterThan(1)
    expect(j.deduped).toBeGreaterThan(0)
    expect((await events(j.id)).some((e) => e.type === "possible_gap")).toBe(
      false,
    )
    expect(await catchUp("mall-o", WIDE)).toBe(0)
  })
  it("30건(many): 겹침으로 못 막음 → 「빠졌을 수 있음」 사건(기간 · 첫/끝 total)", async () => {
    await fault("mall-o", "shift_remove", "many")
    const j = await collect("mall-o", "manual", WIDE)
    const gap = (await events(j.id)).filter((e) => e.type === "possible_gap")
    expect(gap).toHaveLength(1)
    expect(gap[0].error_type).toBe("possible_gap")
    expect(gap[0].detail.first_total - gap[0].detail.last_total).toBe(30)
    expect(gap[0].detail).toHaveProperty("from")
    expect(gap[0].detail).toHaveProperty("to")
  })
  // 경계(README 「겹쳐 받는 범위 밖」 — 시험한 범위만 「누락 0」이라 씀): 겹침과 같은 20건은 막고 21건은 1건이 빠짐.
  // 앞 시험들이 받은 날과 겹치지 않는 기간을 써서 따라잡기가 이번에 빠진 건만 센다
  it("20건(edge · 겹침과 같은 수): 빠짐 0 · 「빠졌을 수 있음」 없음", async () => {
    const win = windowAgo(24, 15)
    await fault("mall-o", "shift_remove", "edge")
    const j = await collect("mall-o", "manual", win)
    expect(j.pages_done).toBeGreaterThan(1)
    expect((await events(j.id)).some((e) => e.type === "possible_gap")).toBe(
      false,
    )
    expect(await catchUp("mall-o", win)).toBe(0)
  })
  it("21건(over · 겹침보다 1건 많음): 1건이 빠짐 · 「빠졌을 수 있음」(total 21 줆) · 따라잡기가 1건을 받음", async () => {
    const win = windowAgo(34, 25)
    await fault("mall-o", "shift_remove", "over")
    const j = await collect("mall-o", "manual", win)
    const gap = (await events(j.id)).filter((e) => e.type === "possible_gap")
    expect(gap).toHaveLength(1)
    expect(gap[0].detail.first_total - gap[0].detail.last_total).toBe(21)
    expect(await catchUp("mall-o", win)).toBe(1)
  })
})

describe("V11 모의몰 P 경계 밀림 — 끼어듦 (F09)", () => {
  it("밀려 다시 온 5건은 넣지 않음(deduped 5) · 끼어든 새 주문 5건은 따라잡기가 받음", async () => {
    await fault("mall-p", "shift_insert")
    const j = await collect("mall-p", "manual", WIDE)
    expect(j.deduped).toBe(5)
    const id = await jobFor("mall-p", "recollect", WIDE)
    await run()
    const r = await job(id)
    expect(r.inserted).toBe(5)
    const fresh = await q(
      URL_A,
      "SELECT external_id FROM raw_record WHERE id IN (SELECT raw_id FROM current_version) AND external_id ~ '-9[0-9]{3}$'",
    )
    expect(fresh).toHaveLength(5)
  })
})

describe("V12 모의몰 P 끊긴 뒤 이어 받기 (T-48 · 결정 6-1 ①)", () => {
  it("k쪽에서 끊기고 그 사이 새 주문이 앞에 끼어듦 → 다시 가져간 첫 요청은 k−1쪽 · 겹친 쪽은 넣지 않음 · 옛 건 빠짐 0 · 중복 반영 0", async () => {
    const id = await jobFor("mall-p", "manual", WIDE)
    await run({ pages: 2 })
    const cur = (await job(id)).cursor
    expect(cur.page).toBe(3)
    // 끊긴 사이: 같은 계정 · 같은 기간의 첫 쪽을 누가 읽고(끼어듦 사고) 새 주문 5건이 맨 앞에 들어감
    const c = (
      await q(
        URL_A,
        "SELECT client_id, secret FROM source_credential WHERE account_id = $1",
        [await accountId(URL_A, "b1", "mall-p")],
      )
    )[0]
    const t = await fetch(`${base}/mock/mall-p/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: c.client_id,
        client_secret: c.secret,
      }),
    })
    const tok = /** @type {any} */ (await t.json()).access_token
    const mark = await changeMark() // 앞 시험(V11)의 끼어듦도 장부에 남아 있음
    await fault("mall-p", "shift_insert")
    const p1 = await fetch(
      `${base}/mock/mall-p/v1/orders?from=${cur.from}&to=${cur.to}&page=1&size=50`,
      { headers: { Authorization: `Bearer ${tok}` } },
    )
    expect(p1.status).toBe(200)
    const added = await q(
      URL_A,
      "SELECT external_id FROM mock.change WHERE kind = 'insert' AND client_id = $1 AND id > $2",
      [c.client_id, mark],
    )
    expect(added).toHaveLength(5)
    await run()
    const j = await job(id)
    expect(j.status).toBe("done")
    const ev = await events(id)
    const y = ev.findIndex((e) => e.type === "yielded")
    const after = ev.slice(y)
    const first = after.find((e) => e.type === "page_done")
    expect(first?.detail.before.page).toBe(2)
    // 끼어듦으로 2쪽은 옛 45-94번째 건 — 모두 받은 것
    expect(first?.detail.inserted).toBe(0)
    expect(first?.detail.deduped).toBe(50)
    // 옛 건 빠짐 0: 따라잡기가 새로 넣는 것은 끼어든 새 주문 5건뿐
    const before = new Set(
      (await q(URL_A, "SELECT external_id FROM raw_record")).map(
        (r) => r.external_id,
      ),
    )
    expect(await catchUp("mall-p", WIDE)).toBe(5)
    const now = (await q(URL_A, "SELECT external_id FROM raw_record")).map(
      (r) => r.external_id,
    )
    expect(now.filter((x) => !before.has(x)).sort()).toEqual(
      added.map((r) => r.external_id).sort(),
    )
    // 중복 반영 0: 외부 ID마다 원본 한 줄(같은 내용은 한 번만)
    expect(
      await q(
        URL_A,
        "SELECT external_id FROM raw_record GROUP BY account_id, external_id HAVING count(*) > 1",
      ),
    ).toEqual([])
  })
})

describe("V13 · V16 기간 다시 수집 (T-22) · 원본 칸", () => {
  it("모든 계정을 두 번: 두 번째는 새로 들어간 건 0 · 바뀐 판 0 · 집계 그대로 · 원본 칸은 판 방식대로", async () => {
    // 위 끝이 없는 L(판매 · 정산서)은 두 실행이 새 줄이 생기는 때(정산서는 1일 · 16일 09:00 발행)를 걸치면 둘째에 새 줄이 있을 수 있음
    await enqueue(db, { kind: "manual", requestId: "v13-1", window: WIN })
    expect(await run()).toMatchObject({ done: SEED_ACCOUNTS })
    const snap = () =>
      q(
        URL_A,
        "SELECT account_id::text, business_day::text, amount_won::text, item_count FROM daily_total ORDER BY 1, 2",
      )
    const before = await snap()
    expect(before.length).toBeGreaterThan(0)
    await enqueue(db, { kind: "recollect", requestId: "v13-2", window: WIN })
    expect(await run()).toMatchObject({ done: SEED_ACCOUNTS })
    const jobs = await q(
      URL_A,
      "SELECT inserted, stale, conflicts FROM collect_job WHERE kind = 'recollect'",
    )
    expect(jobs).toHaveLength(SEED_ACCOUNTS)
    for (const x of jobs)
      expect(x).toEqual({ inserted: 0, stale: 0, conflicts: 0 })
    expect(await snap()).toEqual(before)
    // V16: version 곳은 수정 버전 · time 곳은 수정 시각이 있음 · none 곳은 둘 다 없음 · O만 정산일 · 일 단위 곳(O · G · M)은 발생 시각 없음
    const cols = await q(
      URL_A,
      `SELECT a.source_code AS src, s.revision_mode::text AS mode,
         bool_and(r.revision IS NOT NULL) AS rev_all, bool_or(r.revision IS NOT NULL) AS rev_any,
         bool_and(r.revised_at IS NOT NULL) AS at_all, bool_or(r.revised_at IS NOT NULL) AS at_any,
         bool_and(r.settled_on IS NOT NULL) AS settled_all, bool_or(r.settled_on IS NOT NULL) AS settled_any,
         bool_and(r.occurred_at IS NOT NULL) AS occurred_all, bool_or(r.occurred_at IS NOT NULL) AS occurred_any
       FROM raw_record r JOIN source_account a ON a.id = r.account_id JOIN source s ON s.code = a.source_code
       GROUP BY 1, 2 ORDER BY 1`,
    )
    // 정산서 C(주 단위) · L(반달)은 사흘 기간에 발행이 없을 수 있음
    expect(cols.map((c) => c.src)).toEqual(
      expect.arrayContaining([
        "ad-g",
        "ad-m",
        "bank-k",
        "mall-c",
        "mall-l",
        "mall-o",
        "mall-p",
        "settle-o",
        "settle-p",
      ]),
    )
    for (const c of cols) {
      expect(c.rev_all, c.src).toBe(c.mode === "version")
      expect(c.rev_any, c.src).toBe(c.mode === "version")
      expect(c.at_all, c.src).toBe(c.mode === "time")
      expect(c.at_any, c.src).toBe(c.mode === "time")
      expect(c.settled_all, c.src).toBe(c.src === "mall-o")
      expect(c.settled_any, c.src).toBe(c.src === "mall-o")
      // 정산서는 발생 시각 없음(지급 예정일만) · 은행은 거래 시각
      const timed = ["mall-p", "mall-c", "mall-l", "bank-k"].includes(c.src)
      expect(c.occurred_all, c.src).toBe(timed)
      expect(c.occurred_any, c.src).toBe(timed)
    }
  })
})
