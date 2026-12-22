// SC-12 운영 지표의 읽기(lib/data/metrics) · 실패 링크가 여는 실행 목록 거르기(lib/data/runs source · failed · from · to)
// — 실제 PostgreSQL. 뒤 순서 14-C(plan a14-plan.md) · 명세 docs/spec/data-model.md 「운영 지표」 · T-100 · T-101
// 작업은 시각을 정해 SQL로 직접 심고, 기대값은 SQL이 아니라 이 파일의 JS로 따로 센다(percentile_cont와 같은 선형 보간)
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest"
import { FAULT_SOURCES } from "../../lib/faults/catalog.mjs"
import { failRate, readMetrics } from "../../lib/data/metrics"
import { listRuns, RUN_FILTER_ALL } from "../../lib/data/runs"
import { accountId, newDb, q, resetQueue } from "../collect-kit.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const URL_B = env.DATABASE_URL_B
const db = newDb(URL_A, "sss-metrics")
const s = { db }

afterAll(async () => {
  await resetQueue(URL_A)
  await resetQueue(URL_B)
  await db.$disconnect()
})
beforeEach(async () => {
  await resetQueue(URL_A)
  await resetQueue(URL_B)
})

let seq = 0
/** 한국 시각 「YYYY-MM-DD HH:MM:SS」 → Date */
const kst = (/** @type {string} */ t) =>
  new Date(`${t.replace(" ", "T")}+09:00`)

/** 실행 하나(받은 시각) */
async function run(/** @type {string} */ url, /** @type {Date} */ at) {
  const [r] = await q(
    url,
    "INSERT INTO trigger_log (request_id, kind, received_at, enqueued) VALUES ($1, 'manual', $2, 1) RETURNING id::text",
    [`metrics-${++seq}`, at],
  )
  return r.id
}

/**
 * 작업 하나 — sec: 걸린 시간(초 · null이면 가져가기 전에 끝남)
 * @param {string} url
 * @param {{ trigger: string | null, account: string, status: string, kind?: string, at: Date, sec?: number | null, fetched?: number }} o
 */
async function job(url, o) {
  const started = o.sec === null || o.sec === undefined ? null : o.at
  const finished = ["done", "failed_final", "cancelled"].includes(o.status)
    ? new Date(o.at.getTime() + (o.sec ?? 1) * 1000)
    : null
  await q(
    url,
    `INSERT INTO collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to, status,
       fetched, created_at, started_at, finished_at)
     VALUES ($1, $2, $3::job_kind, $4, $5, $5, $6::job_status, $7, $8, $9, $10)`,
    [
      o.account,
      o.trigger,
      o.kind ?? "cron", // 예약 — 「지금 수집」은 계정마다 도는 것 하나(부분 고유)라 여럿을 심을 수 없음
      `metrics-${++seq}`,
      o.at,
      o.status,
      o.fetched ?? 0,
      new Date(o.at.getTime() + seq), // 만든 차례를 넣은 차례로
      started,
      finished,
    ],
  )
}

/** percentile_cont(p) — 오름차순 값에서 선형 보간(PostgreSQL 문서의 정의) */
function cont(/** @type {number[]} */ xs, /** @type {number} */ p) {
  if (!xs.length) return null
  const v = [...xs].sort((a, b) => a - b)
  const pos = p * (v.length - 1)
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return Math.round((v[lo] + (v[hi] - v[lo]) * (pos - lo)) * 10) / 10
}

const RANGE = {
  range: /** @type {const} */ ("custom"),
  from: "2026-12-16",
  to: "2026-12-22",
  rejected: false,
}

