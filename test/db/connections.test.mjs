// SC-6 연결 읽기(lib/data/connections · REQ-30 · REQ-34 · REQ-35 · REQ-39 · REQ-40 · REQ-44 · T-76) — 실제 PostgreSQL
// - 상태는 하나(멈춤 › 끝내 실패 › 재시도 대기 › 받는 중 › 데이터 늦음 › 정상 · 받은 적 없음)
// - 데이터 늦음 = API 곳의 반영 기준 날짜가 어제(한국)보다 앞 · 다음 예정은 멈춤 · 파일 곳이면 없음 · 재시도 대기면 그 시각
// - 자격 증명은 비밀 끝 4자만 · 없는 ID · 다른 고객사 ID는 null · 기록 탭은 이 연결의 작업만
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
import { addDays, kstDay, kstStart } from "../../lib/collect/time.mjs"
import {
  connectionDays,
  CONNECTIONS_PAGE_SIZE,
  connFilterOf,
  getConnection,
  historyFilterOf,
  listConnections,
  listHistory,
  overviewPeriodOf,
  sourceTiles,
} from "../../lib/data/connections"
import { nextSchedule } from "../../lib/data/runs"
import { addManualRows } from "../../lib/ops/files"
import { addFileSource, pauseSource } from "../../lib/ops/sources"
import {
  accountId,
  newDb,
  q,
  resetQueue,
  SEED_ACCOUNTS,
  windowAgo,
} from "../collect-kit.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const URL_B = env.DATABASE_URL_B
const db = newDb(URL_A, "sss-connections")
const s = { db }
const admin = { db, operatorId: "demo-a", tenant: "a" }
let seq = 0
const rid = () => `conn-r-${++seq}`
// 기준 시각은 오늘 한국 12:00으로 고정 — 「데이터 늦음」은 한국 08:00 전후로 기준 날이 달라서(돌리는 시각에 따라 결과가 바뀌지 않게 — R-310 꼴)
const NOW = kstStart(kstDay(Date.now())) + 12 * 3600_000
const TODAY = kstDay(NOW)
/** 같은 날 한국 07:00 — 06시 예약 뒤 여유 안이라 그저께까지면 정상 */
const MORNING = kstStart(TODAY) + 7 * 3600_000
const all = connFilterOf({})

beforeAll(() => {
  Object.assign(process.env, env)
})
afterAll(async () => {
  await clean()
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함(파일 순서는 vitest가 정함)
  await db.$disconnect()
})
beforeEach(clean)

async function clean() {
  await resetQueue(URL_A)
  await q(
    URL_A,
    `DELETE FROM source_account WHERE source_code IN ('file-sales', 'file-ad');
     DELETE FROM operator_action WHERE kind LIKE 'source.%' OR kind LIKE 'file.%';
     UPDATE source_account SET watermark = '{}'::jsonb`,
  )
}

/** 작업 하나를 넣고 상태를 바꿈(읽기만 보므로 상태는 SQL로) */
async function job(
  /** @type {string} */ acc,
  /** @type {string} */ status,
  /** @type {Record<string, unknown>} */ set = {},
) {
  await enqueue(db, {
    kind: "manual",
    requestId: rid(),
    accountIds: [acc],
    window: windowAgo(3, 1),
  })
  const [j] = await q(
    URL_A,
    "SELECT id::text FROM collect_job WHERE account_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1",
    [acc],
  )
  const extra = Object.keys(set)
    .map((k, i) => `, ${k} = $${i + 3}`)
    .join("")
  await q(
    URL_A,
    `UPDATE collect_job SET status = $2::job_status${extra} WHERE id = $1::uuid`,
    [j.id, status, ...Object.values(set)],
  )
  return /** @type {string} */ (j.id)
}

const mark = (/** @type {string} */ acc, /** @type {string} */ day) =>
  q(
    URL_A,
    "UPDATE source_account SET watermark = jsonb_build_object('last_window_to', $2::text, 'last_success_at', now()::text) WHERE id = $1::uuid",
    [acc, day],
  )

