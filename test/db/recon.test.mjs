// 입금 대조 다시 셈 · 사람 처리 · 알림(뒤 순서 13 · REQ-49 · T-90 · T-91 · T-93 – T-99 · 결정 D-047) — 실제 PostgreSQL
// 수집기가 시험 안 HTTP 모의 서버(lib/mock/router)에서 은행 · 정산서 · 판매 P를 받고, 작업이 끝날 때 다시 셈(lib/collect/run)이 건을 만든다.
// 손으로 셈한 값은 받은 원본(current_version)에서 다시 셈해 견준다 — 모의 데이터는 실행 날짜에 따라 바뀌므로 숫자를 박지 않는다.
// 시험 차례(같은 고객사 상태를 이어 씀): 사고 없음(T-90 · T-93 · T-98) → 줄 · 수수료(T-95) → 정정(T-94) → 은행 사고(T-91) →
// 사람 처리(T-96 · T-97) → 알림(T-99)
import { randomBytes } from "node:crypto"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { enqueue } from "../../lib/collect/queue.mjs"
import { runContext, runTenant } from "../../lib/collect/run.mjs"
import { addDays, kstDay, kstStart } from "../../lib/collect/time.mjs"
import {
  caseIdOf,
  linkCandidates,
  listRecon,
  readCase,
  reconQueryOf,
} from "../../lib/data/recon"
import { reconExportQuery, reconTable } from "../../lib/export/recon"
import { afterRun } from "../../lib/notify/after-run.mjs"
import {
  linkRecon,
  reopenRecon,
  resolveRecon,
  unlinkRecon,
} from "../../lib/recon/actions"
import {
  bankAccounts,
  connectBank,
  issueSecret,
  probeHttp,
  reconnectSource,
  testConnection,
} from "../../lib/ops/sources"
import { RECON_LOCK, recomputeRecon } from "../../lib/recon/recompute.mjs"
import { OPEN_STATUSES } from "../../lib/recon/rules.mjs"
import { runReconChecks } from "../../scripts/deploy/recon-check.mjs"
import {
  accountId,
  newDb,
  q,
  resetQueue,
  resetSettings,
  windowAgo,
  withHeldLock,
} from "../collect-kit.mjs"
import { mockServer } from "../mock-http.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const URL_B = env.DATABASE_URL_B
const db = newDb(URL_A, "sss-recon")
const db2 = newDb(URL_A, "sss-recon-2")
const dbB = newDb(URL_B, "sss-recon-b")
const KEY = randomBytes(18).toString("hex")
const who = { db, operatorId: "demo-a", tenant: "a" }
/**
 * 모의 데이터 첫날(60일 전)부터 오늘 00:00까지 — 정산서 · 입금이 모두 짝을 갖도록 처음부터 받음. 오늘은 빼야 결과가 실행 시각에
 * 따라 바뀌지 않음(오늘 입금은 10 – 16시 · 잡음 거래는 하루 아무 때 늘어남 — 낮에 돌리면 T-93 「다시 받아도 같음」이 깨짐)
 */
const WIN = windowAgo(62, 0)
/** 오늘까지(은행 사고가 오늘 만든 조정 정산서 · 늦은 입금을 받음 — T-91 · T-99) */
const WIN_NOW = windowAgo(62, -1)
const TODAY = kstDay(Date.now())
/** 은행 사고가 만드는 조정 정산서 번호(정산서 P · 오늘 발행 · 켠 차례대로 1부터) */
const PA = (/** @type {number} */ n) =>
  `PA-${TODAY.slice(2).replaceAll("-", "")}-${n}`
const OPEN = /** @type {readonly string[]} */ (OPEN_STATUSES)
/** @type {Awaited<ReturnType<typeof mockServer>>} */
let mock
let seq = 0

beforeAll(async () => {
  Object.assign(process.env, env, { MOCK_ADMIN_KEY: KEY })
  mock = await mockServer()
  // 시험 연결 · 비밀 다시 만들기 · 통장 연결이 부르는 모의 서버(서버 환경 변수 — lib/ops/sources probeHttp · faults mockAdmin)
  process.env.MOCK_BASE_URL = mock.base
  await clean()
}, 60_000)
afterAll(async () => {
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함(파일 순서는 vitest가 정함)
  await clean()
  await mock?.close()
  for (const d of [db, db2, dbB]) await d.$disconnect()
})

async function clean() {
  await resetQueue(URL_A)
  await resetSettings(URL_A)
  await q(URL_A, "DELETE FROM notification WHERE kind = 'recon_mismatch'")
}

/** 사고 손잡이(모의 서버 관리 주소) */
async function fault(/** @type {string} */ source, /** @type {string} */ name) {
  const r = await fetch(`${mock.base}/mock/_admin/faults`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tenant: "a", source, fault: name, on: true }),
  })
  expect(r.status, await r.clone().text()).toBe(200)
}

/** 곳의 계정 ID(브랜드 없는 은행 계정 포함) @param {string[]} sources */
async function accountsOf(sources) {
  const rows = await q(
    URL_A,
    "SELECT id::text AS id FROM source_account WHERE source_code = ANY($1::text[]) ORDER BY source_code, brand_id",
    [sources],
  )
  return rows.map((r) => /** @type {string} */ (r.id))
}
const SETTLE = ["settle-p", "settle-c", "settle-o", "settle-l"]

/**
 * 계정들을 받는다(작업이 끝날 때마다 다시 셈) — 모두 끝(done)이어야 함
 * @param {string[]} ids
 * @param {{ from: Date, to: Date }} [win]
 */
