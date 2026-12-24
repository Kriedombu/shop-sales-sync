// 수집 시험 공용 도우미(test/db · test/e2e) — 시험용 고객사 DB에 직접 붙는다
import {
  CLEAR_COLLECTED_SQL,
  DEFAULT_NOTIFY_RULES_SQL,
  RESET_PAUSE_SQL,
  SETTINGS_TABLES,
} from "../lib/db/tables.mjs"
import { orderGroups } from "../lib/collect/sources.mjs"
import { PrismaClient } from "@prisma/client"
import pg from "pg"

const DAY = 86400000

/** 고객사마다 시드 계정 수(판매 · 광고 12 · 정산서 8 · 은행 1) — 시험은 숫자를 박지 않고 이 값을 쓴다(뒤 순서 13에서 12 → 21로 바뀌어 CI가 빨강) */
export { SEED_ACCOUNTS } from "../lib/db/seed.mjs"

/** 연결 이름(application_name)을 붙인 주소 — pg_stat_activity에서 연결을 가려낸다 */
export function withApp(/** @type {string} */ url, /** @type {string} */ name) {
  const u = new URL(url)
  u.searchParams.set("application_name", name)
  return u.toString()
}

/** @param {string} url @param {string} [name] */
export function newDb(url, name = "sss-test") {
  return new PrismaClient({ datasourceUrl: withApp(url, name) })
}

/** @param {string} url @param {string} [name] */
export async function pgConnect(url, name = "sss-test-pg") {
  const c = new pg.Client({ connectionString: withApp(url, name) })
  await c.connect()
  return c
}

/** 한 문장(연결을 열고 닫음) @param {string} url @param {string} sql @param {unknown[]} [params] */
export async function q(url, sql, params = []) {
  const c = await pgConnect(url)
  try {
    return (await c.query(sql, params)).rows
  } finally {
    await c.end()
  }
}

/** 사람이 넣는 설정 · 기록(SETTINGS_TABLES)을 비우고 초대로 생긴 멤버를 지움 · 체험 계정은 표대로 */
export async function resetSettings(/** @type {string} */ url) {
  await q(
    url,
    `TRUNCATE ${SETTINGS_TABLES.join(", ")} CASCADE;
     DELETE FROM session WHERE operator_id IN (SELECT id FROM operator WHERE kind = 'invited');
     DELETE FROM operator WHERE kind = 'invited';
     UPDATE operator SET removed_at = NULL, last_seen_at = NULL WHERE kind <> 'system';
     ${DEFAULT_NOTIFY_RULES_SQL}`,
  )
}

/**
 * 모의 서버 상태 가운데 시험 정리(resetQueue)가 비우는 표: 사고 스위치 · 모의 커서 · 바뀜(끼어든 건 · 빠진 건 · 고친 금액).
 * 바뀜을 남기면 앞 시험 파일이 끼운 주문이 다음 파일의 「모의 서버 원래 데이터」와 견주는 시험을 틀리게 한다 —
 * 파일 차례는 Vitest가 앞 실행 결과(실패 · 오래 걸림 먼저)로 정하므로 차례에 따라 빨강(2026-12-20 T-74 · 재현 기록)
 */
export const MOCK_RESET_TABLES = /** @type {const} */ ([
  "mock_fault",
  "mock_cursor",
  "mock_change",
  // 뒤 순서 12: 캠페인 예산 · 같은 요청 키 기록 — 남기면 앞 시험이 바꾼 예산이 다음 파일의 「시드 예산」 견줌을 틀리게 함
  "mock_budget",
  "mock_budget_request",
])
/** 비우지 않는 모의 표 — 자격(시드) · 발급한 토큰(앱이 가진 G 갱신 토큰과 맞아야 함) · 모의 수신함(시험은 제 수신함 키로만 읽음) */
export const MOCK_KEEP_TABLES = /** @type {const} */ ([
  "mock_account",
  "mock_token",
  "mock_inbox_key",
  "mock_inbox",
])

/** 수집 표(lib/db/tables.mjs COLLECT_TABLES) · 멈춤 · 모의 서버의 사고 · 커서 · 바뀜을 비움(연결 정보 · 계정은 그대로 — G 갱신 토큰은 모의 서버와 맞아야 함) */
export async function resetQueue(/** @type {string} */ url) {
  const mock = MOCK_RESET_TABLES.map(
    (t) => `DELETE FROM mock.${t.replace(/^mock_/, "")}`,
  ).join("; ")
  await q(url, `${CLEAR_COLLECTED_SQL}; ${RESET_PAUSE_SQL}; ${mock}`)
}

/** 계정 ID @param {string} url @param {string} brand @param {string} source */
export async function accountId(url, brand, source) {
  const r = await q(
    url,
    "SELECT id::text FROM source_account WHERE brand_id = $1 AND source_code = $2",
    [brand, source],
  )
  if (!r[0]) throw new Error(`계정 없음 ${brand}/${source}`)
  return /** @type {string} */ (r[0].id)
}

