// 작업 큐(docs/spec/data-model.md 「큐 · 실행 기록」 · 「쓰기 순서」). 고객사 DB마다 하나 · 큐 잠금은 행 잠금만(권고 잠금 없음).
// 보장: 작업은 적어도 한 번 실행되고(두 번 돌 수 있음), 결과는 한 번만 남는다 — 원본은 고유 제약 · 쓰기는 임대 번호와 만료를 확인한 뒤에만.
// 시각은 모두 DB의 clock_timestamp()로 잰다(now()는 트랜잭션 시작 시각이라 잠금을 기다린 시간이 빠짐)
import { createHash } from "node:crypto"
import {
  IDLE_IN_TX_TIMEOUT,
  LEASE_SEC,
  LOCK_TIMEOUT,
  MAX_ATTEMPTS,
  RATE_DEFER_MIN_SEC,
  RETRY_DELAYS_MIN,
  TX_CLIENT,
  TX_TIMEOUT,
  WINDOW_DAYS,
} from "./config.mjs"
import { LeaseLost } from "./errors.mjs"
import { cronSlot, kstDay, recentWindow } from "./time.mjs"

/**
 * @typedef {import("@prisma/client").PrismaClient} Db
 * @typedef {Omit<Db, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">} Tx
 * @typedef {{ tenant: string, requestId: string, workerId: string }} Ctx
 * @typedef {{ id: string, account_id: string, lease_no: number, attempts: number, kind: string,
 *   cursor: Record<string, unknown>, window_from: Date, window_to: Date }} Job
 */

const ACTIVE = ["queued", "running", "retry_wait"]

// ── 넣기 ──

/**
 * 「깨웠다」 기록과 작업을 넣는다. 예약은 (한국 날짜, 칸, 계정) · 지금 수집은 (요청 ID, 계정)으로 한 벌
 * @param {Db} db
 * @param {{ kind: "cron" | "manual" | "recollect", requestId: string, now?: number, operatorId?: string | null,
 *   accountIds?: string[] | null, window?: { from: Date, to: Date } | null, scheduleHeader?: string | null }} o
 * @returns {Promise<{ triggerId: string, jobIds: string[], runningIds: string[], enqueued: number }>}
 */
export async function enqueue(db, o) {
  const now = o.now ?? Date.now()
  const win = o.window ?? recentWindow(now, WINDOW_DAYS)
  const slot = cronSlot(now)
  const day = kstDay(now)
  return db.$transaction(async (tx) => {
    /** @type {{ id: string }[]} */
    let trig = await tx.$queryRaw`
      INSERT INTO trigger_log (request_id, kind, schedule_header, operator_id)
      VALUES (${o.requestId}, ${o.kind}::trigger_kind, ${o.scheduleHeader ?? null}, ${o.operatorId ?? null})
      ON CONFLICT (request_id) DO NOTHING RETURNING id::text`
    if (trig.length === 0)
      trig =
        await tx.$queryRaw`SELECT id::text FROM trigger_log WHERE request_id = ${o.requestId}`
    const triggerId = trig[0].id
    /** @type {{ id: string }[]} */
    const accounts = await tx.$queryRaw`
      SELECT id::text FROM source_account ORDER BY brand_id, source_code`
    const chosen = accounts.filter(
      (a) => !o.accountIds || o.accountIds.includes(a.id),
    )
    /** @type {string[]} */
    const jobIds = []
    for (const a of chosen) {
      const key =
        o.kind === "cron"
          ? `cron:${day}:${slot}:${a.id}`
          : `${o.kind}:${o.requestId}:${a.id}`
      // 지금 수집은 부분 고유 인덱스(돌고 있는 지금 수집은 계정마다 하나)에도 걸림 → 대상 없는 ON CONFLICT
      /** @type {{ id: string }[]} */
      const r = await tx.$queryRaw`
        INSERT INTO collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to)
        VALUES (${a.id}::uuid, ${triggerId}::uuid, ${o.kind}::job_kind, ${key}, ${win.from}, ${win.to})
        ON CONFLICT DO NOTHING RETURNING id::text`
      if (r[0]) jobIds.push(r[0].id)
    }
    /** @type {string[]} */
    let runningIds = []
    if (o.kind === "manual" && jobIds.length < chosen.length) {
      /** @type {{ id: string }[]} */
      const rows = await tx.$queryRaw`
        SELECT id::text FROM collect_job
        WHERE kind = 'manual' AND status::text = ANY(${ACTIVE})
          AND account_id::text = ANY(${chosen.map((a) => a.id)})`
      runningIds = rows.map((x) => x.id).filter((id) => !jobIds.includes(id))
    }
    await tx.$executeRaw`UPDATE trigger_log SET enqueued = enqueued + ${jobIds.length} WHERE id = ${triggerId}::uuid`
    return { triggerId, jobIds, runningIds, enqueued: jobIds.length }
  })
}

