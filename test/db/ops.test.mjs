// 먼저 순서 8 쓰기 층(plan a8-plan.md 8-C · docs/spec/api.md 「Server Actions」 · data-model.md 「알림」) — 실제 PostgreSQL
// 실행(지금 수집 · 기간 다시 수집 · 처음부터 다시 받기 · 취소 · 다시 돌리기 · 확인함) · 연결(멈춤 · 저절로 멈춤 · 파일 곳) ·
// 파일 · 손 입력 · 알림(쌓기 · 이상 감지 · 정기 보고 · 웹훅 보내기 · 모의 수신함). 역할 거절은 공용 문지기(e2e)가 본다
// - 거절은 변경 0건 · 기록 0건 · 바꾸면 같은 트랜잭션에 사람 행동 기록 한 줄
// - 동시성은 연결을 따로 열어 Promise.all(행 잠금이 차례를 정함 — 결과가 엇갈림 순서에 기대지 않음)
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import { JobCancelled } from "../../lib/collect/errors.mjs"
import { historyFilterOf, listHistory } from "../../lib/data/connections"
import { getJobDetail } from "../../lib/data/job"
import { listRuns, RUN_FILTER_ALL } from "../../lib/data/runs"
import {
  claim,
  enqueue,
  fail,
  finish,
  writePage,
} from "../../lib/collect/queue.mjs"
import { addDays, kstDay } from "../../lib/collect/time.mjs"
import { createInbox, receive } from "../../lib/mock/inbox.mjs"
import {
  afterRun,
  deliverWebhooks,
  detectAnomaly,
  isoWeek,
  makeReports,
  WEBHOOK_MAX_ATTEMPTS,
} from "../../lib/notify/after-run.mjs"
import { notify } from "../../lib/notify/notify.mjs"
import { COPY } from "../../app/copy"
import {
  listNotes,
  notifySettings,
  unreadCount,
} from "../../lib/data/notifications"
import {
  readNotifications,
  saveNotifySettings,
  setNotifyRule,
  setWebhook,
} from "../../lib/notify/settings"
import {
  addManualRows,
  FILE_MAX_AGE_DAYS,
  fileSample,
  uploadSourceFile,
} from "../../lib/ops/files"
import {
  ackCheck,
  ackJob,
  cancelRun,
  collectNow,
  recollectRange,
  rerunJob,
  resyncSources,
} from "../../lib/ops/runs"
import {
  addFileSource,
  pauseSource,
  resumeSource,
  setAutoPause,
} from "../../lib/ops/sources"
import {
  accountId,
  fakeRow,
  newDb,
  q,
  resetQueue,
  resetSettings,
  SEED_ACCOUNTS,
  windowAgo,
} from "../collect-kit.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const db = newDb(URL_A, "sss-ops-main")
const other = newDb(URL_A, "sss-ops-other")
const admin = { db, operatorId: "demo-a", tenant: "a" }
const viewer = { db, operatorId: "demo-a-viewer", tenant: "a" }
const MOCK = "http://mock.test"
const ctx = (/** @type {string} */ w) => ({
  tenant: "a",
  requestId: `ops-${w}`,
  workerId: w,
})
let seq = 0
const rid = () => `ops-r-${++seq}`

beforeAll(() => {
  // 모의 수신함(prismaFor) · 웹훅 주소 검사(MOCK_BASE_URL)는 환경 변수로 고객사 DB · 모의 서버 주소를 고른다
  Object.assign(process.env, env, { MOCK_BASE_URL: MOCK })
})
afterAll(async () => {
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함(파일 순서는 vitest가 정함)
  await cleanRest()
  await db.$disconnect()
  await other.$disconnect()
})
beforeEach(clean)

async function clean() {
  await resetQueue(URL_A)
  await cleanRest()
}

/** 설정 · 파일 곳 · 모의 수신함(큐 말고) */
async function cleanRest() {
  await resetSettings(URL_A)
  await q(
    URL_A,
    `DELETE FROM source_account WHERE source_code IN ('file-sales', 'file-ad');
     DELETE FROM mock.inbox; DELETE FROM mock.inbox_key`,
  )
}

/** 사람 행동 기록(종류 → 줄 수) */
async function actions() {
  const r = await q(
    URL_A,
    "SELECT kind, count(*)::int AS n FROM operator_action GROUP BY kind ORDER BY kind",
  )
  return Object.fromEntries(r.map((x) => [x.kind, x.n]))
}
/** 알림(종류 → 줄 수) */
async function notes() {
  const r = await q(
    URL_A,
    "SELECT kind::text, count(*)::int AS n FROM notification GROUP BY kind ORDER BY kind",
  )
  return Object.fromEntries(r.map((x) => [x.kind, x.n]))
}
const count = async (
  /** @type {string} */ sql,
  /** @type {unknown[]} */ p = [],
) => /** @type {number} */ ((await q(URL_A, sql, p))[0].n)
const jobRow = async (/** @type {string} */ id) =>
  (
    await q(
      URL_A,
      "SELECT *, status::text AS st FROM collect_job WHERE id = $1",
      [id],
    )
  )[0]
const eventTypes = async (/** @type {string} */ id) =>
  (
    await q(
      URL_A,
      "SELECT type::text AS t FROM job_event WHERE job_id = $1 ORDER BY occurred_at, id",
      [id],
    )
  ).map((r) => r.t)
const acct = async (/** @type {string} */ id) =>
  (
    await q(
      URL_A,
      "SELECT paused_at, paused_by, pause_reason, consecutive_failures, auto_pause_threshold FROM source_account WHERE id = $1",
      [id],
    )
  )[0]
const page = (/** @type {string[]} */ ids, amount = 1000) => ({
  rows: ids.map((x) => fakeRow(x, amount)),
  cursorBefore: {},
  cursorAfter: {},
  notes: [],
})

/** 계정 하나에 작업 하나 → 가져감(running) */
async function running(
  /** @type {string} */ acc,
  kind = /** @type {"manual" | "recollect"} */ ("manual"),
  worker = "w1",
) {
  await enqueue(db, {
    kind,
    requestId: rid(),
    accountIds: [acc],
    window: windowAgo(3, 1),
  })
  const j = await claim(db, ctx(worker))
  if (!j) throw new Error("가져갈 작업 없음")
  return j
}

/** 끝내 실패한 작업 하나 */
async function failedJob(/** @type {string} */ acc, type = "auth_invalid") {
  const j = await running(acc)
  await fail(db, ctx("w1"), j, { type, final: true })
  return j
}