async function collect(ids, win = WIN) {
  const r = await enqueue(db, {
    kind: "manual",
    requestId: `recon-q-${++seq}`,
    accountIds: ids,
    window: win,
  })
  expect(r.jobIds).toHaveLength(ids.length)
  for (let i = 0; i < 10; i++) {
    const out = await runTenant(
      runContext(db, "a", `recon-run-${++seq}`, {
        baseUrl: mock.base,
        sleep: async () => {},
        afterRun: false,
      }),
    )
    expect(out.failed_final + out.retry_wait + out.lost + out.cancelled).toBe(0)
    if (out.waiting === 0) break
  }
  const left = await q(
    URL_A,
    "SELECT count(*)::int AS n FROM collect_job WHERE id = ANY($1::uuid[]) AND status <> 'done'",
    [r.jobIds],
  )
  expect(left[0].n).toBe(0)
}

/**
 * @typedef {{ id: string, case_key: string, status: string, match_kind: string | null, source_code: string | null,
 *   brand_id: string | null, statement_refs: { accountId: string, settleId: string }[], txn_ids: string[],
 *   pay_date: string | null, received_on: string | null, expected_won: number | null, received_won: number | null,
 *   diff_won: number, lines_diff: number | null, fee_diff_won: number | null, computed_at: string,
 *   first_open_at: string | null, notified_at: string | null, resolved_at: string | null, resolve_reason: string | null }} CaseRow
 */
/** @returns {Promise<CaseRow[]>} */
const cases = async () =>
  /** @type {any} */ (
    await q(
      URL_A,
      `SELECT id::text, case_key, status, match_kind, source_code, brand_id, statement_refs, txn_ids,
        pay_date::text, received_on::text, expected_won::float8 AS expected_won, received_won::float8 AS received_won,
        diff_won::float8 AS diff_won, lines_diff, fee_diff_won::float8 AS fee_diff_won, computed_at::text,
        first_open_at::text, notified_at::text, resolved_at::text, resolve_reason
       FROM recon_case ORDER BY case_key`,
    )
  )

/** 받은 정산서(지금 판) */
const statements = async () =>
  /** @type {{ account_id: string, source_code: string, brand_id: string, settle_id: string, pay_date: string,
   *   payout: number, gross: number, fee: number, lines: { order_id: string, amount: number }[] }[]} */ (
    await q(
      URL_A,
      `SELECT a.id::text AS account_id, a.source_code, a.brand_id, cv.external_id AS settle_id,
        cv.business_day::text AS pay_date, cv.amount_won::float8 AS payout,
        (r.metrics->>'gross')::float8 AS gross, (r.metrics->>'fee')::float8 AS fee, r.body->'lines' AS lines
       FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
       JOIN source_account a ON a.id = cv.account_id
       JOIN source s ON s.code = a.source_code AND s.kind = 'settlement'
       ORDER BY a.source_code, a.brand_id, cv.external_id`,
    )
  )

/** 정산서 열쇠 → 그 정산서가 든 건 @param {CaseRow[]} list */
const byStatement = (list) => {
  /** @type {Map<string, CaseRow>} */
  const m = new Map()
  for (const c of list)
    for (const r of c.statement_refs) m.set(`${r.accountId}|${r.settleId}`, c)
  return m
}

/** 정산 번호로 건 찾기(정산 번호는 곳마다 글자가 달라 고객사 안에서 브랜드만 겹침) @param {string} settleId */
async function caseOfSettle(settleId) {
  const list = await cases()
  const c = list.find((x) =>
    x.statement_refs.some((r) => r.settleId === settleId),
  )
  if (!c) throw new Error(`건 없음 ${settleId}`)
  return c
}

/** 다시 셈 결과의 지문(열쇠 · 꼴 · 금액 · 셈한 시각) */
const fingerprint = async () =>
  (await cases()).map((c) =>
    [
      c.case_key,
      c.status,
      c.match_kind,
      c.expected_won,
      c.received_won,
      c.diff_won,
      c.computed_at,
      c.first_open_at,
    ].join("|"),
  )
/** 배포 뒤 확인의 대조 검사(scripts/deploy/recon-check.mjs) — 다시 셈이 만든 건은 늘 초록(위반 주입은 test/db/deploy-recon.test.mjs) */
const deployChecks = async () => {
  const out = await runReconChecks(
    { query: async (sql, params) => ({ rows: await q(URL_A, sql, params) }) },
    new Date(0),
  )
  return Object.fromEntries(
    out
      .filter((r) => r.id !== "recon-cron") // 예약이 넣은 작업은 시험에서 만들지 않음
      .map((r) => [r.id, r.ok ? "ok" : r.detail]),
  )
}
const ALL_OK = {
  "recon-cases": "ok",
  "recon-statement": "ok",
  "recon-txn": "ok",
  "recon-sum": "ok",
}

const eventCount = async () =>
  (await q(URL_A, "SELECT count(*)::int AS n FROM recon_event"))[0].n