// ── 가져가기(결정 5 — 잠긴 행은 건너뜀) ──

/**
 * 가져가기 한 문장. 잠금 경쟁 시험이 다른 연결에서 같은 문장을 쓴다. $1 작업자 · $2 임대 초 · $3 최대 횟수
 * 임대가 끝난 running을 가져가면 시도 +1(멈춘 작업자도 실패 한 번) · 그 값이 최대에 닿으면 가져가지 않고 끝내 실패로
 */
export const CLAIM_SQL = `
WITH c AS (
  SELECT id, status AS prev_status, lease_no AS prev_lease FROM collect_job
  WHERE next_run_at <= clock_timestamp()
    AND (status IN ('queued', 'retry_wait')
         OR (status = 'running' AND lease_until < clock_timestamp()))
  ORDER BY next_run_at, id
  FOR UPDATE SKIP LOCKED
  LIMIT 1
), d AS (
  SELECT c.*, (c.prev_status = 'running' AND j.attempts + 1 >= $3) AS exhausted
  FROM c JOIN collect_job j ON j.id = c.id
)
UPDATE collect_job j
SET status = CASE WHEN d.exhausted THEN 'failed_final'::job_status ELSE 'running'::job_status END,
    lease_no = j.lease_no + 1,
    lease_until = CASE WHEN d.exhausted THEN NULL ELSE clock_timestamp() + make_interval(secs => $2::float8) END,
    leased_by = CASE WHEN d.exhausted THEN NULL ELSE $1 END,
    attempts = j.attempts + (CASE WHEN d.prev_status = 'running' THEN 1 ELSE 0 END),
    started_at = coalesce(j.started_at, clock_timestamp()),
    finished_at = CASE WHEN d.exhausted THEN clock_timestamp() ELSE j.finished_at END,
    last_error_type = CASE WHEN d.prev_status = 'running' THEN 'lease_expired' ELSE j.last_error_type END
FROM d WHERE j.id = d.id
RETURNING j.id::text AS id, j.account_id::text AS account_id, j.lease_no, j.attempts, j.kind::text AS kind,
  j.cursor, j.window_from, j.window_to, j.status::text AS status, d.prev_status::text AS prev_status, d.prev_lease`

/**
 * 작업 하나를 가져간다(없으면 null). 최대 횟수에 닿은 작업은 끝내 실패로 바꾸고 다음 것을 본다
 * @param {Db} db
 * @param {Ctx} ctx
 * @returns {Promise<Job | null>}
 */
export async function claim(db, ctx) {
  for (;;) {
    const got = await db.$transaction(async (tx) => {
      /** @type {(Job & { status: string, prev_status: string, prev_lease: number })[]} */
      const rows = await tx.$queryRawUnsafe(
        CLAIM_SQL,
        ctx.workerId,
        LEASE_SEC,
        MAX_ATTEMPTS,
      )
      const j = rows[0]
      if (!j) return null
      if (j.prev_status === "running")
        await event(tx, ctx, j, "lease_expired", {
          errorType: "lease_expired",
          detail: { prev_lease: j.prev_lease },
        })
      if (j.status === "failed_final") {
        await event(tx, ctx, j, "failed_final", { errorType: "lease_expired" })
        return { skip: true }
      }
      await event(tx, ctx, j, "claimed", { detail: { cursor: j.cursor } })
      return j
    })
    if (got === null) return null
    if ("skip" in got) continue
    return /** @type {Job} */ (got)
  }
}