describe("운영 지표 = 따로 센 값(T-100)", () => {
  it("끝난 작업만 · 취소 · 파일 · 손 입력 · 끝나지 않은 작업은 뺌 · 곳별 · 합계 · 다른 고객사 0", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    const m = await accountId(URL_A, "b2", "ad-m")
    const at = kst("2026-12-20 06:00:00")
    const t = await run(URL_A, at)
    /** @type {{ src: string, status: string, sec: number | null, fetched: number, kind?: string }[]} */
    const plan = [
      { src: "mall-p", status: "done", sec: 10, fetched: 5 },
      { src: "mall-p", status: "done", sec: 25, fetched: 6 },
      { src: "mall-p", status: "done", sec: 30, fetched: 7 },
      { src: "mall-p", status: "failed_final", sec: 40, fetched: 1 },
      { src: "mall-p", status: "cancelled", sec: 50, fetched: 9 },
      { src: "mall-p", status: "done", sec: 60, fetched: 9, kind: "file" },
      { src: "ad-m", status: "failed_final", sec: null, fetched: 0 },
      { src: "mall-p", status: "retry_wait", sec: 5, fetched: 3 },
      { src: "mall-p", status: "queued", sec: null, fetched: 0 },
    ]
    for (const x of plan)
      await job(URL_A, {
        trigger: t,
        account: x.src === "mall-p" ? p : m,
        status: x.status,
        sec: x.sec,
        fetched: x.fetched,
        kind: x.kind,
        at,
      })
    // 다른 고객사(B)에 같은 꼴 — A의 숫자에 들지 않음
    const tb = await run(URL_B, at)
    await job(URL_B, {
      trigger: tb,
      account: await accountId(URL_B, "b1", "mall-p"),
      status: "failed_final",
      sec: 99,
      fetched: 50,
      at,
    })

    // 따로 셈: 끝(done) · 끝내 실패(failed_final)만 · 파일 줄 뺌
    const counted = plan.filter(
      (x) => ["done", "failed_final"].includes(x.status) && x.kind !== "file",
    )
    const secs = (/** @type {typeof plan} */ xs) =>
      xs.flatMap((x) => (x.sec === null ? [] : [x.sec]))
    const cell = (/** @type {typeof plan} */ xs) => ({
      jobs: xs.length,
      failed: xs.filter((x) => x.status === "failed_final").length,
      fetched: xs.reduce((n, x) => n + x.fetched, 0),
      p50: cont(secs(xs), 0.5),
      p95: cont(secs(xs), 0.95),
    })

    const got = await readMetrics(s, RANGE)
    expect(got.total).toEqual(cell(counted))
    expect(got.total).toEqual({
      jobs: 5,
      failed: 2,
      fetched: 19,
      p50: 27.5,
      p95: 38.5,
    })
    expect(failRate(got.total)).toBe(40)
    expect(got.unfinished).toBe(2)
    // 곳별: API 곳 열하나 · 화면 순서 · 작업 없는 곳은 0 · null
    expect(got.sources.map((x) => x.code)).toEqual(
      FAULT_SOURCES.map((x) => x.code),
    )
    const by = Object.fromEntries(got.sources.map((x) => [x.code, x]))
    expect(by["mall-p"]).toMatchObject(
      cell(counted.filter((x) => x.src === "mall-p")),
    )
    expect(by["ad-m"]).toMatchObject({
      jobs: 1,
      failed: 1,
      p50: null,
      p95: null,
    })
    expect(by["mall-c"]).toMatchObject({
      jobs: 0,
      failed: 0,
      fetched: 0,
      p50: null,
      last: null,
      lastAt: null,
    })
    expect(failRate(by["mall-c"])).toBeNull()
    // 마지막 상태 = 그 곳의 가장 최근 작업(한 계정뿐 — 넣은 차례 마지막 = 기다림)
    expect(by["mall-p"].last).toBe("running")
    expect(by["mall-p"].lastAt).toBe(at.toISOString())
    expect(by["ad-m"].last).toBe("failed")
    // 날별: 기간의 모든 날 · 작업은 실행을 받은 날에만
    expect(got.days.map((d) => d.day)).toEqual([
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
      "2026-12-21",
      "2026-12-22",
    ])
    for (const d of got.days)
      expect(d.jobs, d.day).toBe(d.day === "2026-12-20" ? 5 : 0)
  })
})