describe("연결 목록 · 상세(SC-6)", () => {
  it("상태 하나 · 앞이 이김 · 데이터 늦음 · 다음 예정 · 반영 기준", async () => {
    const id = {
      pOk: await accountId(URL_A, "b1", "mall-p"),
      pLate: await accountId(URL_A, "b2", "mall-p"),
      oFail: await accountId(URL_A, "b1", "mall-o"),
      mRetry: await accountId(URL_A, "b1", "ad-m"),
      gRun: await accountId(URL_A, "b1", "ad-g"),
      lPaused: await accountId(URL_A, "b1", "mall-l"),
    }
    await mark(id.pOk, addDays(TODAY, -1))
    await mark(id.pLate, addDays(TODAY, -2))
    await mark(id.oFail, addDays(TODAY, -1))
    await job(id.oFail, "failed_final", { last_error_type: "auth_invalid" })
    const next = new Date(NOW + 30 * 60_000)
    await job(id.mRetry, "retry_wait", { next_run_at: next })
    await job(id.gRun, "queued")
    await job(id.lPaused, "failed_final", { last_error_type: "http_5xx" })
    await pauseSource(admin, rid(), { accountId: id.lPaused })

    const r = await listConnections(s, all, NOW)
    const by = Object.fromEntries(r.rows.map((x) => [x.id, x]))
    // 은행 계정(브랜드 없음 — 「고객사 전체」)도 목록에 듦(뒤 순서 13-E · SC-6.7)
    expect(r.all).toBe(SEED_ACCOUNTS)
    expect(r.total).toBe(SEED_ACCOUNTS)
    expect(r.sales).toBe(8)
    expect(r.ad).toBe(4)
    expect(r.settlement).toBe(8)
    expect(r.bank).toBe(1)
    // 20줄씩이라 은행 줄(브랜드 없음 — 맨 뒤)은 종류 거르기로 찾음
    const bank = await listConnections(s, { ...all, kind: "bank" }, NOW)
    expect(bank.total).toBe(1)
    expect(bank.rows[0]).toMatchObject({
      brand: null,
      brandName: "고객사 전체",
      sourceName: "모의은행 K",
    })
    expect(r.failed).toBe(1)
    expect(by[id.pOk]).toMatchObject({
      state: "ok",
      reflected: addDays(TODAY, -1),
      nextAt: nextSchedule(NOW),
      sourceName: "모의몰 P",
    })
    expect(by[id.pLate]).toMatchObject({
      state: "late",
      reflected: addDays(TODAY, -2),
    })
    // 아침(08:00 전)에는 반영 기준이 끝난 날까지라 그저께가 정상 — 늦음이 아님(블랙박스 채점 1회차 · 반쪽 날 빼기)
    const morning = await listConnections(s, all, MORNING)
    expect(morning.rows.find((x) => x.id === id.pLate)?.state).toBe("ok")
    expect(by[id.oFail]).toMatchObject({
      state: "failed",
      lastError: "auth_invalid",
    })
    expect(by[id.mRetry]).toMatchObject({
      state: "retry",
      nextAt: next.toISOString(),
    })
    expect(by[id.gRun].state).toBe("running")
    // 멈춤이 끝내 실패보다 앞 · 다음 예정 없음
    expect(by[id.lPaused]).toMatchObject({
      state: "paused",
      pauseReason: "manual",
      nextAt: null,
    })
    // 받은 적 없음
    const cNever = await accountId(URL_A, "b1", "mall-c")
    expect(by[cNever]).toMatchObject({ state: "never", reflected: null })

    // 거르기: 상태 · 종류 · 이름
    const late = await listConnections(s, connFilterOf({ state: "late" }), NOW)
    expect(late.rows.map((x) => x.id)).toEqual([id.pLate])
    const ad = await listConnections(s, connFilterOf({ kind: "ad" }), NOW)
    expect(ad.total).toBe(4)
    const named = await listConnections(s, connFilterOf({ q: "모의몰 P" }), NOW)
    expect(named.rows.map((x) => x.id).sort()).toEqual(
      [id.pOk, id.pLate].sort(),
    )
    // 모르는 값은 기본 · 넘친 쪽은 마지막 쪽
    expect(connFilterOf({ state: "x", kind: "y", page: "-1" })).toEqual(all)
    expect(
      (await listConnections(s, connFilterOf({ page: "9" }), NOW)).page,
    ).toBe(Math.ceil(SEED_ACCOUNTS / CONNECTIONS_PAGE_SIZE))
  })

  it("상세: 비밀은 끝 4자만 · 저절로 멈춤의 연속 실패 · 없는 ID · 다른 고객사 ID는 null", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    const d = await getConnection(s, p, NOW)
    if (!d) throw new Error("상세 없음")
    const [cred] = await q(
      URL_A,
      "SELECT client_id, secret FROM source_credential WHERE account_id = $1",
      [p],
    )
    expect(d.credential).toEqual({
      clientId: cred.client_id,
      secretTail: cred.secret.slice(-4),
      updatedAt: expect.any(String),
    })
    expect(JSON.stringify(d)).not.toContain(cred.secret)
    expect(d.autoPaused).toBeNull()

    await q(
      URL_A,
      `UPDATE source_account SET paused_at = now(), paused_by = 'system', pause_reason = 'auto', consecutive_failures = 3 WHERE id = $1`,
      [p],
    )
    await q(
      URL_A,
      `INSERT INTO operator_action (operator_id, occurred_at, request_id, kind, detail)
       VALUES ('system', now(), 'auto-1', 'source.auto_paused', jsonb_build_object('accountId', $1::text, 'failures', 3, 'threshold', 3))`,
      [p],
    )
    const a = await getConnection(s, p, NOW)
    expect(a).toMatchObject({
      state: "paused",
      pauseReason: "auto",
      autoPaused: { failures: 3, at: expect.any(String) },
    })

    expect(await getConnection(s, "nope", NOW)).toBeNull()
    expect(
      await getConnection(s, "00000000-0000-4000-8000-000000000000", NOW),
    ).toBeNull()
    const [b] = await q(URL_B, "SELECT id::text FROM source_account LIMIT 1")
    expect(await getConnection(s, b.id, NOW)).toBeNull()
  })

  it("파일 곳: 받은 적 없음 → 줄을 넣으면 정상 · 다음 예정 없음 · 넣은 줄 있음 · 곳 고르기 타일 수", async () => {
    const f = await addFileSource(admin, rid(), {
      name: "매장",
      kind: "sales",
      brand: "b1",
    })
    if (!f.ok) throw new Error(JSON.stringify(f))
    let d = await getConnection(s, f.data.accountId, NOW)
    expect(d).toMatchObject({
      transport: "file",
      state: "never",
      fileName: "매장",
      nextAt: null,
      hasFileRows: false,
      credential: null,
    })
    const r = await addManualRows(admin, rid(), {
      accountId: f.data.accountId,
      rows: [
        { day: addDays(TODAY, -1), key: "성수", amountWon: 1000, orders: 2 },
      ],
    })
    expect(r.ok).toBe(true)
    d = await getConnection(s, f.data.accountId, Date.now())
    expect(d).toMatchObject({
      state: "ok",
      hasFileRows: true,
      reflected: addDays(TODAY, -1),
    })
    const file = await listConnections(s, connFilterOf({ kind: "file" }), NOW)
    expect(file.rows.map((x) => x.id)).toEqual([f.data.accountId])

    const tiles = await sourceTiles(s)
    expect(tiles.find((t) => t.code === "mall-p")).toMatchObject({
      transport: "api",
      connected: 2,
    })
    expect(tiles.find((t) => t.code === "file-sales")).toMatchObject({
      transport: "file",
      connected: 1,
    })
  })

  it("기록 탭: 이 연결의 작업만 · 새 것이 위 · 상태 · 계기 거르기 · 개요 날마다 막대", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    const other = await accountId(URL_A, "b2", "mall-p")
    const j1 = await job(p, "done", { fetched: 10, inserted: 8, deduped: 2 })
    const j2 = await job(p, "failed_final", { last_error_type: "auth_invalid" })
    const j3 = await job(p, "queued")
    await job(other, "done")
    const h = await listHistory(s, p, historyFilterOf({}))
    expect(h.total).toBe(3)
    expect(h.rows.map((r) => r.jobId)).toEqual([j3, j2, j1])
    expect(h.rows[1]).toMatchObject({
      status: "failed_final",
      trigger: "manual",
      errorType: "auth_invalid",
      who: null,
    })
    expect(h.rows[2]).toMatchObject({ fetched: 10, inserted: 8, deduped: 2 })
    const failed = await listHistory(
      s,
      p,
      historyFilterOf({ status: "failed_final" }),
    )
    expect(failed.rows.map((r) => r.jobId)).toEqual([j2])
    // 기다림(queued)은 「받는 중」으로 셈
    const run = await listHistory(s, p, historyFilterOf({ status: "running" }))
    expect(run.rows.map((r) => r.jobId)).toEqual([j3])
    expect(
      (await listHistory(s, p, historyFilterOf({ trigger: "cron" }))).total,
    ).toBe(0)

    const days = await connectionDays(s, p, addDays(TODAY, -6), TODAY)
    expect(days).toHaveLength(7)
    expect(days.at(-1)).toEqual({ day: TODAY, jobs: 3, tone: "danger" })
    expect(days[0]).toEqual({
      day: addDays(TODAY, -6),
      jobs: 0,
      tone: "success",
    })
  })

  it("개요 기간: 기본 지난 7일(오늘까지) · 꼴 · 순서 · 미래 · 31일 넘음은 기본으로 + 까닭", () => {
    const d7 = { from: addDays(TODAY, -6), to: TODAY }
    expect(overviewPeriodOf({}, TODAY)).toEqual({ ...d7, error: null })
    const ok = { from: addDays(TODAY, -30), to: TODAY }
    expect(overviewPeriodOf(ok, TODAY)).toEqual({ ...ok, error: null })
    /** @type {[Record<string, string>, string][]} */
    const cases = [
      [{ from: "2026-1-01", to: TODAY }, "range"],
      [{ from: TODAY }, "range"],
      [{ from: TODAY, to: addDays(TODAY, -1) }, "order"],
      [{ from: TODAY, to: addDays(TODAY, 1) }, "future"],
      [{ from: addDays(TODAY, -31), to: TODAY }, "too_long"],
    ]
    for (const [sp, error] of cases)
      expect(overviewPeriodOf(sp, TODAY)).toEqual({ ...d7, error })
  })
})