// ── 임대를 확인한 쓰기 ──

/** @type {WeakMap<object, boolean>} 고객사 DB가 transaction_timeout(PostgreSQL 17)을 아는지 */
const hasTxTimeout = new WeakMap()

/**
 * 임대를 확인한 트랜잭션: DB 쪽 한도 → 작업 행 잠금(기다림) → 번호 → 만료 → fn → commit.
 * 걸리면 던져서 그 트랜잭션을 모두 되돌리고, 거절 사건은 되돌림 뒤 따로 남긴다(E08 · E09)
 * @template T
 * @param {Db} db
 * @param {Ctx} ctx
 * @param {Job} job
 * @param {(tx: Tx, row: { attempts: number }) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function guarded(db, ctx, job, fn) {
  if (!hasTxTimeout.has(db)) {
    /** @type {{ v: number }[]} */
    const r =
      await db.$queryRaw`SELECT current_setting('server_version_num')::int AS v`
    hasTxTimeout.set(db, r[0].v >= 170000)
  }
  try {
    return await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`)
      // 작업자가 잠금을 쥔 채 멈춰도 DB가 세션을 끊어 잠금을 푼다(클라이언트 쪽 timeout은 멈춘 프로세스에 듣지 않음)
      await tx.$executeRawUnsafe(
        `SET LOCAL idle_in_transaction_session_timeout = '${IDLE_IN_TX_TIMEOUT}'`,
      )
      if (hasTxTimeout.get(db))
        await tx.$executeRawUnsafe(
          `SET LOCAL transaction_timeout = '${TX_TIMEOUT}'`,
        )
      /** @type {{ lease_no: number, running: boolean, expired: boolean, attempts: number }[]} */
      const rows = await tx.$queryRaw`
        SELECT lease_no, status = 'running' AS running, attempts,
          coalesce(lease_until <= clock_timestamp(), true) AS expired
        FROM collect_job WHERE id = ${job.id}::uuid FOR UPDATE`
      const row = rows[0]
      // 번호와 만료를 따로 본다 — 만료된 임대의 쓰기는 번호가 같아도, 아무도 가져가지 않았어도 거절
      if (!row || row.lease_no !== job.lease_no)
        throw new LeaseLost("stale_lease")
      if (!row.running || row.expired) throw new LeaseLost("lease_expired")
      return fn(tx, row)
    }, TX_CLIENT)
  } catch (e) {
    if (e instanceof LeaseLost) await rejected(db, ctx, job, e.reason)
    throw e
  }
}

/** 거절 사건(되돌림 뒤 짧은 트랜잭션) */
async function rejected(
  /** @type {Db} */ db,
  /** @type {Ctx} */ ctx,
  /** @type {Job} */ job,
  /** @type {string} */ reason,
) {
  /** @type {{ attempts: number }[]} */
  const r =
    await db.$queryRaw`SELECT attempts FROM collect_job WHERE id = ${job.id}::uuid`
  await event(
    db,
    ctx,
    { ...job, attempts: r[0]?.attempts ?? job.attempts },
    "stale_write_rejected",
    { errorType: reason },
  )
}

// ── 페이지 하나 ──

/**
 * @typedef {{ external_id: string, revision: number | null, revised_at: string | null, settled_on: string | null,
 *   occurred_at: string | null, business_day: string, amount_won: number, metrics: Record<string, unknown>,
 *   body: Record<string, unknown> }} RawRow
 */

/** 내용 해시: 받은 본문을 키 순서대로 */
export function contentHash(/** @type {unknown} */ body) {
  return createHash("sha256").update(stable(body)).digest("hex")
}

/** @returns {string} */
function stable(/** @type {unknown} */ v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`
  if (v && typeof v === "object")
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(/** @type {any} */ (v)[k])}`)
      .join(",")}}`
  return JSON.stringify(v)
}