describe("곳의 마지막 상태 = SC-2 채널 · 매체 표와 같은 규칙", () => {
  it("계정마다 가장 최근 작업 → 곳은 가장 나쁜 것 · 지난 실패는 남지 않음 · 취소는 정상 · 기간과 상관없음", async () => {
    const c1 = await accountId(URL_A, "b1", "mall-c")
    const c2 = await accountId(URL_A, "b2", "mall-c")
    const o1 = await accountId(URL_A, "b1", "mall-o")
    const l1 = await accountId(URL_A, "b1", "mall-l")
    const early = kst("2026-12-01 06:00:00")
    const later = kst("2026-12-02 06:00:00")
    // C: b1은 실패 뒤 성공 · b2는 마지막이 끝내 실패 → 끝내 실패(가장 나쁜 계정)
    await job(URL_A, {
      trigger: await run(URL_A, early),
      account: c1,
      status: "failed_final",
      sec: 1,
      at: early,
    })
    await job(URL_A, {
      trigger: await run(URL_A, later),
      account: c1,
      status: "done",
      sec: 1,
      at: later,
    })
    await job(URL_A, {
      trigger: await run(URL_A, early),
      account: c2,
      status: "failed_final",
      sec: 1,
      at: early,
    })
    // O: 실패 뒤 성공 → 정상(지난 실패는 남지 않음)
    await job(URL_A, {
      trigger: await run(URL_A, early),
      account: o1,
      status: "failed_final",
      sec: 1,
      at: early,
    })
    await job(URL_A, {
      trigger: await run(URL_A, later),
      account: o1,
      status: "done",
      sec: 1,
      at: later,
    })
    // L: 마지막이 사람 취소 → 정상
    await job(URL_A, {
      trigger: await run(URL_A, early),
      account: l1,
      status: "cancelled",
      sec: 1,
      at: early,
    })
    const got = await readMetrics(s, RANGE) // 12-16 – 12-22 — 위 작업은 모두 기간 밖
    const by = Object.fromEntries(got.sources.map((x) => [x.code, x]))
    expect(by["mall-c"]).toMatchObject({
      last: "failed",
      lastAt: later.toISOString(),
      jobs: 0,
    })
    expect(by["mall-o"]).toMatchObject({
      last: "ok",
      lastAt: later.toISOString(),
    })
    expect(by["mall-l"]).toMatchObject({
      last: "ok",
      lastAt: early.toISOString(),
    })
    expect(got.total.jobs).toBe(0)
  })
})

describe("한국 날짜 경계 · 기간(T-101)", () => {
  it("실행을 받은 한국 날짜로 듦 — 자정 직전 받고 다음 날 끝난 작업은 앞날 · 자정에 받은 작업은 그날 · 기간 밖은 뺌", async () => {
    const p = await accountId(URL_A, "b1", "mall-p")
    const late = kst("2026-12-19 23:59:59")
    const midnight = kst("2026-12-20 00:00:00")
    const before = kst("2026-12-15 23:59:59")
    // 23:59:59에 받고 2시간 뒤 끝내 실패(다음 날 끝남)
    await job(URL_A, {
      trigger: await run(URL_A, late),
      account: p,
      status: "failed_final",
      sec: 7200,
      at: late,
    })
    await job(URL_A, {
      trigger: await run(URL_A, midnight),
      account: p,
      status: "done",
      sec: 3,
      at: midnight,
    })
    await job(URL_A, {
      trigger: await run(URL_A, before),
      account: p,
      status: "done",
      sec: 3,
      at: before,
    })
    // 실행 없이 만든 작업은 만든 시각으로
    await job(URL_A, {
      trigger: null,
      account: p,
      status: "done",
      sec: 3,
      at: kst("2026-12-21 00:00:01"),
    })
    const got = await readMetrics(s, RANGE)
    const day = Object.fromEntries(got.days.map((d) => [d.day, d]))
    expect(day["2026-12-19"]).toMatchObject({ jobs: 1, failed: 1, p50: 7200 })
    expect(day["2026-12-20"]).toMatchObject({ jobs: 1, failed: 0 })
    expect(day["2026-12-21"]).toMatchObject({ jobs: 1 })
    expect(got.total.jobs).toBe(3) // 12-15는 기간 밖
    const one = await readMetrics(s, {
      ...RANGE,
      from: "2026-12-20",
      to: "2026-12-20",
    })
    expect(one.days).toHaveLength(1)
    expect(one.total).toMatchObject({ jobs: 1, failed: 0 })
  })
})