describe("지금 수집 · 기간 다시 수집 · 처음부터 다시 받기(SC-3 · E21 · E22 · E33 · E40)", () => {
  it("멈춘 곳은 넣지 않고 skipped에 한 번 · 파일 곳은 넣지 않음 · 행동 기록에 작업 · 건너뛴 곳", async () => {
    const p1 = await accountId(URL_A, "b1", "mall-p")
    await pauseSource(admin, rid(), { accountId: p1 })
    await addFileSource(admin, rid(), {
      name: "매장",
      kind: "sales",
      brand: "b1",
    })
    const r = await collectNow(admin, "ops-now-1")
    if (!r.ok) throw new Error(JSON.stringify(r))
    expect(r.data.jobIds).toHaveLength(SEED_ACCOUNTS - 1)
    expect(r.data.skipped).toEqual([{ account_id: p1, reason: "paused" }])
    // 같은 요청 ID로 다시: 작업 · 건너뛴 곳을 다시 적지 않음
    await collectNow(admin, "ops-now-1")
    const t = await q(
      URL_A,
      "SELECT enqueued, skipped FROM trigger_log WHERE request_id = 'ops-now-1'",
    )
    expect(t).toEqual([
      {
        enqueued: SEED_ACCOUNTS - 1,
        skipped: [{ account_id: p1, reason: "paused" }],
      },
    ])
    const a = await q(
      URL_A,
      "SELECT detail FROM operator_action WHERE kind = 'collect.now' ORDER BY id LIMIT 1",
    )
    expect(a[0].detail.jobIds).toHaveLength(SEED_ACCOUNTS - 1)
    expect(a[0].detail.skipped).toHaveLength(1)
  })

  it("지금 수집을 겹쳐 누르면 돌고 있는 작업을 돌려줌(E22)", async () => {
    const one = await collectNow(admin, rid())
    const two = await collectNow(admin, rid())
    if (!one.ok || !two.ok) throw new Error("거절")
    expect(two.data.jobIds).toEqual([])
    expect([...two.data.runningIds].sort()).toEqual([...one.data.jobIds].sort())
  })

  it("연결 상세의 지금 수집: 그 계정 하나만 · 기록에 계정 · 파일 곳 · 꼴 · 없는 계정 · 멈춘 계정은 거절 0건(8-G)", async () => {
    const p1 = await accountId(URL_A, "b1", "mall-p")
    const r = await collectNow(admin, rid(), { account: p1 })
    if (!r.ok) throw new Error(JSON.stringify(r))
    expect(r.data.jobIds).toHaveLength(1)
    const j = await q(
      URL_A,
      "SELECT account_id::text AS a FROM collect_job WHERE id = $1::uuid",
      [r.data.jobIds[0]],
    )
    expect(j).toEqual([{ a: p1 }])
    const a = await q(
      URL_A,
      "SELECT detail->>'account' AS a FROM operator_action WHERE kind = 'collect.now'",
    )
    expect(a).toEqual([{ a: p1 }])
    const f = await addFileSource(admin, rid(), {
      name: "매장",
      kind: "sales",
      brand: "b1",
    })
    if (!f.ok) throw new Error(JSON.stringify(f))
    const jobs = await count("SELECT count(*)::int AS n FROM collect_job")
    const before = await actions()
    expect(
      await collectNow(admin, rid(), { account: f.data.accountId }),
    ).toEqual({
      ok: false,
      code: "INVALID",
      errors: [{ field: "account", code: "unknown" }],
      reason: "file_source",
    })
    expect(await collectNow(admin, rid(), { account: "x" })).toMatchObject({
      ok: false,
      code: "INVALID",
      errors: [{ field: "account", code: "format" }],
    })
    expect(
      await collectNow(admin, rid(), {
        account: "00000000-0000-4000-8000-000000000000",
      }),
    ).toEqual({ ok: false, code: "NOT_FOUND" })
    const p2 = await accountId(URL_A, "b2", "mall-p")
    await pauseSource(admin, rid(), { accountId: p2 })
    const paused = await actions()
    expect(await collectNow(admin, rid(), { account: p2 })).toEqual({
      ok: false,
      code: "CONFLICT",
      reason: "all_paused",
    })
    expect(await count("SELECT count(*)::int AS n FROM collect_job")).toBe(jobs)
    expect(await actions()).toEqual(paused)
    expect(before["collect.now"]).toBe(1)
  })

  it("고른 곳이 모두 멈춤 → CONFLICT all_paused · 「깨웠다」 · 기록 0건(E33)", async () => {
    for (const b of ["b1", "b2"])
      await pauseSource(admin, rid(), {
        accountId: await accountId(URL_A, b, "mall-p"),
      })
    const before = await actions()
    const today = kstDay(Date.now())
    const r = await recollectRange(admin, "ops-all-paused", {
      from: addDays(today, -3),
      to: today,
      sources: ["mall-p"],
    })
    expect(r).toEqual({ ok: false, code: "CONFLICT", reason: "all_paused" })
    expect(await count("SELECT count(*)::int AS n FROM trigger_log")).toBe(0)
    expect(await count("SELECT count(*)::int AS n FROM collect_job")).toBe(0)
    expect(await actions()).toEqual(before)
  })

  it("기간 다시 수집: 31일 · 오늘까지 · 순서 · 모르는 곳(파일 곳 포함)은 칸 오류 · 0건", async () => {
    const today = kstDay(Date.now())
    const bad = [
      { from: addDays(today, -31), to: today, sources: "all" },
      { from: today, to: addDays(today, 1), sources: "all" },
      { from: today, to: addDays(today, -1), sources: "all" },
      { from: "2026-1-1", to: today, sources: "all" },
      { from: today, to: today, sources: ["file-sales"] },
      { from: today, to: today, sources: ["mall-p", "mall-p"] },
      { from: today, to: today, sources: "all", brand: "nope" },
    ]
    for (const input of bad) {
      const r = await recollectRange(admin, rid(), input)
      expect(r.ok, JSON.stringify(input)).toBe(false)
    }
    expect(await count("SELECT count(*)::int AS n FROM trigger_log")).toBe(0)
    const ok = await recollectRange(admin, rid(), {
      from: addDays(today, -30),
      to: today,
      sources: ["mall-p", "ad-g"],
      brand: "b2",
    })
    if (!ok.ok) throw new Error(JSON.stringify(ok))
    expect(ok.data.jobIds).toHaveLength(2)
    expect(await actions()).toMatchObject({ "collect.recollect": 1 })
  })

  it("처음부터 다시 받기를 겹쳐 누르면 CONFLICT already_running · 두 번째는 0건(E40)", async () => {
    const one = await resyncSources(admin, rid(), { sources: ["mall-c"] })
    expect(one.ok).toBe(true)
    const two = await resyncSources(admin, rid(), {
      sources: ["mall-c"],
      brand: "b1",
    })
    expect(two).toEqual({
      ok: false,
      code: "CONFLICT",
      reason: "already_running",
    })
    expect(await count("SELECT count(*)::int AS n FROM trigger_log")).toBe(1)
    expect(await count("SELECT count(*)::int AS n FROM collect_job")).toBe(2)
    expect(await actions()).toEqual({ "collect.resync": 1 })
  })
})