/**
 * 페이지 한 장(한 트랜잭션): 임대 확인 → 계정 행 잠금(작업 → 계정 순) → 원본 넣기 → 커서 · 건수 · 사건
 * (판 규칙 · 지금 판 · 집계 — 쓰기 순서 6 · 7단계 — 는 먼저 순서 6에서 이 자리에 넣는다)
 * @param {Db} db
 * @param {Ctx} ctx
 * @param {Job} job
 * @param {{ rows: RawRow[], cursorBefore: unknown, cursorAfter: Record<string, unknown>, notes: string[] }} page
 */
export async function writePage(db, ctx, job, page) {
  return guarded(db, ctx, job, async (tx, row) => {
    await tx.$queryRaw`SELECT id FROM source_account WHERE id = ${job.account_id}::uuid FOR UPDATE`
    const data = page.rows.map((r) => ({ ...r, hash: contentHash(r.body) }))
    /** @type {unknown[]} */
    const ins = data.length
      ? await tx.$queryRaw`
        INSERT INTO raw_record (account_id, external_id, revision, revised_at, settled_on, occurred_at,
          business_day, amount_won, metrics, content_hash, body, job_id, lease_no)
        SELECT ${job.account_id}::uuid, x.external_id, x.revision, x.revised_at, x.settled_on, x.occurred_at,
          x.business_day, x.amount_won, x.metrics, decode(x.hash, 'hex'), x.body, ${job.id}::uuid, ${job.lease_no}
        FROM jsonb_to_recordset(${JSON.stringify(data)}::jsonb) AS x(external_id text, revision int,
          revised_at timestamptz, settled_on date, occurred_at timestamptz, business_day date,
          amount_won bigint, metrics jsonb, hash text, body jsonb)
        ON CONFLICT (account_id, external_id, content_hash) DO NOTHING
        RETURNING id`
      : []
    const inserted = ins.length
    const deduped = data.length - inserted
    await tx.$executeRaw`
      UPDATE collect_job SET cursor = ${JSON.stringify(page.cursorAfter)}::jsonb,
        pages_done = pages_done + 1, fetched = fetched + ${data.length},
        inserted = inserted + ${inserted}, deduped = deduped + ${deduped}
      WHERE id = ${job.id}::uuid`
    await event(tx, ctx, { ...job, attempts: row.attempts }, "page_done", {
      errorType: page.notes[0] ?? null,
      detail: {
        before: page.cursorBefore,
        after: page.cursorAfter,
        fetched: data.length,
        inserted,
        deduped,
        notes: page.notes,
      },
    })
    return { inserted, deduped }
  })
}

// ── 끝 · 실패 · 내려놓기 ──

/**
 * 끝: 계정의 마지막 성공 정보(watermark)를 고침 · 앞 실패 사건에 복구 시각 · 끝내 실패였다면 recovered
 * @param {Db} db
 * @param {Ctx} ctx
 * @param {Job} job
 * @param {Record<string, unknown>} watermark
 */
export async function finish(db, ctx, job, watermark) {
  return guarded(db, ctx, job, async (tx, row) => {
    await tx.$executeRaw`
      UPDATE collect_job SET status = 'done', finished_at = clock_timestamp(), lease_until = NULL,
        leased_by = NULL, last_error_type = NULL
      WHERE id = ${job.id}::uuid`
    await tx.$executeRaw`
      UPDATE source_account SET watermark = watermark || ${JSON.stringify(watermark)}::jsonb
      WHERE id = ${job.account_id}::uuid`
    /** @type {{ n: number }[]} */
    const wasFinal = await tx.$queryRaw`
      SELECT count(*)::int AS n FROM job_event
      WHERE job_id = ${job.id}::uuid AND type = 'failed_final' AND recovered_at IS NULL`
    await tx.$executeRaw`
      UPDATE job_event SET recovered_at = clock_timestamp()
      WHERE job_id = ${job.id}::uuid AND error_type IS NOT NULL AND recovered_at IS NULL
        AND type IN ('retry_scheduled', 'failed_final', 'lease_expired', 'yielded')`
    const j = { ...job, attempts: row.attempts }
    if (wasFinal[0].n > 0) await event(tx, ctx, j, "recovered")
    await event(tx, ctx, j, "done")
  })
}