const kstDayOf = (/** @type {number} */ ms) =>
  new Date(ms + 9 * 3600000).toISOString().slice(0, 10)
const kstStartOf = (/** @type {string} */ d) =>
  Date.parse(`${d}T00:00:00Z`) - 9 * 3600000

/** 한국 날짜로 a일 전 00:00 ~ b일 전 00:00(b일 전 날은 넣지 않음) — 오늘은 데이터가 시각에 따라 늘 수 있어 빼고 쓴다 */
export function windowAgo(/** @type {number} */ a, /** @type {number} */ b) {
  const today = kstDayOf(Date.now())
  const at = (/** @type {number} */ n) => new Date(kstStartOf(today) - n * DAY)
  return { from: at(a), to: at(b) }
}

/** 시험 상태가 맞을 때까지 조회(고정 시간 기다림 없음) */
export async function until(
  /** @type {() => Promise<unknown>} */ check,
  { timeoutMs = 30000, everyMs = 50, what = "조건" } = {},
) {
  const end = Date.now() + timeoutMs
  for (;;) {
    const v = await check()
    if (v) return v
    if (Date.now() > end)
      throw new Error(`${timeoutMs}ms 안에 ${what}이 되지 않음`)
    await new Promise((r) => setTimeout(r, everyMs))
  }
}

/** 가짜 원본 줄 @param {string} id */
export function fakeRow(id, amount = 1000) {
  return {
    external_id: id,
    revision: 1,
    revised_at: null,
    settled_on: null,
    occurred_at: "2026-12-01T01:00:00.000Z",
    business_day: "2026-12-01",
    amount_won: amount,
    metrics: {},
    // 실제 정규화와 같은 묶음 줄(상품 정보 없음 한 줄)
    groups: orderGroups(amount, false, []),
    body: { id, amount },
  }
}

/**
 * 겹침 강제(팩토리 결함 꼴 게이트-38 · 재현 R-081 · R-336): 다른 연결이 잠금을 먼저 쥐고, start()가 부른 일들 가운데 waiters개 이상이
 * 그 잠금에 막힌 것(pg_blocking_pids — 사슬째)을 본 뒤 푼다. 그냥 Promise.all로 부르면 앞 트랜잭션이 먼저 끝나 잠금이 없어도 초록이 난다.
 * 코드에서 잠금을 빼면 막히는 쪽이 생기지 않아 15초 뒤 던진다(위반 주입이 빨강)
 * @template T
 * @param {string} url
 * @param {{ sql: string, params?: unknown[] }} hold 잠금을 쥐는 문장(BEGIN 뒤에 돎)
 * @param {number} waiters
 * @param {() => Promise<T>} start
 * @returns {Promise<T>}
 */
export async function withHeldLock(url, hold, waiters, start) {
  const holder = await pgConnect(url, "sss-hold")
  /** @type {Promise<T> | undefined} */
  let pending
  try {
    await holder.query("BEGIN")
    await holder.query(hold.sql, hold.params ?? [])
    const pid = (await holder.query("SELECT pg_backend_pid() AS p")).rows[0].p
    pending = start()
    // 기다리는 동안 먼저 실패해도 처리되지 않은 거절로 남지 않게(결과는 아래에서 다시 기다림)
    pending.catch(() => {})
    const end = Date.now() + 15000
    for (;;) {
      const { rows } = await holder.query(
        // 사슬째 셈 — 같은 행을 기다리는 둘째는 첫째 뒤에 줄을 선다(pg_blocking_pids가 첫째를 가리킴)
        `WITH RECURSIVE b AS (
           SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))
           UNION SELECT a.pid FROM pg_stat_activity a JOIN b ON b.pid = ANY(pg_blocking_pids(a.pid)))
         SELECT count(*)::int AS n FROM b`,
        [pid],
      )
      if (rows[0].n >= waiters) break
      if (Date.now() > end) {
        const act = await holder.query(
          "SELECT pid, datname AS d, usename AS u, application_name AS app, state, wait_event_type AS w, wait_event AS e, (SELECT current_database()) AS me FROM pg_stat_activity WHERE pid <> $1",
          [pid],
        )
        throw new Error(
          `잠금에 막힌 쪽 ${rows[0].n} < ${waiters} — 코드가 이 잠금을 쓰지 않거나 겹쳐 부르지 못함 · 다른 연결 ${JSON.stringify(act.rows)}`,
        )
      }
      await new Promise((r) => setTimeout(r, 50))
    }
  } finally {
    await holder.query("COMMIT").catch(() => {})
    await holder.end()
  }
  return /** @type {Promise<T>} */ (pending)
}