describe("멈춤 · 다시 켜기 · 저절로 멈춤(SC-6 · T-66 · T-72 · E34)", () => {
  it("멈춘 계정의 작업은 가져가지 않고 queued로 남음 → 다시 켜면 가져감", async () => {
    const p1 = await accountId(URL_A, "b1", "mall-p")
    const r = await enqueue(db, {
      kind: "manual",
      requestId: rid(),
      accountIds: [p1],
      window: windowAgo(3, 1),
    })
    await pauseSource(admin, rid(), { accountId: p1 })
    expect(await claim(db, ctx("w1"))).toBeNull()
    expect((await jobRow(r.jobIds[0])).st).toBe("queued")
    await resumeSource(admin, rid(), { accountId: p1 })
    expect((await claim(db, ctx("w1")))?.id).toBe(r.jobIds[0])
  })

  it("REQ-34 한 페이지 넣고 재시도 대기 중에 멈춤 → 다시 켜면 멈춘 지점(커서 · 넣은 줄)부터 이어 받음", async () => {
    const p1 = await accountId(URL_A, "b1", "mall-p")
    const j = await running(p1)
    await writePage(db, ctx("w1"), j, {
      ...page(["A"]),
      cursorAfter: { page: 2 },
    })
    await fail(db, ctx("w1"), j, { type: "http_5xx" })
    expect((await jobRow(j.id)).st).toBe("retry_wait")
    await pauseSource(admin, rid(), { accountId: p1 })
    await q(
      URL_A,
      "UPDATE collect_job SET next_run_at = clock_timestamp() WHERE id = $1",
      [j.id],
    )
    expect(await claim(db, ctx("w2"))).toBeNull()
    await resumeSource(admin, rid(), { accountId: p1 })
    const again = await claim(db, ctx("w2"))
    expect(again?.id).toBe(j.id)
    expect(again?.cursor).toEqual({ page: 2 })
    expect(await jobRow(j.id)).toMatchObject({ pages_done: 1, inserted: 1 })
  })

  it("멈추기 · 다시 켜기를 두 번 눌러도 기록은 한 줄씩 · 다시 켜면 연속 실패 0", async () => {
    const p1 = await accountId(URL_A, "b1", "mall-p")
    await q(
      URL_A,
      "UPDATE source_account SET consecutive_failures = 2 WHERE id = $1",
      [p1],
    )
    const a = await pauseSource(admin, rid(), { accountId: p1 })
    const b = await pauseSource(admin, rid(), { accountId: p1 })
    expect(b).toEqual(a)
    await resumeSource(admin, rid(), { accountId: p1 })
    await resumeSource(admin, rid(), { accountId: p1 })
    expect(await actions()).toEqual({ "source.pause": 1, "source.resume": 1 })
    expect(await acct(p1)).toMatchObject({
      paused_at: null,
      pause_reason: null,
      consecutive_failures: 0,
    })
  })

  it("기준은 1-10 · 파일 곳 · 모르는 계정은 거절 · 0건", async () => {
    const p1 = await accountId(URL_A, "b1", "mall-p")
    for (const threshold of [0, 11, 2.5, "3"])
      expect(
        (await setAutoPause(admin, rid(), { accountId: p1, threshold })).ok,
      ).toBe(false)
    const f = await addFileSource(admin, rid(), {
      name: "매장",
      kind: "sales",
      brand: "b1",
    })
    if (!f.ok) throw new Error("파일 곳")
    expect(
      await setAutoPause(admin, rid(), {
        accountId: f.data.accountId,
        threshold: 3,
      }),
    ).toEqual({ ok: false, code: "NOT_FOUND" })
    expect(await actions()).toEqual({ "source.connect": 1 })
    expect(
      (await setAutoPause(admin, rid(), { accountId: p1, threshold: 5 })).ok,
    ).toBe(true)
    expect((await acct(p1)).auto_pause_threshold).toBe(5)
  })

  it("T-72 같은 계정의 두 작업이 동시에 끝내 실패: 저절로 멈춤 · 기록 · 사건 · 알림은 한 번씩", async () => {
    const p1 = await accountId(URL_A, "b1", "mall-p")
    await setAutoPause(admin, rid(), { accountId: p1, threshold: 1 })
    const j1 = await running(p1, "manual", "w1")
    const j2 = await running(p1, "recollect", "w2")
    await Promise.all([
      fail(db, ctx("w1"), j1, { type: "auth_invalid", final: true }),
      fail(other, ctx("w2"), j2, { type: "auth_invalid", final: true }),
    ])
    expect(await acct(p1)).toMatchObject({
      paused_by: "system",
      pause_reason: "auto",
      consecutive_failures: 2,
    })
    expect((await actions())["source.auto_paused"]).toBe(1)
    expect(
      await count(
        "SELECT count(*)::int AS n FROM job_event WHERE type = 'auto_paused'",
      ),
    ).toBe(1)
    expect(await notes()).toEqual({
      job_failed_final: 2,
      source_auto_paused: 1,
    })
    const sys = await q(
      URL_A,
      "SELECT operator_id FROM operator_action WHERE kind = 'source.auto_paused'",
    )
    expect(sys).toEqual([{ operator_id: "system" }])
  })

  it("기준 아래면 멈추지 않고 · 끝냄(done)은 연속 실패를 0으로", async () => {
    const p1 = await accountId(URL_A, "b1", "mall-p")
    await failedJob(p1)
    expect(await acct(p1)).toMatchObject({
      paused_at: null,
      consecutive_failures: 1,
    })
    expect(await notes()).toEqual({ job_failed_final: 1 })
  })

  it("끈 알림 종류는 쌓지 않음(규칙 꺼짐)", async () => {
    await setNotifyRule(admin, rid(), {
      kind: "job_failed_final",
      enabled: false,
    })
    await failedJob(await accountId(URL_A, "b1", "mall-p"))
    expect(await notes()).toEqual({})
  })
})

describe("실행 취소(SC-3.3 · 결정 8-2 ① · E32 · T-75)", () => {
  it("대기 작업은 바로 cancelled · 두 번째 취소는 CONFLICT nothing_to_cancel", async () => {
    const r = await collectNow(admin, rid())
    if (!r.ok) throw new Error("거절")
    const c = await cancelRun(admin, rid(), { triggerId: r.data.triggerId })
    expect(c).toEqual({
      ok: true,
      data: { cancelled: SEED_ACCOUNTS, requested: 0 },
    })
    expect(await claim(db, ctx("w1"))).toBeNull()
    const again = await cancelRun(admin, rid(), { triggerId: r.data.triggerId })
    expect(again).toEqual({
      ok: false,
      code: "CONFLICT",
      reason: "nothing_to_cancel",
    })
    expect(await actions()).toMatchObject({ "run.cancel": 1 })
    expect(
      await cancelRun(admin, rid(), {
        triggerId: "00000000-0000-0000-0000-000000000000",
      }),
    ).toEqual({ ok: false, code: "NOT_FOUND" })
  })

  it("T-75 돌고 있는 작업: 취소 요청 뒤 새 페이지 0건 · 이미 넣은 페이지는 그대로 · cancelled", async () => {
    const p1 = await accountId(URL_A, "b1", "mall-p")
    const j = await running(p1)
    await writePage(db, ctx("w1"), j, {
      ...page(["A"]),
      cursorAfter: { page: 2 },
    })
    const trig = (await jobRow(j.id)).trigger_id
    const c = await cancelRun(admin, rid(), { triggerId: trig })
    expect(c).toEqual({ ok: true, data: { cancelled: 0, requested: 1 } })
    await expect(
      writePage(db, ctx("w1"), j, {
        ...page(["B"]),
        cursorBefore: { page: 2 },
        cursorAfter: { page: 3 },
      }),
    ).rejects.toBeInstanceOf(JobCancelled)
    // 커서는 마지막으로 넣은 페이지 뒤(멈춘 곳) — 막힌 페이지의 커서로 넘어가지 않음
    expect(await jobRow(j.id)).toMatchObject({
      cursor: { page: 2 },
      pages_done: 1,
    })
    expect(
      await count(
        "SELECT count(*)::int AS n FROM raw_record WHERE job_id = $1",
        [j.id],
      ),
    ).toBe(1)
    expect((await jobRow(j.id)).st).toBe("cancelled")
    expect(await eventTypes(j.id)).toEqual([
      "claimed",
      "page_done",
      "cancel_requested",
      "cancelled",
    ])
  })

  it("취소 요청 뒤 작업자가 멈춤(임대 만료): 다음 가져가기가 cancelled로 끝냄 · 멈춘 계정이어도", async () => {
    const p1 = await accountId(URL_A, "b1", "mall-p")
    const j = await running(p1)
    await cancelRun(admin, rid(), {
      triggerId: (await jobRow(j.id)).trigger_id,
    })
    await pauseSource(admin, rid(), { accountId: p1 })
    await q(
      URL_A,
      "UPDATE collect_job SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1",
      [j.id],
    )
    expect(await claim(db, ctx("w2"))).toBeNull()
    expect((await jobRow(j.id)).st).toBe("cancelled")
  })
})

