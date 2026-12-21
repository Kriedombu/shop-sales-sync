// SC-3 수집 로그의 읽기(lib/data/runs · checks) · 「빠졌을 수 있음」 확인함(lib/ops/runs ackGap) · 내려받기 표(lib/export/runs)
// — 실제 PostgreSQL. 먼저 순서 8의 8-D(plan a8-plan.md) · 명세 docs/spec/screens.md SC-3
// - 실행 줄 = 「깨웠다」 하나 + 그 작업들의 합 · 상태(도는 중 · 재시도 대기 · 정상 · 일부만 성공 · 끝내 실패 · 취소됨)
// - 사람 행동 줄은 계기 「사람 행동」으로 모아 보인다 · 확인함을 누른 줄은 머리 경고 수에서 빠진다(결정 8-1 ①)
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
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
import { kstDay, kstStart } from "../../lib/collect/time.mjs"
import { historyFilterOf, listHistory } from "../../lib/data/connections"
import { listChecks } from "../../lib/data/checks"
import {
  collectAlerts,
  listRuns,
  nextSchedule,
  runFilterOf,
  todayHours,
} from "../../lib/data/runs"
import {
  eventFilterOf,
  getJobDetail,
  listEvents,
  stepsOf,
} from "../../lib/data/job"
import { eventsTable, runsTable } from "../../lib/export/runs"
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

