// SC-3 수집 로그의 읽기(lib/data/runs · checks) · 「빠졌을 수 있음」 확인함(lib/ops/runs ackGap) · 내려받기 표(lib/export/runs)
// — 실제 PostgreSQL. 먼저 순서 8의 8-D(plan a8-plan.md) · 명세 docs/spec/screens.md SC-3
// - 실행 줄 = 「깨웠다」 하나 + 그 작업들의 합 · 상태(도는 중 · 재시도 대기 · 정상 · 일부만 성공 · 끝내 실패 · 취소됨)
// - 사람 행동 줄은 계기 「사람 행동」으로 모아 보인다 · 확인함을 누른 줄은 머리 경고 수에서 빠진다(결정 8-1 ①)
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import {
  claim,
  enqueue,
  fail,
  finish,
  writePage,
} from "../../lib/collect/queue.mjs"
import { kstDay } from "../../lib/collect/time.mjs"
import { listChecks } from "../../lib/data/checks"
import {
  collectAlerts,
  listRuns,
  nextSchedule,
  runFilterOf,
  todayHours,
} from "../../lib/data/runs"
import { runsTable } from "../../lib/export/runs"
import { ackGap, ackJob, cancelRun, collectNow } from "../../lib/ops/runs"
import { pauseSource } from "../../lib/ops/sources"
import {
  accountId,
  fakeRow,
  newDb,
  q,
  resetQueue,
  resetSettings,
  windowAgo,
} from "../collect-kit.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const db = newDb(URL_A, "sss-runs-main")
const admin = { db, operatorId: "demo-a", tenant: "a" }
const ctx = (/** @type {string} */ w) => ({
  tenant: "a",
  requestId: `runs-${w}`,
  workerId: w,
})
let seq = 0
const rid = () => `runs-r-${++seq}`
const ALL = runFilterOf({})

beforeAll(() => {
  Object.assign(process.env, env)
})
afterAll(async () => {
  await resetQueue(URL_A)
  await resetSettings(URL_A)
  await db.$disconnect()
})
beforeEach(async () => {
  await resetQueue(URL_A)
  await resetSettings(URL_A)
})

/** 계정들로 작업을 넣고 「깨웠다」 ID를 돌려줌 */
async function put(
  /** @type {string[]} */ accs,
  kind = /** @type {"manual" | "cron" | "recollect"} */ ("manual"),
) {
  const r = await enqueue(db, {
    kind,
    requestId: rid(),
    operatorId: kind === "cron" ? undefined : "demo-a",
    accountIds: accs,
    window: windowAgo(3, 1),
  })
  return r.triggerId
}
const page = (
  /** @type {string[]} */ ids,
  amount = 1000,
  /** @type {Record<string, unknown> | undefined} */ gap = undefined,
) => ({
  rows: ids.map((x) => fakeRow(x, amount)),
  cursorBefore: {},
  cursorAfter: {},
  notes: [],
  ...(gap ? { gap } : {}),
})

async function takeAll() {
  const out = []
  for (;;) {
    const j = await claim(db, ctx("w1"))
    if (!j) return out
    out.push(j)
  }
}