describe("다시 돌리기 · 확인함(SC-4 · 결정 8-1 ① · E39)", () => {
  it("확인함 두 번: 두 번째는 already · 기록 · 사건 한 줄 · 처음 시각 그대로", async () => {
    const j = await failedJob(await accountId(URL_A, "b1", "mall-p"))
    const a = await ackJob(admin, rid(), { jobId: j.id })
    const b = await ackJob(viewer, rid(), { jobId: j.id })
    if (!a.ok || !b.ok) throw new Error("거절")
    expect(a.data.already).toBe(false)
    expect(b.data).toEqual({ ...a.data, already: true })
    expect(await actions()).toEqual({ "job.ack": 1 })
    expect((await eventTypes(j.id)).filter((t) => t === "acked")).toHaveLength(
      1,
    )
  })

  it("다시 돌리기: 재시도 0 · 대기 · 「깨웠다」 rerun · 다시 끝내 실패하면 확인함이 비워짐(다시 셈)", async () => {
    const j = await failedJob(await accountId(URL_A, "b1", "mall-p"))
    await ackJob(admin, rid(), { jobId: j.id })
    const r = await rerunJob(admin, "ops-rerun", { jobId: j.id })
    expect(r).toEqual({ ok: true, data: { jobId: j.id } })
    expect(await rerunJob(admin, rid(), { jobId: j.id })).toEqual({
      ok: false,
      code: "CONFLICT",
      reason: "not_failed",
    })
    expect(await ackJob(admin, rid(), { jobId: j.id })).toEqual({
      ok: false,
      code: "CONFLICT",
      reason: "not_failed",
    })
    expect(await jobRow(j.id)).toMatchObject({ st: "queued", attempts: 0 })
    // 되살린 작업도 앞선 끝내 실패를 사건 줄에서 셈 — 서랍 「시도」가 「아직 실패 없음」으로 덮지 않게(R-343)
    const d = await getJobDetail(admin, j.id)
    expect(d?.attempts).toBe(0)
    expect(d?.pastFinal).toEqual({ n: 1, lastError: "auth_invalid" })
    // 실행 목록 · 연결 기록도 같은 수를 보임(R-350 — 「실패 횟수 0 · 정상」으로 실패가 사라져 보였음)
    const acc = await accountId(URL_A, "b1", "mall-p")
    const pastOf = async () => [
      (await listRuns(admin, RUN_FILTER_ALL)).rows.flatMap((x) =>
        x.type === "run" && x.jobId === j.id ? [x.pastFinal] : [],
      )[0],
      (await listHistory(admin, acc, historyFilterOf({}))).rows.find(
        (x) => x.jobId === j.id,
      )?.pastFinal,
    ]
    expect(await pastOf()).toEqual([1, 1])
    expect(
      await q(
        URL_A,
        "SELECT kind::text, enqueued FROM trigger_log WHERE request_id = 'ops-rerun'",
      ),
    ).toEqual([{ kind: "rerun", enqueued: 1 }])
    const again = await claim(db, ctx("w1"))
    if (!again) throw new Error("가져가지 못함")
    await fail(db, ctx("w1"), again, { type: "auth_invalid", final: true })
    expect(await jobRow(j.id)).toMatchObject({
      st: "failed_final",
      acked_at: null,
    })
    // 지금 끝내 실패인 그 실패는 「앞서」에 넣지 않음 — 사건 둘 − 지금 하나
    expect(await pastOf()).toEqual([1, 1])
    expect(await actions()).toEqual({ "job.ack": 1, "job.rerun": 1 })
    // 같은 작업이 다시 끝내 실패해도 알림은 겹쳐 보내지 않음(T-65 · REQ-33 — 블랙박스 1회차가 「둘째 알림 없음」을 짚었으나 명세대로 · 협업 BB-17)
    expect(await notes()).toEqual({ job_failed_final: 1 })
  })

  it("판 충돌 확인함 두 번: already · 기록 한 줄 · 모르는 ID는 NOT_FOUND", async () => {
    const j = await running(await accountId(URL_A, "b1", "mall-p"))
    await writePage(db, ctx("w1"), j, page(["A"], 1000))
    await writePage(db, ctx("w1"), j, page(["A"], 1200))
    const c = await q(URL_A, "SELECT id::text FROM version_conflict")
    expect(c).toHaveLength(1)
    const a = await ackCheck(admin, rid(), { conflictId: c[0].id })
    const b = await ackCheck(admin, rid(), { conflictId: c[0].id })
    if (!a.ok || !b.ok) throw new Error("거절")
    expect(b.data).toEqual({ ...a.data, already: true })
    expect(await actions()).toEqual({ "check.ack": 1 })
    expect(
      await ackCheck(admin, rid(), {
        conflictId: "00000000-0000-0000-0000-000000000000",
      }),
    ).toEqual({ ok: false, code: "NOT_FOUND" })
  })
})

describe("파일로 넣는 곳(결정 8-6 ① · REQ-27 · T-59 · E36 · E37)", () => {
  const today = kstDay(Date.now())
  const d1 = addDays(today, -2)
  const d2 = addDays(today, -1)
  const csv = (/** @type {string} */ s) => new TextEncoder().encode(s)

  async function fileSource(kind = "sales") {
    const r = await addFileSource(admin, rid(), {
      name: "오프라인 매장",
      kind,
      brand: "b1",
    })
    if (!r.ok) throw new Error(JSON.stringify(r))
    return r.data.accountId
  }

  it("브랜드 × 종류마다 하나 · 이름 · 종류 · 브랜드 검사 · 큐에 넣지 않음", async () => {
    await fileSource()
    expect(
      await addFileSource(admin, rid(), {
        name: "또",
        kind: "sales",
        brand: "b1",
      }),
    ).toEqual({
      ok: false,
      code: "CONFLICT",
      reason: "file_source_exists",
    })
    for (const input of [
      { name: "", kind: "sales", brand: "b1" },
      { name: "가".repeat(31), kind: "sales", brand: "b1" },
      { name: "매장", kind: "orders", brand: "b1" },
      { name: "매장", kind: "ad", brand: "nope" },
    ])
      expect((await addFileSource(admin, rid(), input)).ok).toBe(false)
    expect(await actions()).toEqual({ "source.connect": 1 })
    const r = await enqueue(db, { kind: "cron", requestId: rid() })
    expect(r.enqueued).toBe(SEED_ACCOUNTS)
  })

  it("올리기: 같은 페이지 규칙으로 넣고 바로 done · 주문 수는 집계의 주문 수 · 다시 올리면 새 줄 0(E37)", async () => {
    const acc = await fileSource()
    const body = `날짜,줄 키,금액,주문 수,메모\n${d1},r1,"10,000",2,x\n${d2},,5000,,\n\n`
    const r = await uploadSourceFile(admin, rid(), acc, {
      name: "a.csv",
      bytes: csv(body),
    })
    if (!r.ok) throw new Error(JSON.stringify(r))
    expect(r.data).toMatchObject({ rows: 2, inserted: 2, deduped: 0 })
    const tot = await q(
      URL_A,
      "SELECT business_day::text AS d, amount_won::int AS won, item_count FROM daily_total WHERE account_id = $1 ORDER BY 1",
      [acc],
    )
    expect(tot).toEqual([
      { d: d1, won: 10000, item_count: 2 },
      { d: d2, won: 5000, item_count: 1 },
    ])
    const again = await uploadSourceFile(admin, rid(), acc, {
      name: "a.csv",
      bytes: csv(body),
    })
    if (!again.ok) throw new Error(JSON.stringify(again))
    expect(again.data).toMatchObject({ inserted: 0, deduped: 2 })
    expect(
      await q(
        URL_A,
        "SELECT kind::text, status::text FROM collect_job ORDER BY created_at",
      ),
    ).toEqual([
      { kind: "file", status: "done" },
      { kind: "file", status: "done" },
    ])
    expect(await actions()).toEqual({ "file.upload": 2, "source.connect": 1 })
  })

  it("줄 키는 날짜마다(외부 ID = 날짜 + 줄 키 · D-031): 같은 행사 이름 · 다른 날은 두 줄 · 같은 날 같은 키는 duplicate · 견본 파일은 그대로 들어감", async () => {
    const acc = await fileSource()
    const two = await uploadSourceFile(admin, rid(), acc, {
      name: "e.csv",
      bytes: csv(
        `날짜,줄 키,금액\n${d2},팝업-성수,1000\n${d1},팝업-성수,2000\n`,
      ),
    })
    if (!two.ok) throw new Error(JSON.stringify(two))
    expect(two.data).toMatchObject({ rows: 2, inserted: 2, deduped: 0 })
    expect(
      await q(
        URL_A,
        "SELECT business_day::text AS d, amount_won::int AS won FROM daily_total WHERE account_id = $1 ORDER BY 1",
        [acc],
      ),
    ).toEqual([
      { d: d1, won: 2000 },
      { d: d2, won: 1000 },
    ])
    const dup = await uploadSourceFile(admin, rid(), acc, {
      name: "f.csv",
      bytes: csv(`날짜,줄 키,금액\n${d1},팝업-성수,1\n${d1},팝업-성수,2\n`),
    })
    expect(dup).toMatchObject({
      ok: false,
      errors: [{ field: "key", code: "duplicate", row: 1 }],
      lines: [3],
    })
    // 화면의 견본 파일(어제 · 그제 — 같은 매장 이름이 두 날)은 고치지 않고 그대로 넣을 수 있다
    const t = fileSample("sales", today)
    const sample = await uploadSourceFile(admin, rid(), acc, {
      name: "sample-sales.csv",
      bytes: csv([t.headers, ...t.rows].map((r) => r.join(",")).join("\n")),
    })
    if (!sample.ok) throw new Error(JSON.stringify(sample))
    expect(sample.data.rows).toBe(t.rows.length)
  })

  it("틀린 줄이 하나라도 있으면 0줄 · 파일 줄 번호 · 「깨웠다」 · 작업 · 기록 0건(T-59 · E36)", async () => {
    const acc = await fileSource()
    const old = addDays(today, -FILE_MAX_AGE_DAYS)
    const body = `날짜,금액\n${d1},1000\n${d2},-5\n${old},100\n${addDays(today, 1)},1\n${d1},1000\n`
    const r = await uploadSourceFile(admin, rid(), acc, {
      name: "b.csv",
      bytes: csv(body),
    })
    expect(r.ok).toBe(false)
    expect(r).toMatchObject({ lines: [3, 4, 5, 6] })
    expect(await count("SELECT count(*)::int AS n FROM raw_record")).toBe(0)
    expect(await count("SELECT count(*)::int AS n FROM trigger_log")).toBe(0)
    expect(await actions()).toEqual({ "source.connect": 1 })
    for (const [name, text, sheet] of [
      ["c.txt", "x", "type"],
      ["c.csv", "금액\n1", "header"],
      ["c.csv", "날짜,금액\n", "empty"],
    ]) {
      const x = await uploadSourceFile(admin, rid(), acc, {
        name,
        bytes: csv(text),
      })
      expect(x).toMatchObject({ ok: false, sheet })
    }
    expect(
      await uploadSourceFile(
        admin,
        rid(),
        await accountId(URL_A, "b1", "mall-p"),
        {
          name: "a.csv",
          bytes: csv(`날짜,금액\n${d1},1\n`),
        },
      ),
    ).toEqual({ ok: false, code: "NOT_FOUND" })
  })

  it("T-76 반영 기준은 물러나지 않음: 옛 날짜 손 입력 · 옛 기간 다시 수집이 끝나도 「마지막으로 받은 기간 끝」 그대로 · 새 날짜면 나아감", async () => {
    const wm = async (/** @type {string} */ id) =>
      (
        await q(
          URL_A,
          "SELECT watermark AS w FROM source_account WHERE id = $1",
          [id],
        )
      )[0].w
    // 파일 곳: 어제 줄 → 그제 줄을 넣어도 어제 그대로
    const acc = await fileSource()
    const put = (/** @type {string} */ day) =>
      addManualRows(admin, rid(), {
        accountId: acc,
        rows: [{ day, amountWon: 1000, key: `k-${day}` }],
      })
    expect((await put(d2)).ok).toBe(true)
    expect((await wm(acc)).last_window_to).toBe(d2)
    expect((await put(d1)).ok).toBe(true)
    expect((await wm(acc)).last_window_to).toBe(d2)
    // API 곳: 수집이 끝날 때(finish)도 같음 — 옛 기간은 물리지 않고 새 기간은 나아감 · 다른 칸(마지막 성공 시각)은 고침
    // 기간 끝 날은 다음 날(한국 09:00)에 받은 꼴 — 수집기는 받은 날(진행 중)을 기간 끝으로 적지 않는다(doneDay · R-353)
    const p = await accountId(URL_A, "b1", "mall-p")
    const at = (/** @type {string} */ to) => `${addDays(to, 1)}T00:00:00.000Z`
    const done = async (/** @type {string} */ to) => {
      const j = await running(p, "recollect")
      await finish(db, ctx("w1"), j, {
        last_success_at: at(to),
        last_window_to: to,
      })
    }
    await done(d2)
    await done(d1)
    expect(await wm(p)).toEqual({
      last_success_at: at(d1),
      last_window_to: d2,
    })
    await done(today)
    expect((await wm(p)).last_window_to).toBe(today)
  })

  it("손 입력: 광고비 곳은 노출 · 클릭 · 줄 0-200 · 같은 내용 두 줄은 duplicate", async () => {
    const acc = await fileSource("ad")
    const r = await addManualRows(admin, rid(), {
      accountId: acc,
      rows: [{ day: d1, amountWon: 3000, impressions: 100, clicks: 4 }],
    })
    if (!r.ok) throw new Error(JSON.stringify(r))
    expect(
      await q(
        URL_A,
        "SELECT amount_won::int AS won, impressions::int AS imp, clicks::int AS clk FROM daily_total WHERE account_id = $1",
        [acc],
      ),
    ).toEqual([{ won: 3000, imp: 100, clk: 4 }])
    const dup = await addManualRows(admin, rid(), {
      accountId: acc,
      rows: [
        { day: d2, amountWon: 1 },
        { day: d2, amountWon: 1 },
      ],
    })
    expect(dup).toMatchObject({
      ok: false,
      errors: [{ field: "key", code: "duplicate", row: 1 }],
    })
    expect(
      (await addManualRows(admin, rid(), { accountId: acc, rows: [] })).ok,
    ).toBe(false)
    expect(await actions()).toEqual({ "file.rows": 1, "source.connect": 1 })
  })
})