/**
 * 실패: 호출 제한을 길게 미룸(시도 그대로) · 끝내 실패(다시 해도 같음 · 최대 횟수) · 재시도 대기(1분 · 5분 · 30분 · 2시간). 커서는 그대로
 * @param {Db} db
 * @param {Ctx} ctx
 * @param {Job} job
 * @param {{ type: string, final?: boolean, retryAfterSec?: number }} err
 */
export async function fail(db, ctx, job, err) {
  return guarded(db, ctx, job, async (tx, row) => {
    if (err.retryAfterSec !== undefined) {
      const sec = Math.max(err.retryAfterSec, RATE_DEFER_MIN_SEC)
      await tx.$executeRaw`
        UPDATE collect_job SET status = 'retry_wait', lease_until = NULL, leased_by = NULL,
          next_run_at = clock_timestamp() + make_interval(secs => ${sec}::float8), last_error_type = ${err.type}
        WHERE id = ${job.id}::uuid`
      await event(
        tx,
        ctx,
        { ...job, attempts: row.attempts },
        "retry_scheduled",
        {
          errorType: err.type,
          detail: { after_sec: sec, counted: false },
        },
      )
      return "retry_wait"
    }
    const attempts = row.attempts + 1
    const final = err.final || attempts >= MAX_ATTEMPTS
    const min =
      RETRY_DELAYS_MIN[Math.min(attempts, RETRY_DELAYS_MIN.length) - 1]
    if (final)
      await tx.$executeRaw`
        UPDATE collect_job SET status = 'failed_final', attempts = ${attempts}, lease_until = NULL,
          leased_by = NULL, finished_at = clock_timestamp(), last_error_type = ${err.type}
        WHERE id = ${job.id}::uuid`
    else
      await tx.$executeRaw`
        UPDATE collect_job SET status = 'retry_wait', attempts = ${attempts}, lease_until = NULL,
          leased_by = NULL, next_run_at = clock_timestamp() + make_interval(mins => ${min}::int),
          last_error_type = ${err.type}
        WHERE id = ${job.id}::uuid`
    await event(
      tx,
      ctx,
      { ...job, attempts },
      final ? "failed_final" : "retry_scheduled",
      { errorType: err.type, detail: final ? {} : { after_min: min } },
    )
    return final ? "failed_final" : "retry_wait"
  })
}

/**
 * 예산이 끝나 쥔 작업을 내려놓음(시도 횟수 그대로 · 커서 유지 · E04)
 * @param {Db} db
 * @param {Ctx} ctx
 * @param {Job} job
 */
export async function yieldJob(db, ctx, job) {
  return guarded(db, ctx, job, async (tx, row) => {
    await tx.$executeRaw`
      UPDATE collect_job SET status = 'queued', next_run_at = clock_timestamp(), lease_until = NULL,
        leased_by = NULL
      WHERE id = ${job.id}::uuid`
    await event(tx, ctx, { ...job, attempts: row.attempts }, "yielded", {
      errorType: "budget_exhausted",
    })
  })
}

/** 아직 끝나지 않은 작업 수 */
export async function waitingCount(/** @type {Db} */ db) {
  /** @type {{ n: number }[]} */
  const r = await db.$queryRaw`
    SELECT count(*)::int AS n FROM collect_job WHERE status::text = ANY(${ACTIVE})`
  return r[0].n
}

// ── 사건 ──

/**
 * 추적 칸: 발생 시각 · 요청 ID · 고객사 ID · 작업 ID · 임대 번호 · 오류 유형 · 재시도 횟수(· 복구 시각은 나중에)
 * @param {Tx} q
 * @param {Ctx} ctx
 * @param {{ id: string, lease_no: number, attempts: number }} job
 * @param {string} type
 * @param {{ errorType?: string | null, detail?: Record<string, unknown> }} [o]
 */
async function event(q, ctx, job, type, o = {}) {
  await q.$executeRaw`
    INSERT INTO job_event (request_id, tenant, job_id, lease_no, type, error_type, attempts, detail)
    VALUES (${ctx.requestId}, ${ctx.tenant}, ${job.id}::uuid, ${job.lease_no}, ${type}::job_event_type,
      ${o.errorType ?? null}, ${job.attempts}, ${JSON.stringify(o.detail ?? {})}::jsonb)`
}