describe("입금 대조(뒤 순서 13)", () => {
  it("T-90 · T-98: 사고 없이 처음부터 받으면 안 맞음 0 · 지급된 정산서는 모두 그날 입금과 맞음 · 합계가 맞음", async () => {
    // 판매 P(b1)는 T-95 정산서 줄 견줌의 재료
    await collect([
      ...(await accountsOf(["bank-k", ...SETTLE])),
      await accountId(URL_A, "b1", "mall-p"),
    ])
    const list = await cases()
    const st = await statements()
    expect(st.length).toBeGreaterThan(100)
    expect(list.filter((c) => OPEN.includes(c.status))).toEqual([])
    const of = byStatement(list)
    let paid = 0
    let received = 0
    for (const s of st) {
      const c = of.get(`${s.account_id}|${s.settle_id}`)
      expect(c, s.settle_id).toBeTruthy()
      if (!c) continue
      if (s.pay_date < TODAY) {
        // 모의 은행은 지급 예정일 10 – 16시에 지급액 그대로 보냄(쉬는 날 예정일은 다음 영업일로 이미 밀림)
        expect([c.status, c.match_kind], s.settle_id).toEqual([
          "matched",
          "exact",
        ])
        expect(c.received_on).toBe(s.pay_date)
        expect(c.received_won).toBe(s.payout)
        expect(c.diff_won).toBe(0)
        paid += s.payout
        received += /** @type {number} */ (c.received_won)
      } else expect(c.status, s.settle_id).toBe("waiting") // 오늘 입금은 아직 받지 않음(WIN)
    }
    // T-98: 지급액 합 = 맞은 입금 합 + 안 맞은 차액 합(여기서는 안 맞음 0)
    expect(received).toBe(paid)
    expect(paid).toBeGreaterThan(0)
    // 은행 입금 가운데 정산서 표기 꼴인 것은 모두 건에 듦(잡음 입금은 대조 밖)
    const txnIn = new Set(list.flatMap((c) => c.txn_ids))
    const labeled = await q(
      URL_A,
      `SELECT cv.external_id AS id FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
       JOIN source_account a ON a.id = cv.account_id
       WHERE a.source_code = 'bank-k' AND cv.amount_won > 0 AND r.metrics->>'counterparty' ~ '^[PCOL]정산 S-B[12]$'
         AND cv.business_day < $1::date`,
      [TODAY],
    )
    expect(labeled.length).toBeGreaterThan(50)
    for (const t of labeled) expect(txnIn.has(t.id), t.id).toBe(true)
    expect(await deployChecks()).toEqual(ALL_OK)
  }, 120_000)

  it("T-93: 다시 셈 · 다시 받기 · 동시에 두 번 다시 셈 → 건이 한 벌 · 결과 · 셈한 시각 그대로 · 기록 0", async () => {
    const before = await fingerprint()
    const events = await eventCount()
    const raw = (await q(URL_A, "SELECT count(*)::int AS n FROM raw_record"))[0]
      .n
    expect(await recomputeRecon(db)).toMatchObject({ opened: 0, removed: 0 })
    expect(await fingerprint()).toEqual(before)
    await collect(await accountsOf(["bank-k", ...SETTLE]))
    expect(
      (await q(URL_A, "SELECT count(*)::int AS n FROM raw_record"))[0].n,
    ).toBe(raw)
    expect(await fingerprint()).toEqual(before)
    // 두 연결이 동시에(대조 잠금으로 차례 · E52) — 다른 연결이 대조 잠금을 쥐고 둘 다 막힌 뒤 풂(그냥 겹쳐 부르면 앞이 먼저 끝나 잠금 없이도 통과 · 게이트-38)
    await db.$queryRaw`SELECT 1`
    await db2.$queryRaw`SELECT 1`
    await withHeldLock(
      URL_A,
      {
        sql: "SELECT pg_advisory_xact_lock(hashtext($1))",
        params: [RECON_LOCK],
      },
      2,
      () => Promise.all([recomputeRecon(db), recomputeRecon(db2)]),
    )
    expect(await fingerprint()).toEqual(before)
    expect(await eventCount()).toBe(events)
  }, 120_000)

  it("T-95: 정산서 줄 ↔ 모은 주문 · 설정 수수료율과의 차이가 건에 보임 · 대조 꼴은 그대로", async () => {
    const b1 = (await q(URL_A, "SELECT id FROM brand WHERE id = 'b1'"))[0].id
    const p1 = (await statements()).filter(
      (s) =>
        s.source_code === "settle-p" && s.brand_id === b1 && s.pay_date < TODAY,
    )
    expect(p1.length).toBeGreaterThan(20)
    let of = byStatement(await cases())
    // 판매 P를 모두 받았으므로 줄은 모두 우리 주문과 같음 · 수수료율 설정이 없으면 수수료 차이는 없음(null)
    for (const s of p1) {
      const c = of.get(`${s.account_id}|${s.settle_id}`)
      expect([c?.lines_diff, c?.fee_diff_won], s.settle_id).toEqual([0, null])
    }
    // 우리에게서 주문 하나가 빠지고 · 설정 수수료율이 5%(정산서는 5.5%)
    const target = /** @type {(typeof p1)[number]} */ (
      p1.find((s) => s.lines.length > 0)
    )
    const gone = target.lines[0].order_id
    const mallP = await accountId(URL_A, "b1", "mall-p")
    const del = await q(
      URL_A,
      "DELETE FROM current_version WHERE account_id = $1::uuid AND external_id = $2 RETURNING external_id",
      [mallP, gone],
    )
    expect(del).toHaveLength(1)
    await q(
      URL_A,
      "INSERT INTO cost_rate (kind, target, value, effective_from, created_by) VALUES ('fee_rate', 'mall-p', 5, '2020-01-01', 'demo-a')",
    )
    const statusBefore = (await cases()).map((c) => `${c.case_key}|${c.status}`)
    await recomputeRecon(db)
    const after = await cases()
    expect(after.map((c) => `${c.case_key}|${c.status}`)).toEqual(statusBefore)
    of = byStatement(after)
    for (const s of p1) {
      const c = of.get(`${s.account_id}|${s.settle_id}`)
      const lines = s.settle_id === target.settle_id ? 1 : 0
      // 손으로 셈: 정산서 수수료 − round(판매액 × 5%)
      const fee = s.fee - Math.round((s.gross * 5) / 100)
      expect([c?.lines_diff, c?.fee_diff_won], s.settle_id).toEqual([
        lines,
        fee,
      ])
    }
    // 다른 곳(수수료율 설정 없음)은 그대로 null
    const others = after.filter(
      (c) => c.source_code && c.source_code !== "settle-p",
    )
    expect(others.length).toBeGreaterThan(0)
    for (const c of others) expect(c.fee_diff_won).toBeNull()
    await q(URL_A, "DELETE FROM cost_rate WHERE kind = 'fee_rate'")
    await recomputeRecon(db)
  }, 60_000)

  it("T-94: 정산서 정정(F21) → 받은 입금과 금액 다름 · 처리한 건이 다시 바뀌면 처리를 기록으로 옮기고 다시 열림", async () => {
    const p = await accountsOf(["settle-p"])
    expect(p).toHaveLength(2)
    // 이 시험이 만든 기록만(앞 수집에서 기다림 → 맞음 「closed」 기록이 있을 수 있음)
    const since = (
      await q(URL_A, "SELECT coalesce(max(id), 0)::text AS id FROM recon_event")
    )[0].id
    await fault("settle-p", "statement_revise")
    await collect(p)
    const diff = (await cases()).filter((c) => c.status === "amount_diff")
    // 계정(브랜드)마다 지급된 가장 최근 정산서 하나
    expect(diff.map((c) => c.source_code)).toEqual(["settle-p", "settle-p"])
    for (const c of diff) {
      expect(c.match_kind).toBeNull()
      expect(c.statement_refs).toHaveLength(1)
      expect(c.diff_won).toBe(
        /** @type {number} */ (c.received_won) -
          /** @type {number} */ (c.expected_won),
      )
      expect(c.diff_won).toBeGreaterThan(0) // 공제가 늘어 지급액이 줄었는데 입금은 옛 금액
      expect(c.first_open_at).not.toBeNull()
    }
    const target = diff[0]
    const ok = await resolveRecon(who, "recon-t94-1", {
      caseId: target.id,
      reason: "refund_deduct",
      note: "공제 늘어난 정정 확인",
    })
    expect(ok).toMatchObject({ ok: true })
    // 한 번 더 정정 → 기대 금액이 또 바뀜
    await fault("settle-p", "statement_revise")
    await collect(p)
    const now = /** @type {CaseRow} */ (
      (await cases()).find((c) => c.case_key === target.case_key)
    )
    expect(now.status).toBe("amount_diff")
    expect(now.expected_won).toBeLessThan(
      /** @type {number} */ (target.expected_won),
    )
    expect([now.resolved_at, now.resolve_reason]).toEqual([null, null])
    expect(now.notified_at).toBeNull()
    expect(now.first_open_at).not.toBe(target.first_open_at)
    const ev = await q(
      URL_A,
      "SELECT kind, detail FROM recon_event WHERE case_key = $1 AND id > $2::bigint ORDER BY id",
      [target.case_key, since],
    )
    expect(ev.map((e) => e.kind)).toEqual([
      "opened",
      "resolved",
      "reopened_by_change",
    ])
    expect(ev[2].detail).toMatchObject({
      from: "amount_diff",
      to: "amount_diff",
      reason: "refund_deduct",
    })
  }, 120_000)

  it("T-91: 은행 사고 F15 – F20 → 입금 없음 · 금액 다름 · 묶음 맞음 · 늦은 입금 · 중복 입금 · 표기 바꿈은 입금 없음", async () => {
    for (const f of [
      "deposit_drop",
      "deposit_short",
      "deposit_batch",
      "deposit_late",
      "deposit_double",
      "deposit_relabel",
    ])
      await fault("bank-k", f)
    // 은행을 먼저 받아야(사고가 조정 정산서를 만듦) 정산서 P가 그것을 받는다
    await collect(await accountsOf(["bank-k"]), WIN_NOW)
    await collect(await accountsOf(["settle-p"]), WIN_NOW)
    const st = new Map(
      (await statements())
        .filter((s) => s.settle_id.startsWith("PA-"))
        .map((s) => [s.settle_id, s]),
    )
    expect([...st.keys()].sort()).toEqual([1, 2, 3, 4, 5, 6, 7].map(PA).sort())
    const payout = (/** @type {number} */ n) =>
      /** @type {number} */ (st.get(PA(n))?.payout)
    // F15 입금 빠뜨림: 예정일 + 3영업일이 지남 → 입금 없음 · 차액 = −지급액
    const drop = await caseOfSettle(PA(1))
    expect([drop.status, drop.received_won, drop.diff_won]).toEqual([
      "missing",
      null,
      -payout(1),
    ])
    // F16 금액 다르게: 같은 표기 · 창 안의 입금 하나가 적음
    const short = await caseOfSettle(PA(2))
    expect(short.status).toBe("amount_diff")
    expect(short.diff_won).toBeLessThan(0)
    expect(short.diff_won).toBe(
      /** @type {number} */ (short.received_won) - payout(2),
    )
    // F17 묶어서: 입금 하나 = 정산서 둘의 합
    const batch = await caseOfSettle(PA(3))
    expect([
      batch.status,
      batch.match_kind,
      batch.statement_refs.length,
    ]).toEqual(["matched", "batch", 2])
    expect(batch.statement_refs.map((r) => r.settleId).sort()).toEqual([
      PA(3),
      PA(4),
    ])
    expect(batch.received_won).toBe(payout(3) + payout(4))
    // F18 늦게: 오늘 들어온 입금(+5영업일) → 맞음 · 늦음
    const late = await caseOfSettle(PA(5))
    expect([late.status, late.received_on, late.diff_won]).toEqual([
      "late",
      TODAY,
      0,
    ])
    // F19 두 번: 하나는 맞음 · 하나는 중복 입금(입금 건)
    const dbl = await caseOfSettle(PA(6))
    expect([dbl.status, dbl.match_kind]).toEqual(["matched", "exact"])
    const dup = (await cases()).filter((c) => c.status === "duplicate")
    expect(dup).toHaveLength(1)
    expect(dup[0].case_key).toMatch(/^T:/)
    expect([dup[0].received_won, dup[0].received_on]).toEqual([
      payout(6),
      dbl.received_on,
    ])
    // F20 표기 바꿈: 자동 짝 후보에서 빠짐 → 정산서는 입금 없음 · 그 입금은 대조 밖(건 없음)
    const rel = await caseOfSettle(PA(7))
    expect(rel.status).toBe("missing")
    const relabeled = await relabeledTxn()
    expect((await cases()).some((c) => c.txn_ids.includes(relabeled))).toBe(
      false,
    )
    // 안 맞는 건이 여럿 있어도 배포 뒤 확인의 대조 검사는 초록(건 금액 = 지금 판 · 합계 대사)
    expect(await deployChecks()).toEqual(ALL_OK)
  }, 120_000)

  it("T-98 화면(13-E): 요약 = 건 표를 따로 센 SQL · 탭 수 합 = 전체 · 내보내기 줄 = 화면 표의 모든 쪽 · 한 건 · 후보 · 다른 고객사", async () => {
    const from = addDays(TODAY, -89)
    const all = reconQueryOf({ from, to: TODAY, tab: "all" }, TODAY)
    expect(all.rejected).toBeNull()
    const page = await listRecon({ db }, all)
    const [sql] = await q(
      URL_A,
      `SELECT
        coalesce(sum(expected_won) FILTER (WHERE jsonb_array_length(statement_refs) > 0), 0)::float8 AS expected,
        count(*) FILTER (WHERE jsonb_array_length(statement_refs) > 0)::int AS expected_count,
        coalesce(sum(received_won) FILTER (WHERE status IN ('matched', 'late')), 0)::float8 AS matched,
        count(*) FILTER (WHERE status IN ('matched', 'late'))::int AS matched_count,
        count(*) FILTER (WHERE status = ANY($3::text[]) AND resolved_at IS NULL)::int AS open,
        count(*) FILTER (WHERE status = 'waiting')::int AS waiting,
        coalesce(sum(diff_won) FILTER (WHERE jsonb_array_length(statement_refs) > 0 AND status <> 'waiting'), 0)::float8 AS diff,
        count(*)::int AS n
       FROM recon_case WHERE coalesce(pay_date, received_on) BETWEEN $1::date AND $2::date`,
      [from, TODAY, OPEN],
    )
    expect(page.summary).toEqual({
      expected: sql.expected,
      expectedCount: sql.expected_count,
      matched: sql.matched,
      matchedCount: sql.matched_count,
      open: sql.open,
      waiting: sql.waiting,
      diff: sql.diff,
    })
    expect(page.counts.all).toBe(sql.n)
    expect(
      page.counts.mismatch +
        page.counts.waiting +
        page.counts.matched +
        page.counts.resolved,
    ).toBe(page.counts.all)
    expect(page.counts.mismatch).toBe(sql.open)
    expect(page.lastAt.bank).not.toBeNull()
    expect(page.malls.map((m) => m.code)).toEqual([
      "mall-p",
      "mall-c",
      "mall-o",
      "mall-l",
    ])
    // 정산서 곳마다 마지막으로 받은 시각 — 계정 여럿이면 가장 늦은 것 · 판매 곳 이름과 짝(늦음 띠 staleSources)
    const [last] = await q(
      URL_A,
      `SELECT max(a.watermark->>'last_success_at') AS at FROM source_account a
       WHERE a.source_code = 'settle-o'`,
    )
    expect(page.statementSources.map((x) => x.code)).toEqual([
      "settle-p",
      "settle-c",
      "settle-o",
      "settle-l",
    ])
    expect(page.statementSources[2]).toEqual({
      code: "settle-o",
      name: "정산서 O",
      mallName: "모의몰 O",
      at: last.at,
    })
    // 내보내기 = 화면 표(모든 쪽을 이어 붙인 것) — 탭 「전체」 · 「안 맞음」
    for (const tab of /** @type {const} */ (["all", "mismatch"])) {
      const q0 = reconQueryOf({ from, to: TODAY, tab }, TODAY)
      /** @type {string[]} */
      const ids = []
      for (let n = 1; ; n++) {
        const p = await listRecon({ db }, { ...q0, page: n })
        ids.push(...p.rows.map((r) => r.id))
        if (n >= p.pages) break
      }
      const t = await reconTable({ db }, q0)
      expect(t.rows.map((r) => r[0])).toEqual(ids)
      expect(ids).toHaveLength(page.counts[tab])
    }
    // 내보내기 주소: 기간이 없거나 90일을 넘으면 거절
    const sp = (/** @type {Record<string, string>} */ o) =>
      new URLSearchParams({ format: "csv", ...o })
    expect(reconExportQuery(sp({ status: "all" }), TODAY)).toEqual({
      error: "range",
    })
    expect(
      reconExportQuery(sp({ from: addDays(TODAY, -90), to: TODAY }), TODAY),
    ).toEqual({ error: "range" })
    expect(
      reconExportQuery(sp({ from, to: TODAY, status: "mismatch" }), TODAY),
    ).toMatchObject({ from, to: TODAY, tab: "mismatch" })

    // 한 건(SC-11.1): 금액 다름 — 정산서 · 입금 · 차액 · 기록
    const short = await caseOfSettle(PA(2))
    const c = await readCase({ db }, short.id, TODAY)
    if (!c) throw new Error("건 없음")
    expect(c.statementList.map((x) => x.settleId)).toEqual([PA(2)])
    expect(c.deposits.map((d) => d.txnId)).toEqual(short.txn_ids)
    expect([c.status, c.diff, c.expected]).toEqual([
      "amount_diff",
      short.diff_won,
      short.expected_won,
    ])
    expect(c.events.map((e) => e.kind)).toContain("opened")
    expect(await caseIdOf({ db }, short.case_key)).toBe(short.id)
    // 없는 건 · 다른 고객사의 건은 같은 null(E57)
    expect(
      await readCase({ db }, "00000000-0000-4000-8000-000000000000", TODAY),
    ).toBeNull()
    expect(await readCase({ db: dbB }, short.id, TODAY)).toBeNull()
    // 이어 붙이기 후보(SC-11.3): 입금 없음(표기 바꿈 F20) → 그 입금이 첫 후보(금액 차 0)
    const rel = await caseOfSettle(PA(7))
    const rc = await readCase({ db }, rel.id, TODAY)
    if (!rc) throw new Error("건 없음")
    const cand = await linkCandidates({ db }, rc)
    expect(cand[0]).toMatchObject({ kind: "txn", txnId: await relabeledTxn() })
    expect(cand[0].amount).toBe(rel.expected_won)
  }, 60_000)

  it("T-96: 처리 · 되돌리기 · 이어 붙이기 · 떼기 → 상태가 바뀌고 기록에 남음 · 다시 셈해도 처리 · 짝이 남음", async () => {
    await q(URL_A, "DELETE FROM operator_action WHERE kind LIKE 'recon.%'")
    const short = await caseOfSettle(PA(2))
    expect(
      await resolveRecon(who, "recon-r1", {
        caseId: short.id,
        reason: "fee_adjust",
        note: "  수수료를 더 뗀 것 확인  ",
      }),
    ).toEqual({ ok: true, data: { status: "resolved" } })
    await recomputeRecon(db) // 꼴 · 금액이 그대로면 처리가 남음
    let c = await caseOfSettle(PA(2))
    expect([c.status, c.resolve_reason]).toEqual(["amount_diff", "fee_adjust"])
    expect(c.resolved_at).not.toBeNull()
    expect(await reopenRecon(who, "recon-r2", { caseId: short.id })).toEqual({
      ok: true,
      data: { status: "open" },
    })
    c = await caseOfSettle(PA(2))
    expect([c.resolved_at, c.resolve_reason]).toEqual([null, null])

    // 이어 붙이기: 표기가 바뀐 입금 ↔ 그 정산서
    const txn = await relabeledTxn()
    const rel = await caseOfSettle(PA(7))
    const ref = rel.statement_refs[0]
    const linked = await linkRecon(who, "recon-l1", {
      txnId: txn,
      statementIds: [ref],
    })
    expect(linked).toEqual({ ok: true, data: { caseKey: rel.case_key } })
    c = await caseOfSettle(PA(7))
    expect([c.status, c.match_kind, c.txn_ids, c.diff_won]).toEqual([
      "matched",
      "manual",
      [txn],
      0,
    ])
    await recomputeRecon(db)
    expect((await caseOfSettle(PA(7))).match_kind).toBe("manual")
    // 떼기 → 다시 입금 없음
    expect(await unlinkRecon(who, "recon-u1", { txnId: txn })).toEqual({
      ok: true,
      data: { txnId: txn },
    })
    c = await caseOfSettle(PA(7))
    expect([c.status, c.txn_ids]).toEqual(["missing", []])

    const actions = await q(
      URL_A,
      "SELECT kind, request_id, detail FROM operator_action WHERE kind LIKE 'recon.%' ORDER BY id",
    )
    expect(actions.map((a) => [a.kind, a.request_id])).toEqual([
      ["recon.resolve", "recon-r1"],
      ["recon.reopen", "recon-r2"],
      ["recon.link", "recon-l1"],
      ["recon.unlink", "recon-u1"],
    ])
    expect(actions[0].detail).toMatchObject({
      reason: "fee_adjust",
      note: "수수료를 더 뗀 것 확인",
    })
    const ev = await q(
      URL_A,
      "SELECT kind FROM recon_event WHERE operator_id = 'demo-a' AND case_key = ANY($1::text[]) ORDER BY id",
      [[short.case_key, rel.case_key]],
    )
    expect(ev.map((e) => e.kind)).toEqual([
      "resolved",
      "reopened",
      "linked",
      "unlinked",
    ])
  }, 60_000)

  it("T-97: 잘못된 값 · 이미 처리 · 맞은 건 · 이미 이어진 입금 · 출금 · 없는 것 · 다른 고객사 → 거절 · 변화 0", async () => {
    await q(URL_A, "DELETE FROM operator_action WHERE kind LIKE 'recon.%'")
    const short = await caseOfSettle(PA(2))
    const matched = await caseOfSettle(PA(6))
    const before = await fingerprint()
    const events = await eventCount()
    // 칸 오류
    expect(await resolveRecon(who, "x1", { caseId: "nope" })).toMatchObject({
      ok: false,
      code: "INVALID",
      errors: [
        { field: "caseId", code: "required" },
        { field: "reason", code: "required" },
        { field: "note", code: "required" },
      ],
    })
    expect(
      await resolveRecon(who, "x2", {
        caseId: short.id,
        reason: "other",
        note: "가".repeat(201),
      }),
    ).toMatchObject({
      code: "INVALID",
      errors: [{ field: "note", code: "range" }],
    })
    // 맞은 건은 처리하지 않음 · 처리하지 않은 건은 되돌리지 않음
    expect(
      await resolveRecon(who, "x3", {
        caseId: matched.id,
        reason: "other",
        note: "맞은 건",
      }),
    ).toMatchObject({ code: "CONFLICT", reason: "not_open" })
    expect(await reopenRecon(who, "x4", { caseId: short.id })).toMatchObject({
      code: "CONFLICT",
      reason: "not_resolved",
    })
    // 다른 고객사의 건 · 없는 건(세션 DB에 없음)
    const whoB = { db: dbB, operatorId: "demo-b", tenant: "b" }
    expect(
      await resolveRecon(whoB, "x5", {
        caseId: short.id,
        reason: "other",
        note: "다른 고객사",
      }),
    ).toMatchObject({ code: "NOT_FOUND" })
    // 이어 붙이기: 맞은 건에 든 입금 · 정산서 → linked · 출금 → not_deposit · 없는 입금 → 404 · 빈 목록 → 칸 오류
    const dblRef = matched.statement_refs[0]
    const drop = await caseOfSettle(PA(1))
    expect(
      await linkRecon(who, "x6", {
        txnId: matched.txn_ids[0],
        statementIds: [drop.statement_refs[0]],
      }),
    ).toMatchObject({ code: "CONFLICT", reason: "linked" })
    expect(
      await linkRecon(who, "x7", {
        txnId: await relabeledTxn(),
        statementIds: [dblRef],
      }),
    ).toMatchObject({ code: "CONFLICT", reason: "linked" })
    const out = await q(
      URL_A,
      `SELECT cv.external_id AS id FROM current_version cv JOIN source_account a ON a.id = cv.account_id
       WHERE a.source_code = 'bank-k' AND cv.amount_won < 0 LIMIT 1`,
    )
    expect(out).toHaveLength(1)
    expect(
      await linkRecon(who, "x8", {
        txnId: out[0].id,
        statementIds: [drop.statement_refs[0]],
      }),
    ).toMatchObject({ code: "INVALID", reason: "not_deposit" })
    expect(
      await linkRecon(who, "x9", {
        txnId: "999999999",
        statementIds: [drop.statement_refs[0]],
      }),
    ).toMatchObject({ code: "NOT_FOUND" })
    expect(
      await linkRecon(who, "x10", { txnId: "1", statementIds: [] }),
    ).toMatchObject({
      code: "INVALID",
      errors: [{ field: "statementIds", code: "range" }],
    })
    expect(
      await linkRecon(whoB, "x11", {
        txnId: await relabeledTxn(),
        statementIds: [drop.statement_refs[0]],
      }),
    ).toMatchObject({ code: "NOT_FOUND" })
    expect(await unlinkRecon(who, "x12", { txnId: "1" })).toMatchObject({
      code: "CONFLICT",
      reason: "not_linked",
    })
    // 이미 처리한 건을 또 처리
    expect(
      await resolveRecon(who, "y1", {
        caseId: short.id,
        reason: "other",
        note: "한 번",
      }),
    ).toMatchObject({ ok: true })
    expect(
      await resolveRecon(who, "y2", {
        caseId: short.id,
        reason: "other",
        note: "두 번",
      }),
    ).toMatchObject({ code: "CONFLICT", reason: "already" })
    await reopenRecon(who, "y3", { caseId: short.id })
    // 거절은 변화 0 · 기록 0(처리 · 되돌리기 한 쌍만)
    expect(await fingerprint()).toEqual(before)
    expect(await eventCount()).toBe(events + 2)
    expect(
      (
        await q(
          URL_A,
          "SELECT request_id FROM operator_action WHERE kind LIKE 'recon.%' ORDER BY id",
        )
      ).map((r) => r.request_id),
    ).toEqual(["y1", "y3"])
    expect(
      (await q(URL_B, "SELECT count(*)::int AS n FROM recon_event"))[0].n,
    ).toBe(0)
  }, 60_000)

  it("T-99: 예약 수집 뒤에만 「입금 안 맞음」 알림 한 번 · 같은 건으로 다시 보내지 않음 · 새로 안 맞음이 되면 그것만", async () => {
    const opened = (await cases()).filter(
      (c) => OPEN.includes(c.status) && !c.resolved_at,
    )
    expect(opened.length).toBeGreaterThanOrEqual(5)
    const sent = async () =>
      q(
        URL_A,
        "SELECT subject, title FROM notification WHERE kind = 'recon_mismatch' ORDER BY id",
      )
    // 사람이 누른 수집 뒤에는 보내지 않음(화면에서 봄)
    expect((await afterRun(db, { kind: "manual" })).recon).toBe(0)
    expect(await sent()).toEqual([])
    expect((await afterRun(db, { kind: "cron" })).recon).toBe(1)
    const first = await sent()
    expect(first).toHaveLength(1)
    expect(first[0].subject.caseIds.sort()).toEqual(
      opened.map((c) => c.id).sort(),
    )
    expect(first[0].title).toBe(`입금이 맞지 않는 건 ${opened.length}건`)
    expect((await afterRun(db, { kind: "cron" })).recon).toBe(0)
    // 새 입금 빠뜨림 하나 → 그 건만 알림
    await fault("bank-k", "deposit_drop")
    await collect(await accountsOf(["bank-k"]), WIN_NOW)
    await collect(await accountsOf(["settle-p"]), WIN_NOW)
    expect((await afterRun(db, { kind: "cron" })).recon).toBe(1)
    const all = await sent()
    expect(all).toHaveLength(2)
    expect(all[1].subject.caseIds).toEqual([(await caseOfSettle(PA(8))).id])
  }, 120_000)

  it("SC-6 다시 연결: 정산서 넷 · 은행이 시험 연결을 가짐(새 비밀은 맞음 · 틀린 비밀은 auth) · 저장 뒤 다시 받아짐", async () => {
    for (const code of [...SETTLE, "bank-k"]) {
      const [accountId] = await accountsOf([code])
      const fresh = await issueSecret(who, `sec-${code}`, { accountId })
      if (!fresh.ok) throw new Error(JSON.stringify(fresh))
      const wrong = await testConnection(who, {
        accountId,
        clientId: fresh.data.clientId,
        secret: "wrong-secret-0000",
      })
      expect(wrong, code).toEqual({
        ok: true,
        data: { ok: false, error: "auth" },
      })
      const saved = await reconnectSource(who, `rec-${code}`, {
        accountId,
        clientId: fresh.data.clientId,
        secret: fresh.data.secret,
      })
      expect(saved.ok, `${code} ${JSON.stringify(saved)}`).toBe(true)
    }
    // 새 비밀로 다시 받아짐(앞 비밀은 모의 곳에서 못 씀)
    await collect(await accountsOf([...SETTLE, "bank-k"]), WIN_NOW)
  }, 120_000)

  it("SC-6.7 통장 연결: 계좌 목록(틀린 비밀은 auth · 저장 0) → 계좌 · 시작일 → 자격 증명 저장 · 시작일부터 받는 작업 · 기록(비밀 없음)", async () => {
    await resetQueue(URL_A)
    const [bank] = await accountsOf(["bank-k"])
    const fresh = await issueSecret(who, "sec-bank", { accountId: bank })
    if (!fresh.ok) throw new Error(JSON.stringify(fresh))
    const cred = { clientId: fresh.data.clientId, secret: fresh.data.secret }
    const before = await q(
      URL_A,
      "SELECT secret FROM source_credential WHERE account_id = $1::uuid",
      [bank],
    )
    const bad = await bankAccounts(who, {
      ...cred,
      secret: "wrong-secret-0000",
    })
    expect(bad).toMatchObject({ ok: false, code: "INVALID", reason: "auth" })
    const list = await bankAccounts(who, cred)
    if (!list.ok) throw new Error(JSON.stringify(list))
    expect(list.data.accountId).toBe(bank)
    expect(list.data.items.map((x) => x.masked)).toEqual([
      "****4097",
      "****1182",
    ])
    const from = addDays(TODAY, -20)
    // 거절: 시작일이 90일 넘음 · 모르는 계좌 · 계좌 없음 · 틀린 비밀 — 저장 0
    for (const input of [
      { ...cred, accounts: ["4097"], from: addDays(TODAY, -90) },
      { ...cred, accounts: ["4097"], from: addDays(TODAY, 1) },
      { ...cred, accounts: ["9999"], from },
      { ...cred, accounts: [], from },
      { ...cred, secret: "wrong-secret-0000", accounts: ["4097"], from },
    ])
      expect(
        (await connectBank(who, "bank-bad", input, probeHttp())).ok,
        JSON.stringify(input.accounts),
      ).toBe(false)
    expect(
      await q(
        URL_A,
        "SELECT secret FROM source_credential WHERE account_id = $1::uuid",
        [bank],
      ),
    ).toEqual(before)
    const r = await connectBank(who, "bank-connect-1", {
      ...cred,
      accounts: ["4097"],
      from,
    })
    if (!r.ok) throw new Error(JSON.stringify(r))
    expect(r.data.accountId).toBe(bank)
    expect(r.data.jobIds).toHaveLength(1)
    const [saved] = await q(
      URL_A,
      "SELECT client_id, secret, access_token FROM source_credential WHERE account_id = $1::uuid",
      [bank],
    )
    expect(saved).toEqual({
      ...{ client_id: cred.clientId },
      secret: cred.secret,
      access_token: null,
    })
    const [job] = await q(
      URL_A,
      "SELECT account_id::text, window_from, status FROM collect_job WHERE id = $1::uuid",
      [r.data.jobIds[0]],
    )
    expect(job.account_id).toBe(bank)
    expect(new Date(job.window_from).getTime()).toBe(kstStart(from))
    const [act] = await q(
      URL_A,
      "SELECT kind, detail FROM operator_action WHERE request_id = 'bank-connect-1'",
    )
    expect(act.kind).toBe("source.connect")
    expect(act.detail).toMatchObject({
      accountId: bank,
      accounts: ["****4097"],
      from,
    })
    expect(JSON.stringify(act.detail)).not.toContain(cred.secret)
    // 받으면 끝남(새 비밀로)
    await collect([bank], WIN_NOW)
  }, 120_000)
})

/** 표기를 바꾼 입금(F20)의 거래 ID */
async function relabeledTxn() {
  const r = await q(
    URL_A,
    `SELECT cv.external_id AS id FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
     JOIN source_account a ON a.id = cv.account_id
     WHERE a.source_code = 'bank-k' AND r.metrics->>'counterparty' = '주식회사 정산대행'`,
  )
  expect(r).toHaveLength(1)
  return /** @type {string} */ (r[0].id)
}