describe("알림 쌓기 · 설정 · 읽음(결정 8-4 ① · T-65 · E35)", () => {
  it("T-65 같은 키는 한 줄 · 받는 곳마다 보낼 줄 하나 · 되돌린 트랜잭션의 알림은 없음", async () => {
    const key = await createInbox("a")
    expect(
      (await setWebhook(admin, rid(), { url: `${MOCK}/mock/inbox/${key}` })).ok,
    ).toBe(true)
    const n = {
      kind: /** @type {const} */ ("job_failed_final"),
      idemKey: "t65",
      subject: {},
      title: "t",
      body: "b",
    }
    const ids = await Promise.all([
      db.$transaction((tx) => notify(tx, n)),
      other.$transaction((tx) => notify(tx, n)),
    ])
    expect(ids.filter(Boolean)).toHaveLength(1)
    await expect(
      db.$transaction(async (tx) => {
        await notify(tx, { ...n, idemKey: "t65-rollback" })
        throw new Error("되돌림")
      }),
    ).rejects.toThrow("되돌림")
    expect(await notes()).toEqual({ job_failed_final: 1 })
    expect(await count("SELECT count(*)::int AS n FROM webhook_delivery")).toBe(
      1,
    )
  })

  it("설정: 이상 감지 지표 · 5-500% · 시각 0-23 · 모르는 종류는 칸 오류 · 0건", async () => {
    for (const input of [
      { kind: "anomaly", enabled: true, params: { metric: "views", pct: 30 } },
      { kind: "anomaly", enabled: true, params: { metric: "sales", pct: 4 } },
      { kind: "report_daily", enabled: true, params: { hour: 24 } },
      { kind: "nope", enabled: true },
      { kind: "job_failed_final", enabled: "yes" },
      { kind: "job_failed_final", enabled: true, params: { x: 1 } },
    ])
      expect(
        (await setNotifyRule(admin, rid(), input)).ok,
        JSON.stringify(input),
      ).toBe(false)
    expect(await actions()).toEqual({})
    await setNotifyRule(admin, rid(), {
      kind: "anomaly",
      enabled: true,
      params: { metric: "roas", pct: 50 },
    })
    // 켜고 끄기만 바꾸는 종류는 매개변수를 지우지 않음
    await setNotifyRule(admin, rid(), {
      kind: "job_failed_final",
      enabled: false,
    })
    expect(
      await q(
        URL_A,
        "SELECT kind::text, enabled, params FROM notification_rule ORDER BY kind::text",
      ),
    ).toEqual([
      { kind: "anomaly", enabled: true, params: { metric: "roas", pct: 50 } },
      { kind: "job_failed_final", enabled: false, params: {} },
      { kind: "recon_mismatch", enabled: true, params: {} },
      { kind: "report_daily", enabled: false, params: { hour: 7 } },
      { kind: "report_weekly", enabled: false, params: { hour: 7 } },
      { kind: "source_auto_paused", enabled: true, params: {} },
    ])
  })

  it("웹훅 주소는 우리 모의 수신함 꼴 · 이 고객사 키만(서버 쪽 요청 위조 막기) · null이면 끔", async () => {
    const key = await createInbox("a")
    for (const url of [
      "http://169.254.169.254/latest/meta-data",
      `http://evil.test/mock/inbox/${key}`,
      `${MOCK}/mock/inbox/b-${key.slice(2)}`,
      `${MOCK}/mock/inbox/${key}?x=1`,
      `${MOCK}/mock/inbox/${key}/x`,
      12,
    ])
      expect((await setWebhook(admin, rid(), { url })).ok, String(url)).toBe(
        false,
      )
    expect(await actions()).toEqual({})
    await setWebhook(admin, rid(), { url: `${MOCK}/mock/inbox/${key}` })
    await setWebhook(admin, rid(), { url: null })
    expect(await q(URL_A, "SELECT enabled FROM webhook_endpoint")).toEqual([
      { enabled: false },
    ])
    expect(await actions()).toEqual({ "notify.webhook": 2 })
  })

  it("읽음은 사람마다 · 다시 읽어도 세지 않음 · ID 꼴 검사", async () => {
    await db.$transaction(async (tx) => {
      for (const k of ["r1", "r2"])
        await notify(tx, {
          kind: "job_failed_final",
          idemKey: k,
          subject: {},
          title: k,
          body: k,
        })
    })
    const ids = (
      await q(URL_A, "SELECT id::text FROM notification ORDER BY id")
    ).map((r) => r.id)
    expect(await readNotifications(viewer, { ids: [ids[0]] })).toEqual({
      ok: true,
      data: { read: 1 },
    })
    expect(await readNotifications(viewer, { all: true })).toEqual({
      ok: true,
      data: { read: 1 },
    })
    expect(await readNotifications(admin, { all: true })).toEqual({
      ok: true,
      data: { read: 2 },
    })
    expect((await readNotifications(admin, { ids: ["1; drop"] })).ok).toBe(
      false,
    )
    expect((await readNotifications(admin, { ids: [] })).ok).toBe(false)
  })

  it("SC-8.1 알림함 — 최근 50개 · 종류 갈래 · 15개씩 · 안 읽음은 사람마다 · 누르면 가는 곳", async () => {
    await cleanRest()
    for (const kind of ["anomaly", "report_daily", "report_weekly"])
      await setNotifyRule(admin, rid(), {
        kind,
        enabled: true,
        params: kind === "anomaly" ? { metric: "sales", pct: 30 } : { hour: 7 },
      })
    const JOB = "0b9d3c1e-6a2f-4e7b-9c1d-2f3a4b5c6d7e"
    const ACC = "7f1e2d3c-4b5a-4968-8776-5a4b3c2d1e0f"
    const SUBJECT = {
      job_failed_final: { job: JOB, account: ACC, error_type: "auth" },
      source_auto_paused: { account: ACC, job: JOB },
      anomaly: { metric: "sales", brand: "b1", day: "2026-12-17", change: -42 },
      report_daily: { from: "2026-12-17", to: "2026-12-17" },
      report_weekly: { from: "2026-12-08", to: "2026-12-14" },
    }
    const KINDS = /** @type {const} */ ([
      "job_failed_final",
      "source_auto_paused",
      "anomaly",
      "report_daily",
      "report_weekly",
    ])
    // 55개 — 종류를 돌아가며(가장 새것 50개에 종류마다 10개)
    await db.$transaction(async (tx) => {
      for (let i = 0; i < 55; i++)
        await notify(tx, {
          kind: KINDS[i % 5],
          idemKey: `sc81-${i}`,
          subject: SUBJECT[KINDS[i % 5]],
          title: `t${i}`,
          body: `b${i}`,
        })
    })
    const all = await listNotes(admin, { filter: "all", shown: 15 })
    expect([all.rows.length, all.total, all.all, all.unread]).toEqual([
      15, 50, 55, 50,
    ])
    expect(all.rows.map((r) => r.title).slice(0, 3)).toEqual([
      "t54",
      "t53",
      "t52",
    ])
    expect(
      Object.fromEntries(all.rows.slice(0, 5).map((r) => [r.kind, r.href])),
    ).toEqual({
      report_weekly: "/?from=2026-12-08&to=2026-12-14",
      report_daily: "/?from=2026-12-17&to=2026-12-17",
      anomaly: "/?from=2026-12-17&to=2026-12-17&brand=b1",
      source_auto_paused: `/connections/${ACC}`,
      job_failed_final: `/collect?job=${JOB}`,
    })
    const by = async (/** @type {any} */ filter, shown = 50) => {
      const p = await listNotes(admin, { filter, shown })
      return [p.rows.length, p.total]
    }
    expect(await by("fail")).toEqual([20, 20])
    expect(await by("anomaly")).toEqual([10, 10])
    expect(await by("report", 15)).toEqual([15, 20])
    expect(await by("all", 50)).toEqual([50, 50])
    // 읽음은 내 것만 · 안 읽음 갈래 · 셸 수
    expect(await unreadCount(admin)).toBe(50)
    await readNotifications(admin, { ids: [all.rows[0].id, all.rows[1].id] })
    expect(await unreadCount(admin)).toBe(48)
    expect(await unreadCount(viewer)).toBe(50)
    expect(await by("unread")).toEqual([48, 48])
    const after = await listNotes(admin, { filter: "all", shown: 15 })
    expect(after.rows.slice(0, 3).map((r) => r.unread)).toEqual([
      false,
      false,
      true,
    ])
    // 모두 읽음 → 0 · 갈래 「안 읽음」은 빈 목록(전체 수는 그대로)
    await readNotifications(admin, { all: true })
    expect(await unreadCount(admin)).toBe(0)
    const none = await listNotes(admin, { filter: "unread", shown: 15 })
    expect([none.rows.length, none.total, none.all, none.unread]).toEqual([
      0, 0, 55, 0,
    ])
  })

  it("SC-8 알림 본문 뒤 안내는 대상의 지금 상태로 고름 · 옛 글(해요체)도 따름(R-347)", async () => {
    await cleanRest()
    await q(URL_A, "DELETE FROM notification")
    const acc = await accountId(URL_A, "b1", "mall-p")
    const [{ id: JOB }] = await q(
      URL_A,
      `INSERT INTO collect_job (account_id, kind, dedupe_key, window_from, window_to, status, created_at)
       VALUES ($1, 'manual', 'r347', now() - interval '1 day', now(), 'failed_final', now()) RETURNING id::text`,
      [acc],
    )
    const cases = await q(
      URL_A,
      `INSERT INTO recon_case (case_key, status) VALUES ('r347-1', 'missing'), ('r347-2', 'amount_diff')
       RETURNING id::text`,
    )
    const ids = cases.map((/** @type {{ id: string }} */ r) => r.id)
    try {
      await db.$transaction(async (tx) => {
        await notify(tx, {
          kind: "job_failed_final",
          idemKey: "r347-job",
          subject: { job: JOB, account: acc, error_type: "auth_invalid" },
          title: "t-job",
          // 합니다체로 바꾸기 전에 쌓인 글(공개 DB에 남은 꼴)
          body: "오류 유형 auth_invalid · 시도 1번. 수집 기록에서 다시 돌리거나 확인함을 누르세요.",
        })
        await notify(tx, {
          kind: "source_auto_paused",
          idemKey: "r347-paused",
          subject: { account: acc, job: JOB },
          title: "t-paused",
          body: "3번 잇달아 끝내 실패해 수집을 멈췄습니다(기준 3번). 연결 설정에서 다시 켜십시오.",
        })
        await notify(tx, {
          kind: "recon_mismatch",
          idemKey: "r347-recon",
          subject: { caseIds: ids },
          title: "t-recon",
          body: "새로 불일치가 된 입금 대조 건 2건 · 차액 합 1,000원. 입금 대조에서 확인하십시오.",
        })
      })
      const N = COPY.screens.notes.now
      const bodies = async () =>
        Object.fromEntries(
          (await listNotes(admin, { filter: "all", shown: 15 })).rows.map(
            (r) => [r.title, r.body],
          ),
        )
      await q(
        URL_A,
        "UPDATE source_account SET paused_at = now() WHERE id = $1",
        [acc],
      )
      expect(await bodies()).toEqual({
        "t-job": `오류 유형 auth_invalid · 시도 1번. ${N.jobOpen}`,
        "t-paused": `3번 잇달아 끝내 실패해 수집을 멈췄습니다(기준 3번). ${N.pausedOpen}`,
        "t-recon": `새로 불일치가 된 입금 대조 건 2건 · 차액 합 1,000원. ${N.reconOpen(2, 2)}`,
      })
      // 확인함 → 다시 돌려 끝남 · 다시 켬 · 한 건 처리 → 모두 처리
      await q(
        URL_A,
        "UPDATE collect_job SET acked_at = now(), acked_by = 'demo-a' WHERE id = $1::uuid",
        [JOB],
      )
      await q(
        URL_A,
        "UPDATE source_account SET paused_at = NULL WHERE id = $1",
        [acc],
      )
      await q(
        URL_A,
        "UPDATE recon_case SET resolved_at = now(), resolved_by = 'demo-a', resolve_reason = 'other' WHERE id = $1::uuid",
        [ids[0]],
      )
      let b = await bodies()
      expect([
        b["t-job"].endsWith(N.jobAcked),
        b["t-paused"].endsWith(N.pausedResumed),
        b["t-recon"],
      ]).toEqual([
        true,
        true,
        `새로 불일치가 된 입금 대조 건 2건 · 차액 합 1,000원. ${N.reconOpen(1, 2)}`,
      ])
      await q(
        URL_A,
        "UPDATE collect_job SET status = 'done' WHERE id = $1::uuid",
        [JOB],
      )
      await q(
        URL_A,
        "UPDATE recon_case SET status = 'matched' WHERE id = $1::uuid",
        [ids[1]],
      )
      b = await bodies()
      expect([b["t-job"], b["t-recon"]]).toEqual([
        `오류 유형 auth_invalid · 시도 1번. ${N.jobDone}`,
        `새로 불일치가 된 입금 대조 건 2건 · 차액 합 1,000원. ${N.reconDone}`,
      ])
      // 화면에 「…세요」 · 지난 안내가 남지 않음
      expect(
        Object.values(b).some((t) => /세요\.?$|누르십시오\.$/.test(t)),
      ).toBe(false)
    } finally {
      await q(URL_A, "DELETE FROM notification")
      await q(URL_A, "DELETE FROM recon_case WHERE case_key LIKE 'r347-%'")
      await q(
        URL_A,
        "UPDATE source_account SET paused_at = NULL WHERE id = $1",
        [acc],
      )
    }
  })

  it("SC-8 설정 읽기 — 기본값 · 웹훅 · 보내지 못한 수(켠 받는 곳만)", async () => {
    await cleanRest()
    expect(await notifySettings(admin)).toEqual({
      failure: true,
      autoPaused: true,
      recon: true,
      anomaly: { enabled: false, metric: "sales", pct: 30 },
      daily: { enabled: false, hour: 7 },
      weekly: { enabled: false, hour: 7 },
      webhook: null,
      pending: 0,
      failed: 0,
    })
    const url = `${MOCK}/mock/inbox/${await createInbox("a")}`
    await setWebhook(admin, rid(), { url })
    await db.$transaction(async (tx) => {
      for (const k of ["p1", "p2", "f1"])
        await notify(tx, {
          kind: "job_failed_final",
          idemKey: k,
          subject: {},
          title: k,
          body: k,
        })
    })
    await q(
      URL_A,
      "UPDATE webhook_delivery d SET status = 'failed' FROM notification n WHERE n.id = d.notification_id AND n.idem_key = 'f1'",
    )
    expect(await notifySettings(admin)).toMatchObject({
      webhook: { url, enabled: true },
      pending: 2,
      failed: 1,
    })
    await setWebhook(admin, rid(), { url: null })
    expect(await notifySettings(admin)).toMatchObject({
      webhook: { url, enabled: false },
      pending: 0,
      failed: 0,
    })
  })

  it("SC-8 한꺼번에 저장 — 바뀐 것만 기록 · 칸 오류는 칸 이름으로 · 거절은 변경 0", async () => {
    await cleanRest()
    const base = {
      failure: true,
      autoPaused: true,
      anomaly: { enabled: false, metric: "sales", pct: 30 },
      daily: { enabled: false, hour: 7 },
      weekly: { enabled: false, hour: 7 },
      webhook: { enabled: false, url: "" },
    }
    expect(await saveNotifySettings(admin, rid(), base)).toEqual({
      ok: true,
      data: { changed: 0 },
    })
    expect(await actions()).toEqual({})
    const rules = () =>
      q(
        URL_A,
        "SELECT kind::text, enabled, params FROM notification_rule ORDER BY kind::text",
      )
    const before = await rules()
    const key = await createInbox("a")
    const url = `${MOCK}/mock/inbox/${key}`
    /** @type {[unknown, string[]][]} */
    const bad = [
      [{ ...base, anomaly: { ...base.anomaly, pct: 4 } }, ["anomaly.pct"]],
      [{ ...base, anomaly: { ...base.anomaly, pct: 501 } }, ["anomaly.pct"]],
      [{ ...base, anomaly: { ...base.anomaly, pct: 30.5 } }, ["anomaly.pct"]],
      [
        { ...base, anomaly: { ...base.anomaly, metric: "orders" } },
        ["anomaly.metric"],
      ],
      [{ ...base, daily: { enabled: true, hour: 24 } }, ["daily.hour"]],
      [{ ...base, weekly: { enabled: true, hour: -1 } }, ["weekly.hour"]],
      [{ ...base, failure: "yes" }, ["failure"]],
      [{ ...base, recon: "no" }, ["recon"]],
      [{ ...base, webhook: { enabled: true, url: "" } }, ["webhook.url"]],
      [
        {
          ...base,
          webhook: { enabled: true, url: "https://example.com/hook" },
        },
        ["webhook.url"],
      ],
      [
        {
          ...base,
          webhook: {
            enabled: true,
            url: `${MOCK}/mock/inbox/b-${key.slice(2)}`,
          },
        },
        ["webhook.url"],
      ],
      [
        {
          ...base,
          anomaly: { enabled: true, metric: "x", pct: 0 },
          daily: { enabled: true, hour: 99 },
        },
        ["anomaly.metric", "anomaly.pct", "daily.hour"],
      ],
      [null, ["failure", "autoPaused", "anomaly.enabled"]],
    ]
    for (const [input, fields] of bad) {
      const r = await saveNotifySettings(admin, rid(), input)
      expect(r.ok, JSON.stringify(input)).toBe(false)
      const got = /** @type {any} */ (r).errors.map(
        (/** @type {any} */ e) => e.field,
      )
      for (const f of fields) expect(got, JSON.stringify(input)).toContain(f)
    }
    expect(await rules()).toEqual(before)
    expect(await actions()).toEqual({})
    // 둘을 바꾸고 웹훅을 켬 → 규칙 둘 · 웹훅 하나
    const next = {
      ...base,
      anomaly: { enabled: true, metric: "roas", pct: 50 },
      daily: { enabled: true, hour: 9 },
      webhook: { enabled: true, url },
    }
    expect(await saveNotifySettings(admin, rid(), next)).toEqual({
      ok: true,
      data: { changed: 3 },
    })
    expect(await actions()).toEqual({ "notify.rule": 2, "notify.webhook": 1 })
    expect(await notifySettings(admin)).toMatchObject({
      anomaly: { enabled: true, metric: "roas", pct: 50 },
      daily: { enabled: true, hour: 9 },
      weekly: { enabled: false, hour: 7 },
      webhook: { url, enabled: true },
    })
    // 같은 값을 다시 → 기록 없음 · 웹훅만 끄면 주소는 남김
    expect(await saveNotifySettings(admin, rid(), next)).toEqual({
      ok: true,
      data: { changed: 0 },
    })
    expect(
      await saveNotifySettings(admin, rid(), {
        ...next,
        webhook: { enabled: false, url },
      }),
    ).toEqual({ ok: true, data: { changed: 1 } })
    expect(await actions()).toEqual({ "notify.rule": 2, "notify.webhook": 2 })
    expect(await q(URL_A, "SELECT url, enabled FROM webhook_endpoint")).toEqual(
      [{ url, enabled: false }],
    )
    const logged = await q(
      URL_A,
      "SELECT detail FROM operator_action WHERE kind = 'notify.rule' ORDER BY id",
    )
    expect(logged.map((r) => r.detail)).toEqual([
      {
        kind: "anomaly",
        enabled: true,
        params: { metric: "roas", pct: 50 },
      },
      { kind: "report_daily", enabled: true, params: { hour: 9 } },
    ])
    // 입금 안 맞음(뒤 순서 13): 넣으면 그 규칙만 바뀌고 · 빼면(옛 입력) 그대로
    const last = { ...next, webhook: { enabled: false, url } }
    expect(
      await saveNotifySettings(admin, rid(), { ...last, recon: false }),
    ).toEqual({ ok: true, data: { changed: 1 } })
    expect((await notifySettings(admin)).recon).toBe(false)
    expect(await saveNotifySettings(admin, rid(), last)).toEqual({
      ok: true,
      data: { changed: 0 },
    })
    expect((await notifySettings(admin)).recon).toBe(false)
    expect(
      await saveNotifySettings(admin, rid(), { ...last, recon: true }),
    ).toEqual({ ok: true, data: { changed: 1 } })
  })
})