describe("실패 링크가 여는 실행 목록(source · failed · from · to)", () => {
  it("그 곳의 끝내 실패 작업이 든 실행만 · 사람 행동 줄 뺌 · 그 실행들의 끝내 실패 작업 수 = 지표의 n", async () => {
    const p1 = await accountId(URL_A, "b1", "mall-p")
    const p2 = await accountId(URL_A, "b2", "mall-p")
    const c1 = await accountId(URL_A, "b1", "mall-c")
    const at = kst("2026-12-21 18:00:00")
    // 실행 1: P 두 브랜드 모두 끝내 실패 · 실행 2: P 끝 · C 끝내 실패 · 실행 3: P 끝내 실패(기간 밖)
    const r1 = await run(URL_A, at)
    await job(URL_A, {
      trigger: r1,
      account: p1,
      status: "failed_final",
      sec: 9,
      at,
    })
    await job(URL_A, {
      trigger: r1,
      account: p2,
      status: "failed_final",
      sec: 9,
      at,
    })
    const r2 = await run(URL_A, at)
    await job(URL_A, { trigger: r2, account: p1, status: "done", sec: 9, at })
    await job(URL_A, {
      trigger: r2,
      account: c1,
      status: "failed_final",
      sec: 9,
      at,
    })
    const old = kst("2026-12-01 06:00:00")
    const r3 = await run(URL_A, old)
    await job(URL_A, {
      trigger: r3,
      account: p1,
      status: "failed_final",
      sec: 9,
      at: old,
    })
    // 사람 행동 줄 하나(거르기가 걸리면 빠져야 함)
    await q(
      URL_A,
      "INSERT INTO operator_action (request_id, operator_id, kind, detail, occurred_at) VALUES ($1, 'demo-a', 'source.pause', $2, $3)",
      [`metrics-act-${++seq}`, { source: "mall-p" }, at],
    )
    const today = "2026-12-22"
    const filter = {
      ...RUN_FILTER_ALL,
      source: "mall-p",
      failed: true,
      from: RANGE.from,
      to: today,
    }
    const runs = await listRuns(s, filter)
    expect(runs.rows.map((r) => r.id)).toEqual([r1])
    const m = await readMetrics(s, RANGE)
    const pSrc = m.sources.find((x) => x.code === "mall-p")
    const [{ n }] = await q(
      URL_A,
      `SELECT count(*)::int AS n FROM collect_job j JOIN source_account a ON a.id = j.account_id
       WHERE j.trigger_id = ANY($1::uuid[]) AND a.source_code = 'mall-p' AND j.status = 'failed_final'`,
      [runs.rows.map((r) => r.id)],
    )
    expect(n).toBe(pSrc?.failed)
    expect(n).toBe(2)
    // 곳만: P 작업이 든 실행 둘(기간 안) · 실패만: 실패가 든 실행 둘 · 거르기 없음: 사람 행동 줄도 보임
    expect(
      (await listRuns(s, { ...filter, failed: false })).rows.map((r) => r.id),
    ).toEqual(expect.arrayContaining([r1, r2]))
    expect((await listRuns(s, { ...filter, failed: false })).total).toBe(2)
    expect(
      (await listRuns(s, { ...filter, source: "" })).rows
        .map((r) => r.id)
        .sort(),
    ).toEqual([r1, r2].sort())
    const all = await listRuns(s, RUN_FILTER_ALL)
    expect(all.rows.some((r) => r.type === "action")).toBe(true)
    expect(all.rows.filter((r) => r.type === "run")).toHaveLength(3)
  })
})