describe("실행 목록(listRuns)", () => {
  it("실행 줄은 작업의 합 · 상태는 작업 상태로: 정상 · 일부만 성공 · 끝내 실패 · 도는 중", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    const c = await accountId(URL_A, "b1", "mall-c")
    // 정상: 둘 다 끝
    const ok = await put([p, c], "cron")
    for (const j of await takeAll()) {
      await writePage(db, ctx("w1"), j, page([`${j.id}-a`, `${j.id}-b`]))
      await finish(db, ctx("w1"), j, {})
    }
    // 일부만 성공: 하나 끝 · 하나 끝내 실패
    const partial = await put([p, c])
    const [a, b] = await takeAll()
    await finish(db, ctx("w1"), a, {})
    await fail(db, ctx("w1"), b, { type: "auth_invalid", final: true })
    // 끝내 실패: 하나뿐이고 실패
    const failed = await put([p])
    const [f] = await takeAll()
    await fail(db, ctx("w1"), f, { type: "http_5xx", final: true })
    // 도는 중: 기다림
    const running = await put([c], "recollect")

    const r = await listRuns(admin, ALL)
    const byId = Object.fromEntries(
      r.rows.filter((x) => x.type === "run").map((x) => [x.id, x]),
    )
    expect(byId[ok]).toMatchObject({
      trigger: "cron",
      who: null,
      jobs: 2,
      fetched: 4,
      inserted: 4,
      state: "ok",
      open: 0,
    })
    expect(byId[partial]).toMatchObject({ trigger: "manual", state: "partial" })
    expect(byId[failed]).toMatchObject({ state: "fail", jobs: 1 })
    expect(byId[running]).toMatchObject({
      trigger: "recollect",
      state: "running",
      open: 1,
    })
    expect(typeof byId[partial].who).toBe("string")
    // 최근 것부터
    expect(r.rows.filter((x) => x.type === "run").map((x) => x.id)).toEqual([
      running,
      failed,
      partial,
      ok,
    ])
  })

  it("거르기: 계기 · 상태 · ID 앞부분 — 주소 값이 틀리면 전체", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    const cron = await put([p], "cron")
    const [j] = await takeAll()
    await finish(db, ctx("w1"), j, {})
    const manual = await put([p])
    const ids = async (/** @type {Record<string, string>} */ sp) =>
      (await listRuns(admin, runFilterOf(sp))).rows.map((x) => x.id)
    expect(await ids({ trigger: "cron" })).toEqual([cron])
    expect(await ids({ status: "running" })).toEqual([manual])
    expect(await ids({ status: "ok" })).toEqual([cron])
    expect(await ids({ q: manual.slice(0, 8) })).toEqual([manual])
    expect(await ids({ q: manual.slice(0, 8).toUpperCase() })).toEqual([manual])
    expect(await ids({ trigger: "nope", status: "bad" })).toEqual([
      manual,
      cron,
    ])
    expect(runFilterOf({ page: "-3", q: " x " })).toEqual({
      page: 1,
      trigger: "all",
      status: "all",
      q: "x",
    })
  })

  it("취소: 기다리던 것만이면 취소됨 · 사람 행동 줄(실행 취소 · 연결 멈춤)이 「사람 행동」으로 모임", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    // 쓰기 층의 지금 수집 — 행동 기록 collect.now가 남는다(사람 행동 줄로 겹쳐 보이면 안 됨)
    const now = await collectNow(admin, rid())
    if (!now.ok) throw new Error("거절")
    const t = now.data.triggerId
    const c = await cancelRun(admin, rid(), { triggerId: t })
    expect(c.ok).toBe(true)
    await pauseSource(admin, rid(), { accountId: p })
    const r = await listRuns(admin, ALL)
    expect(r.rows.find((x) => x.id === t)).toMatchObject({
      state: "cancelled",
      open: 0,
    })
    const acts = (await listRuns(admin, runFilterOf({ trigger: "action" })))
      .rows
    expect(acts.map((x) => x.type === "action" && x.kind)).toEqual([
      "source.pause",
      "run.cancel",
    ])
    expect(acts[0]).toMatchObject({ target: "모의몰 P · 브랜드 A1" })
    // 지금 수집을 넣은 기록(collect.*)은 실행 줄의 계기 — 사람 행동 줄로 겹쳐 보이지 않음
    expect(
      acts.some((x) => x.type === "action" && x.kind.startsWith("collect.")),
    ).toBe(false)
  })

  it("쪽 넘김: 20줄 · 끝을 넘는 쪽 번호는 마지막 쪽", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    // 같은 예약 칸의 cron은 한 벌로 합쳐진다(T-01) — 지금 수집으로 23번(끝낸 뒤 넣어야 「이미 수집 중」이 아님)
    for (let i = 0; i < 23; i++) {
      await put([p])
      await q(
        URL_A,
        "UPDATE collect_job SET status = 'done', finished_at = clock_timestamp()",
      )
    }
    const one = await listRuns(admin, ALL)
    expect(one.rows).toHaveLength(20)
    expect(one.total).toBe(23)
    const last = await listRuns(admin, runFilterOf({ page: "9" }))
    expect(last.page).toBe(2)
    expect(last.rows).toHaveLength(3)
  })
})