describe("이상 감지 · 정기 보고(REQ-28 · T-60 · REQ-23 · T-55)", () => {
  /** 어제 · 앞 7일 집계 줄(b1 모의몰 P) */
  async function seedTotals(
    /** @type {number} */ now,
    /** @type {number} */ yesterday,
  ) {
    const acc = await accountId(URL_A, "b1", "mall-p")
    const day = addDays(kstDay(now), -1)
    for (let k = 0; k <= 7; k++)
      await q(
        URL_A,
        "INSERT INTO daily_total (account_id, business_day, amount_won, item_count) VALUES ($1, $2, $3, 1)",
        [acc, addDays(day, -k), k === 0 ? yesterday : 100000],
      )
    return day
  }

  it("T-60 어제가 앞 7일 평균보다 기준 넘게 바뀌면 브랜드마다 한 줄 · 두 번 돌아도 한 줄 · 끄면 0", async () => {
    const now = Date.now()
    const day = await seedTotals(now, 200000)
    expect(await detectAnomaly(db, now)).toBe(0) // 기본은 꺼짐
    await setNotifyRule(admin, rid(), {
      kind: "anomaly",
      enabled: true,
      params: { metric: "sales", pct: 30 },
    })
    expect(await detectAnomaly(db, now)).toBe(1)
    expect(await detectAnomaly(db, now)).toBe(0)
    const n = await q(
      URL_A,
      "SELECT idem_key, title, subject FROM notification",
    )
    expect(n).toHaveLength(1)
    expect(n[0].idem_key).toBe(`anomaly:sales:b1:${day}`)
    expect(n[0].subject).toMatchObject({
      metric: "sales",
      brand: "b1",
      change: 100,
    })
    expect(n[0].title).toContain("급증 100%")
  })

  it("기준 안 · 앞 7일에 빈 날이 있으면 견주지 않음", async () => {
    const now = Date.now()
    await setNotifyRule(admin, rid(), {
      kind: "anomaly",
      enabled: true,
      params: { metric: "sales", pct: 30 },
    })
    const day = await seedTotals(now, 120000)
    expect(await detectAnomaly(db, now)).toBe(0)
    await q(
      URL_A,
      "UPDATE daily_total SET amount_won = 10 WHERE business_day = $1",
      [day],
    )
    await q(URL_A, "DELETE FROM daily_total WHERE business_day = $1", [
      addDays(day, -4),
    ])
    expect(await detectAnomaly(db, now)).toBe(0)
  })

  it("T-55 정한 시각 뒤 첫 실행에 한 번 · 주간은 월요일 · 시각 전이면 0 · 예약 실행에서만", async () => {
    const monday9 = Date.parse("2026-12-21T00:00:00Z") // 한국 월요일 09:00
    for (const kind of ["report_daily", "report_weekly"])
      await setNotifyRule(admin, rid(), {
        kind,
        enabled: true,
        params: { hour: 7 },
      })
    expect(await makeReports(db, Date.parse("2026-12-20T21:00:00Z"))).toBe(0) // 06:00
    const manual = await afterRun(db, { kind: "manual", now: monday9 })
    expect(manual.reports).toBe(0)
    const cron = await afterRun(db, { kind: "cron", now: monday9 })
    expect(cron.reports).toBe(2)
    expect(await makeReports(db, monday9 + 3600_000)).toBe(0)
    expect(
      (
        await q(URL_A, "SELECT idem_key FROM notification ORDER BY idem_key")
      ).map((r) => r.idem_key),
    ).toEqual(["report_daily:2026-12-20", "report_weekly:2026-W51"])
    // 화요일: 일간만
    expect(await makeReports(db, monday9 + 86400_000)).toBe(1)
  })

  it("ISO 주", () => {
    expect(isoWeek("2026-01-01")).toBe("2026-W01")
    expect(isoWeek("2027-01-01")).toBe("2026-W53")
    expect(isoWeek("2026-12-20")).toBe("2026-W51")
    expect(isoWeek("2026-12-21")).toBe("2026-W52")
  })
})