const ROOT = join(import.meta.dirname, "../..")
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
      jobId: jp.id,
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

  it("T-67 보인 다음 예정 시각 = 예약 설정(api.md 「예약」 cron · 배포 설정이 있으면 그것도)의 다음 시각", () => {
    const api = readFileSync(join(ROOT, "docs/spec/api.md"), "utf8")
    const row = api.split("\n").find((l) => l.startsWith("| 예약 |"))
    if (!row) throw new Error("api.md 「예약」 줄 없음")
    const crons = [...row.matchAll(/`([^`]+)`/g)].map((m) => m[1])
    expect(crons.length).toBeGreaterThan(0)
    // 배포 설정 파일이 생기면 같은 식이어야 함(N6 — 어느 예약 도구를 쓸지는 확인용 배포에서 정함)
    const vercel = join(ROOT, "vercel.json")
    if (existsSync(vercel)) {
      const v = JSON.parse(readFileSync(vercel, "utf8"))
      expect(
        (v.crons ?? [])
          .filter((/** @type {{ path: string }} */ c) =>
            c.path.startsWith("/api/cron/collect"),
          )
          .map((/** @type {{ schedule: string }} */ c) => c.schedule)
          .sort(),
      ).toEqual([...crons].sort())
    }
    /** 날마다 도는 「분 시 * * *」 식만(UTC) — 다른 꼴이면 이 시험부터 고친다 */
    const slots = crons.map((c) => {
      const m = /^(\d+) (\d+) \* \* \*$/.exec(c)
      if (!m) throw new Error(`날마다 도는 식이 아님: ${c}`)
      return { min: Number(m[1]), hour: Number(m[2]) }
    })
    /** 독립 계산: 각 식의 「지금 다음」 가운데 가장 이른 것 */
    const expected = (/** @type {number} */ now) => {
      const d = new Date(now)
      const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
      return new Date(
        Math.min(
          ...slots.map(({ min, hour }) => {
            const t = day + hour * 3600_000 + min * 60_000
            return t > now ? t : t + 86400_000
          }),
        ),
      ).toISOString()
    }
    const nows = []
    let x = 20261220
    for (let i = 0; i < 400; i++) {
      x = (x * 1103515245 + 12345) % 2147483648
      nows.push(Date.parse("2026-01-01T00:00:00Z") + (x % (730 * 86400)) * 1000)
    }
    for (const { min, hour } of slots) {
      const t =
        Date.parse("2026-12-20T00:00:00Z") + hour * 3600_000 + min * 60_000
      nows.push(t - 1, t, t + 1)
    }
    for (const now of nows)
      expect(nextSchedule(now), new Date(now).toISOString()).toBe(expected(now))
  })

  it("T-71 오늘 실행 띠: 칸 수 · 칸마다 작업 수 · 색 = 그 칸 작업들의 상태 가운데 가장 나쁜 것", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    const o = await accountId(URL_A, "b1", "mall-o")
    const now = Date.now()
    const day0 = kstStart(kstDay(now))
    // 칸(시) · 상태 — 같은 칸에 여럿을 두어 「가장 나쁜 것」을 본다
    const plan = /** @type {const} */ ([
      [0, "done"],
      [1, "done"],
      [2, "running"],
      [3, "done"],
      [4, "retry_wait"],
      [5, "running"],
      [8, "cancelled"],
      [10, "failed_final"],
      [11, "retry_wait"],
      [11, "done"],
      [16, "queued"],
      [23, "done"],
    ])
    // 「지금 수집」은 계정마다 도는 것 하나(부분 고유 인덱스)라 여럿이 함께 돌 수 있는 기간 다시 수집으로 넣는다
    /** @type {string[]} */
    const ids = []
    for (const [i, [hour]] of plan.entries()) {
      const r = await enqueue(db, {
        kind: "recollect",
        requestId: rid(),
        operatorId: "demo-a",
        accountIds: [i % 2 ? p : o],
        window: windowAgo(3, 1),
      })
      expect(r.jobIds).toHaveLength(1)
      ids.push(r.jobIds[0])
      await q(
        URL_A,
        "UPDATE collect_job SET created_at = $2, status = 'done' WHERE id = $1::uuid",
        [r.jobIds[0], new Date(day0 + hour * 3600_000 + 60_000)],
      )
    }
    // 어제 만든 작업은 띠에 없음
    await put([p])
    await q(
      URL_A,
      "UPDATE collect_job SET created_at = $1, status = 'failed_final' WHERE id <> ALL($2::uuid[])",
      [new Date(day0 - 60_000), ids],
    )
    for (const [i, [, status]] of plan.entries())
      await q(
        URL_A,
        "UPDATE collect_job SET status = $2::job_status WHERE id = $1::uuid",
        [ids[i], status],
      )
    // 실행 목록(작업 상태)에서 따로 셈
    const rank = {
      failed_final: 4,
      retry_wait: 3,
      cancelled: 3,
      running: 2,
      queued: 2,
      done: 1,
    }
    const toneOf = ["", "success", "accent", "warning", "danger"]
    const rows = await q(
      URL_A,
      "SELECT status::text AS status, created_at FROM collect_job WHERE created_at >= $1",
      [new Date(day0)],
    )
    const want = Array.from({ length: 12 }, (_, i) => {
      const cell = rows.filter((r) => {
        const h = new Date(
          new Date(r.created_at).getTime() + 9 * 3600_000,
        ).getUTCHours()
        return Math.floor(h / 2) === i
      })
      const worst = Math.max(
        0,
        ...cell.map((r) => rank[/** @type {keyof typeof rank} */ (r.status)]),
      )
      return {
        hour: String(i * 2).padStart(2, "0"),
        jobs: cell.length,
        tone: worst ? toneOf[worst] : null,
      }
    })
    expect(want.reduce((n, c) => n + c.jobs, 0)).toBe(plan.length)
    expect(await todayHours(admin, now)).toEqual(want)
    // 실행 목록에 보이는 실행 수 = 띠의 작업 수 합(작업 하나씩 넣었으므로 실행 하나에 작업 하나)
    const runs = (await listRuns(admin, ALL)).rows.filter(
      (r) => r.type === "run",
    )
    expect(runs.length).toBe(plan.length + 1)
  })

  it("T-77 소요 시간 = 끝 − 시작(실행: 받은 때 → 마지막 작업이 끝난 때 · 연결 기록: 작업 시작 → 끝)", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    const o = await accountId(URL_A, "b1", "mall-o")
    const tid = await put([p, o])
    const at = Date.parse("2026-12-19T01:00:00Z")
    await q(
      URL_A,
      "UPDATE trigger_log SET received_at = $2 WHERE id = $1::uuid",
      [tid, new Date(at)],
    )
    const jobs = await q(
      URL_A,
      "SELECT id::text, account_id::text AS acc FROM collect_job WHERE trigger_id = $1::uuid",
      [tid],
    )
    // 작업 둘: 하나는 3분 12초 뒤 · 하나는 1시간 4분 5.6초 뒤에 끝남
    const ends = { [p]: 192_000, [o]: 3_845_600 }
    for (const j of jobs)
      await q(
        URL_A,
        "UPDATE collect_job SET status = 'done', started_at = $2, finished_at = $3 WHERE id = $1::uuid",
        [j.id, new Date(at + 5_000), new Date(at + ends[j.acc])],
      )
    const run = (await listRuns(admin, ALL)).rows.find((r) => r.id === tid)
    if (!run || run.type !== "run") throw new Error("실행 줄 없음")
    expect(run.tookMs).toBe(3_845_600)
    const h = await listHistory(admin, p, historyFilterOf({}))
    expect(h.rows.map((r) => r.tookMs)).toEqual([192_000 - 5_000])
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

describe("브랜드 없는 은행 계정도 빠지지 않음(뒤 순서 13 · lib/db/brand.mjs)", () => {
  // 2854689 CI: 브랜드와 INNER JOIN한 조회가 모의은행 K 작업을 소리 없이 뺐다(내보내기 20 ≠ 작업 21)
  it("끝내 실패 띠 · 작업 상세 · 같은 실행 작업 · 내려받기 · 확인 목록(줄 = 셈)", async () => {
    const [{ id: k }] = await q(
      URL_A,
      "SELECT id::text FROM source_account WHERE brand_id IS NULL AND source_code = 'bank-k'",
    )
    const p = await accountId(URL_A, "b1", "mall-p")
    const t = await put([k, p])
    const jobs = await takeAll()
    const jk = jobs.find((j) => j.account_id === k)
    const jp = jobs.find((j) => j.account_id === p)
    if (!jk || !jp) throw new Error("작업 없음")
    await writePage(
      db,
      ctx("w1"),
      jk,
      page(["k1"], 1000, {
        from: "2026-12-09",
        to: "2026-12-17",
        first_total: 4,
        last_total: 3,
      }),
    )
    await fail(db, ctx("w1"), jk, { type: "http_5xx", final: true })
    await finish(db, ctx("w1"), jp, {})

    expect((await collectAlerts(admin)).failed).toMatchObject({
      count: 1,
      where: "모의은행 K · 고객사 전체",
      jobId: jk.id,
    })
    const d = await getJobDetail(admin, jk.id)
    expect(d).toMatchObject({ source: "모의은행 K", brand: "고객사 전체" })
    expect(d?.siblings.map((x) => x.id).sort()).toEqual([jk.id, jp.id].sort())
    const today = kstDay(Date.now())
    const rows = (await runsTable(admin, ALL, { from: today, to: today }, true))
      .rows
    expect(rows.filter((r) => r[0] === t)).toHaveLength(2)
    const checks = await listChecks(admin, 1)
    expect(checks.rows).toHaveLength(checks.total)
    expect(
      checks.rows.some((r) => r.where.startsWith("모의은행 K · 고객사 전체")),
    ).toBe(true)
  })
})

describe("작업 상세 · 사건 줄(SC-4 · SC-4.1 · 8-E)", () => {
  it("상세: 페이지별 결과 · 실패 줄 · 같은 실행의 작업 · 단계(받은 뒤 실패는 가져오기에서) · 재개 지점", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    const c = await accountId(URL_A, "b1", "mall-c")
    const t = await put([p, c])
    const jobs = await takeAll()
    const jp = jobs.find((j) => j.account_id === p)
    if (!jp) throw new Error("작업 없음")
    await writePage(db, ctx("w1"), jp, {
      ...page(["a1", "a2"]),
      cursorAfter: { page: 2 },
    })
    await fail(db, ctx("w1"), jp, { type: "http_5xx", final: true })
    const d = await getJobDetail(admin, jp.id)
    if (!d) throw new Error("상세 없음")
    expect(d).toMatchObject({
      id: jp.id,
      triggerId: t,
      status: "failed_final",
      source: "모의몰 P",
      brand: "브랜드 A1",
      pagesDone: 1,
      lastError: "http_5xx",
      cursor: { page: 2 },
      acked: null,
    })
    expect(d.steps.map((x) => x.state)).toEqual(["done", "error", "todo"])
    expect(d.pages).toHaveLength(2)
    expect(d.pages[0]).toMatchObject({
      n: 1,
      fetched: 2,
      inserted: 2,
      error: null,
    })
    expect(d.pages[1]).toMatchObject({ n: 2, error: "http_5xx" })
    expect(d.siblings.map((x) => x.id).sort()).toEqual(
      jobs.map((j) => j.id).sort(),
    )
    // 없는 · 틀린 ID는 null(남의 것인지 알리지 않음 — E14)
    expect(
      await getJobDetail(admin, "00000000-0000-0000-0000-000000000000"),
    ).toBeNull()
    expect(await getJobDetail(admin, "nope")).toBeNull()
  })

  it("단계: 기다림 · 받는 중(인증 · 가져오기) · 끝 · 받기 전 실패는 인증에서", () => {
    const st = (/** @type {any} */ a, /** @type {number} */ n) =>
      stepsOf(a, n).map((x) => x.state)
    expect(st("queued", 0)).toEqual(["todo", "todo", "todo"])
    expect(st("running", 0)).toEqual(["now", "todo", "todo"])
    expect(st("running", 3)).toEqual(["done", "now", "todo"])
    expect(st("done", 3)).toEqual(["done", "done", "done"])
    expect(st("failed_final", 0)).toEqual(["error", "todo", "todo"])
  })

  it("사건 줄: 오래된 것이 위 · 종류 · 오류 유형 · 요청 ID 거르기 · 오류 유형 목록 · 내려받기 표는 추적 칸 아홉 + 내용", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    await put([p])
    const [j] = await takeAll()
    await writePage(db, ctx("w1"), j, page(["e1"]))
    await fail(db, ctx("w1"), j, { type: "http_5xx", final: false })
    const all = await listEvents(admin, j.id, eventFilterOf({}))
    expect(all.rows.map((r) => r.type)).toEqual([
      "claimed",
      "page_done",
      "retry_scheduled",
    ])
    expect(all.rows[0]).toMatchObject({ tenant: "a", jobId: j.id, leaseNo: 1 })
    expect(all.errors).toEqual(["http_5xx"])
    const ids = async (/** @type {Record<string, string>} */ sp) =>
      (await listEvents(admin, j.id, eventFilterOf(sp))).rows.map((r) => r.type)
    expect(await ids({ group: "page" })).toEqual(["claimed", "page_done"])
    expect(await ids({ group: "retry" })).toEqual(["retry_scheduled"])
    expect(await ids({ error: "http_5xx" })).toEqual(["retry_scheduled"])
    expect(await ids({ q: all.rows[1].requestId })).toContain("page_done")
    expect(await ids({ q: "no-such-request" })).toEqual([])
    const { page: _x, ...f } = eventFilterOf({})
    void _x
    const t = await eventsTable(admin, j.id, f)
    expect(t.headers).toHaveLength(10)
    expect(t.rows.map((r) => r[5])).toEqual([
      "가져감",
      "페이지 끝",
      "재시도 예약",
    ])
  })
})