describe("머리 경고 · 오늘 실행 · 다음 예약", () => {
  it("끝내 실패 · 확인 필요 수는 확인함을 누른 것을 빼고 셈 · 멈춘 연결 수", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    const o = await accountId(URL_A, "b1", "mall-o")
    await put([p, o])
    const [a, b] = await takeAll()
    const jp = a.account_id === p ? a : b
    const jo = a.account_id === p ? b : a
    await fail(db, ctx("w1"), jp, { type: "auth_invalid", final: true })
    await writePage(
      db,
      ctx("w1"),
      jo,
      page(["x"], 1000, {
        from: "2026-12-09",
        to: "2026-12-17",
        first_total: 4,
        last_total: 3,
      }),
    )
    await finish(db, ctx("w1"), jo, {})
    await pauseSource(admin, rid(), { accountId: o })

    const before = await collectAlerts(admin)
    expect(before.failed).toEqual({
      count: 1,
      where: "모의몰 P · 브랜드 A1",
      error: "auth_invalid",
    })
    expect(before.paused).toBe(1)
    expect(before.unchecked).toBe(1)
    expect(before.sources.length).toBeGreaterThan(0)

    await ackJob(admin, rid(), { jobId: jp.id })
    const checks = await listChecks(admin, 1)
    const gap = checks.rows.find((r) => r.kind === "gap")
    if (!gap) throw new Error("빠짐 줄 없음")
    expect(gap.acked).toBeNull()
    const g = await ackGap(admin, rid(), { eventId: gap.id.slice(4) })
    expect(g.ok).toBe(true)

    const after = await collectAlerts(admin)
    expect(after.failed.count).toBe(0)
    expect(after.unchecked).toBe(0)
    const again = (await listChecks(admin, 1)).rows.find(
      (r) => r.kind === "gap",
    )
    expect(again?.acked?.by).toBeTruthy()
  })

  it("오늘 실행: 두 시간 칸 12개 · 색은 그 칸의 가장 나쁜 결과", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    await put([p])
    const [j] = await takeAll()
    await fail(db, ctx("w1"), j, { type: "http_5xx", final: true })
    await put([p])
    const h = await todayHours(admin)
    expect(h).toHaveLength(12)
    const used = h.filter((x) => x.jobs > 0)
    expect(used.reduce((n, x) => n + x.jobs, 0)).toBe(2)
    expect(used.some((x) => x.tone === "danger")).toBe(true)
  })

  it("다음 예약: 한국 06시 · 18시 가운데 지금 다음", () => {
    const at = (/** @type {string} */ s) => Date.parse(s)
    expect(nextSchedule(at("2026-12-18T20:59:00Z"))).toBe(
      "2026-12-18T21:00:00.000Z",
    )
    expect(nextSchedule(at("2026-12-18T21:00:00Z"))).toBe(
      "2026-12-19T09:00:00.000Z",
    )
    expect(nextSchedule(at("2026-12-19T09:30:00Z"))).toBe(
      "2026-12-19T21:00:00.000Z",
    )
  })
})

describe("확인함 — 빠졌을 수 있음 줄(ackGap)", () => {
  it("두 번: 두 번째는 already · 기록 한 줄 · 모르는 사건 · 빠짐이 아닌 사건은 NOT_FOUND", async () => {
    const p = await accountId(URL_A, "b1", "mall-o")
    await put([p])
    const [j] = await takeAll()
    await writePage(
      db,
      ctx("w1"),
      j,
      page(["y"], 1000, { from: "2026-12-01", to: "2026-12-02" }),
    )
    const ev = await q(
      URL_A,
      "SELECT id::text, type::text FROM job_event WHERE job_id = $1 ORDER BY id",
      [j.id],
    )
    const gap = ev.find((e) => e.type === "possible_gap")
    const other = ev.find((e) => e.type !== "possible_gap")
    const a = await ackGap(admin, rid(), { eventId: gap.id })
    const b = await ackGap(admin, rid(), { eventId: gap.id })
    if (!a.ok || !b.ok) throw new Error("거절")
    expect(b.data).toEqual({ ...a.data, already: true })
    const acts = await q(
      URL_A,
      "SELECT kind, detail FROM operator_action WHERE kind = 'check.ack'",
    )
    expect(acts).toEqual([{ kind: "check.ack", detail: { eventId: gap.id } }])
    expect(await ackGap(admin, rid(), { eventId: other.id })).toEqual({
      ok: false,
      code: "NOT_FOUND",
    })
    expect(await ackGap(admin, rid(), { eventId: "x1" })).toEqual({
      ok: false,
      code: "NOT_FOUND",
    })
  })
})

describe("내려받기 표(runsTable · 결정 8-5 ①)", () => {
  it("실행 요약 · 작업마다 한 줄 — 화면과 같은 거르기 · 기간 밖은 뺌", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    const c = await accountId(URL_A, "b1", "mall-c")
    const t = await put([p, c], "cron")
    for (const j of await takeAll()) await finish(db, ctx("w1"), j, {})
    await pauseSource(admin, rid(), { accountId: p })
    const today = kstDay(Date.now())
    const range = { from: today, to: today }
    const filter = ALL // 쪽 번호는 내려받기에서 쓰지 않음
    const sum = await runsTable(admin, filter, range, false)
    expect(sum.headers[0]).toBe("시작(UTC)")
    expect(sum.rows.map((r) => r[1])).toContain(t)
    expect(sum.rows.some((r) => r[2] === "사람 행동")).toBe(true)
    const jobs = await runsTable(admin, filter, range, true)
    expect(jobs.rows).toHaveLength(2)
    expect(jobs.rows.every((r) => r[0] === t && r[6] === "끝")).toBe(true)
    const old = await runsTable(
      admin,
      filter,
      { from: "2020-01-01", to: "2020-01-02" },
      false,
    )
    expect(old.rows).toEqual([])
  })
})