describe("웹훅 보내기 · 모의 수신함(E35)", () => {
  /** 모의 서버 대신 수신함 처리기를 바로 부르는 fetch */
  const toInbox = /** @type {typeof fetch} */ (
    async (url, init) => {
      const key = String(url).split("/mock/inbox/")[1]
      return receive(new Request(String(url), init), key)
    }
  )

  async function pending() {
    const key = await createInbox("a")
    await setWebhook(admin, rid(), { url: `${MOCK}/mock/inbox/${key}` })
    await db.$transaction((tx) =>
      notify(tx, {
        kind: "job_failed_final",
        idemKey: "wh-1",
        subject: { job: "x" },
        title: "제목",
        body: "본문",
      }),
    )
    return key
  }

  it("보내면 sent · 수신함에 한 줄 · 다시 보내도(같은 Idempotency-Key) 한 줄", async () => {
    const key = await pending()
    expect(
      await deliverWebhooks(db, { baseUrl: MOCK, fetchImpl: toInbox }),
    ).toEqual({
      tried: 1,
      sent: 1,
    })
    expect(
      await deliverWebhooks(db, { baseUrl: MOCK, fetchImpl: toInbox }),
    ).toEqual({
      tried: 0,
      sent: 0,
    })
    const again = await receive(
      new Request(`${MOCK}/mock/inbox/${key}`, {
        method: "POST",
        headers: {
          "Idempotency-Key": "wh-1",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          kind: "k",
          title: "t",
          body: "b",
          subject: {},
          created_at: "x",
        }),
      }),
      key,
    )
    expect(again.status).toBe(200)
    const box = await q(URL_A, "SELECT idem_key, body FROM mock.inbox")
    expect(box).toHaveLength(1)
    expect(box[0]).toMatchObject({
      idem_key: "wh-1",
      body: { kind: "job_failed_final", title: "제목" },
    })
  })

  it(`실패는 다음 실행에 다시 · ${WEBHOOK_MAX_ATTEMPTS}번이면 failed · 오류 유형만 남김`, async () => {
    await pending()
    const down = /** @type {typeof fetch} */ (
      async () => new Response("", { status: 503 })
    )
    for (let k = 1; k <= WEBHOOK_MAX_ATTEMPTS; k++) {
      await deliverWebhooks(db, { baseUrl: MOCK, fetchImpl: down })
      const d = (
        await q(
          URL_A,
          "SELECT status::text, attempts, last_error FROM webhook_delivery",
        )
      )[0]
      expect(d).toEqual({
        status: k < WEBHOOK_MAX_ATTEMPTS ? "pending" : "failed",
        attempts: k,
        last_error: "http_503",
      })
    }
    expect(
      (await deliverWebhooks(db, { baseUrl: MOCK, fetchImpl: toInbox })).tried,
    ).toBe(0)
  })

  it("수신함: 모르는 키 404 · Idempotency-Key 없음 400 · 꼴 400 · 너무 큼 413 · 쿠키 · 인증 머리는 남기지 않음", async () => {
    const key = await createInbox("a")
    const post = (
      /** @type {Record<string, string>} */ headers,
      /** @type {string} */ body,
      k = key,
    ) =>
      receive(
        new Request(`${MOCK}/mock/inbox/${k}`, {
          method: "POST",
          headers,
          body,
        }),
        k,
      )
    const good = JSON.stringify({
      kind: "k",
      title: "t",
      body: "b",
      subject: {},
      created_at: "x",
    })
    expect(
      (await post({ "Idempotency-Key": "1" }, good, `a-${"x".repeat(22)}`))
        .status,
    ).toBe(404)
    expect((await post({}, good)).status).toBe(400)
    expect((await post({ "Idempotency-Key": "1" }, "{}")).status).toBe(400)
    expect(
      (await post({ "Idempotency-Key": "1" }, "x".repeat(64_001))).status,
    ).toBe(413)
    const r = await post(
      {
        "Idempotency-Key": "1",
        Cookie: "sid=1",
        Authorization: "Bearer s",
        "X-Kind": "k",
      },
      good,
    )
    expect(r.status).toBe(201)
    const h = (await q(URL_A, "SELECT headers FROM mock.inbox"))[0].headers
    expect(h).toMatchObject({ "x-kind": "k", "idempotency-key": "1" })
    expect(h).not.toHaveProperty("cookie")
    expect(h).not.toHaveProperty("authorization")
  })
})
