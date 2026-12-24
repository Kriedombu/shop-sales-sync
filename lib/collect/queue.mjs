// 작업 큐(docs/spec/data-model.md 「큐 · 실행 기록」 · 「쓰기 순서」). 고객사 DB마다 하나 · 큐 잠금은 행 잠금만(권고 잠금 없음).
// 보장: 작업은 적어도 한 번 실행되고(두 번 돌 수 있음), 결과는 한 번만 남는다 — 원본은 고유 제약 · 쓰기는 임대 번호와 만료를 확인한 뒤에만.
// 시각은 모두 DB의 clock_timestamp()로 잰다(now()는 트랜잭션 시작 시각이라 잠금을 기다린 시간이 빠짐)
import { createHash } from "node:crypto"
import {
  AGGREGATED_KINDS,
  GROUPS_FROM_CURRENT,
  ITEM_COUNT_SQL,
} from "./totals.mjs"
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
import {
  AllPaused,
  AlreadyRunning,
  JobCancelled,
  LeaseLost,
} from "./errors.mjs"
import { accountLabel, notify } from "../notify/notify.mjs"
import { cronSlot, kstDay, recentWindow } from "./time.mjs"
import { decide, RULE_NO } from "./versions.mjs"

/**
 * @typedef {import("@prisma/client").PrismaClient} Db
 * @typedef {Omit<Db, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">} Tx
 * @typedef {{ tenant: string, requestId: string, workerId: string }} Ctx
 * @typedef {{ id: string, account_id: string, lease_no: number, attempts: number, kind: string,
 *   cursor: Record<string, unknown>, window_from: Date, window_to: Date }} Job
 */

const ACTIVE = ["queued", "running", "retry_wait"]

// ── 넣기 ──

/** 처음부터 다시 받기가 덮는 날 수(모의 서버가 주는 60일 전체 — 결정 4-3) */
export const RESYNC_DAYS = 60

/** 「돌고 있는 것은 계정마다 하나」 부분 고유 인덱스가 걸린 종류(지금 수집 T-39 · 다시 받기 E40) */
const ONE_ACTIVE = ["manual", "resync"]

/**
 * 기간을 주지 않은 작업의 기간: 예약 · 지금 수집은 오늘을 넣어 지난 WINDOW_DAYS(7)일을 다시 받는다 —
 * 며칠 뒤 바뀌는 정산(F07)을 겹쳐 받아 고침. 다시 맞추기(resync)는 RESYNC_DAYS일
 * @param {string} kind
 * @param {number} now
 */
export function jobWindow(kind, now) {
  return recentWindow(now, kind === "resync" ? RESYNC_DAYS : WINDOW_DAYS)
}

/**
 * 「깨웠다」 기록과 작업을 넣는다. 예약은 (한국 날짜, 칸, 계정) · 그 밖은 (요청 ID, 계정)으로 한 벌.
 * 파일로 넣는 곳은 넣지 않고(가져갈 작업자가 없음), 멈춘 계정은 넣지 않고 skipped에 남긴다(결정 8-3 ①)
 * @param {Db} db
 * @param {{ kind: "cron" | "manual" | "recollect" | "resync", requestId: string, now?: number,
 *   operatorId?: string | null, accountIds?: string[] | null, window?: { from: Date, to: Date } | null,
 *   scheduleHeader?: string | null, action?: { kind: string, detail?: Record<string, unknown> } | null,
 *   rejectAllPaused?: boolean, rejectRunning?: boolean }} o
 *   action: 사람이 넣은 것이면 같은 트랜잭션에 행동 기록 한 줄(operatorId 필요 · 결정 7-4 ①) ·
 *   rejectAllPaused: 고른 곳이 모두 멈췄으면 AllPaused를 던져 기록 · 작업 0건(E33) ·
 *   rejectRunning: 같은 종류가 이미 돌고 있는 곳이 하나라도 있으면 AlreadyRunning을 던져 0건(다시 받기 E40)
 * @returns {Promise<{ triggerId: string, jobIds: string[], runningIds: string[], enqueued: number,
 *   skipped: { account_id: string, reason: "paused" }[] }>}
 */
export async function enqueue(db, o) {
  const now = o.now ?? Date.now()
  const win = o.window ?? jobWindow(o.kind, now)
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
    /** @type {{ id: string, paused: boolean }[]} */
    const accounts = await tx.$queryRaw`
      SELECT a.id::text, a.paused_at IS NOT NULL AS paused
      FROM source_account a JOIN source s ON s.code = a.source_code
      WHERE s.transport = 'api' ORDER BY a.brand_id, a.source_code`
    const picked = accounts.filter(
      (a) => !o.accountIds || o.accountIds.includes(a.id),
    )
    const skipped = picked
      .filter((a) => a.paused)
      .map((a) => ({
        account_id: a.id,
        reason: /** @type {const} */ ("paused"),
      }))
    const chosen = picked.filter((a) => !a.paused)
    if (o.rejectAllPaused && chosen.length === 0 && skipped.length > 0)
      throw new AllPaused()
    /** @type {string[]} */
    const jobIds = []
    for (const a of chosen) {
      const key =
        o.kind === "cron"
          ? `cron:${day}:${slot}:${a.id}`
          : `${o.kind}:${o.requestId}:${a.id}`
      // 지금 수집 · 다시 받기는 부분 고유 인덱스(돌고 있는 것은 계정마다 하나)에도 걸림 → 대상 없는 ON CONFLICT
      /** @type {{ id: string }[]} */
      const r = await tx.$queryRaw`
        INSERT INTO collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to)
        VALUES (${a.id}::uuid, ${triggerId}::uuid, ${o.kind}::job_kind, ${key}, ${win.from}, ${win.to})
        ON CONFLICT DO NOTHING RETURNING id::text`
      if (r[0]) jobIds.push(r[0].id)
    }
    /** @type {string[]} */
    let runningIds = []
    if (ONE_ACTIVE.includes(o.kind) && jobIds.length < chosen.length) {
      /** @type {{ id: string }[]} */
      const rows = await tx.$queryRaw`
        SELECT id::text FROM collect_job
        WHERE kind = ${o.kind}::job_kind AND status::text = ANY(${ACTIVE})
          AND account_id::text = ANY(${chosen.map((a) => a.id)})`
      runningIds = rows.map((x) => x.id).filter((id) => !jobIds.includes(id))
    }
    if (o.rejectRunning && runningIds.length > 0) throw new AlreadyRunning()
    // 같은 요청 ID로 다시 불려도 건너뛴 곳은 처음 한 번만 적음
    await tx.$executeRaw`
      UPDATE trigger_log SET enqueued = enqueued + ${jobIds.length},
        skipped = CASE WHEN jsonb_array_length(skipped) = 0 THEN ${JSON.stringify(skipped)}::jsonb ELSE skipped END
      WHERE id = ${triggerId}::uuid`
    if (o.action && o.operatorId)
      await tx.$executeRaw`
        INSERT INTO operator_action (operator_id, occurred_at, request_id, kind, detail)
        VALUES (${o.operatorId}, clock_timestamp(), ${o.requestId}, ${o.action.kind},
          ${JSON.stringify({ ...o.action.detail, triggerId, jobIds, skipped })}::jsonb)`
    return { triggerId, jobIds, runningIds, enqueued: jobIds.length, skipped }
  })
}

// ── 가져가기(결정 5 — 잠긴 행은 건너뜀) ──

/**
 * 가져가기 한 문장. 잠금 경쟁 시험이 다른 연결에서 같은 문장을 쓴다. $1 작업자 · $2 임대 초 · $3 최대 횟수
 * 임대가 끝난 running을 가져가면 시도 +1(멈춘 작업자도 실패 한 번) · 그 값이 최대에 닿으면 가져가지 않고 끝내 실패로.
 * 멈춘 계정의 작업은 건너뛴다(queued로 남음 · 결정 8-3 ①) · 취소가 걸린 작업은 가져가지 않고 바로 cancelled(결정 8-2 ①)
 */
export const CLAIM_SQL = `
WITH c AS (
  SELECT id, status AS prev_status, lease_no AS prev_lease FROM collect_job q
  WHERE next_run_at <= clock_timestamp()
    AND (status IN ('queued', 'retry_wait')
         OR (status = 'running' AND lease_until < clock_timestamp()))
    AND (cancel_requested_at IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM source_account a WHERE a.id = q.account_id AND a.paused_at IS NOT NULL))
  ORDER BY next_run_at, id
  FOR UPDATE SKIP LOCKED
  LIMIT 1
), d AS (
  SELECT c.*, j.cancel_requested_at IS NOT NULL AS cancel,
    (j.cancel_requested_at IS NULL AND c.prev_status = 'running' AND j.attempts + 1 >= $3) AS exhausted
  FROM c JOIN collect_job j ON j.id = c.id
)
UPDATE collect_job j
SET status = CASE WHEN d.cancel THEN 'cancelled'::job_status WHEN d.exhausted THEN 'failed_final'::job_status
      ELSE 'running'::job_status END,
    lease_no = j.lease_no + 1,
    lease_until = CASE WHEN d.cancel OR d.exhausted THEN NULL
      ELSE clock_timestamp() + make_interval(secs => $2::float8) END,
    leased_by = CASE WHEN d.cancel OR d.exhausted THEN NULL ELSE $1 END,
    attempts = j.attempts + (CASE WHEN d.prev_status = 'running' THEN 1 ELSE 0 END),
    started_at = coalesce(j.started_at, clock_timestamp()),
    finished_at = CASE WHEN d.cancel OR d.exhausted THEN clock_timestamp() ELSE j.finished_at END,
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
      if (j.status === "cancelled") {
        await event(tx, ctx, j, "cancelled")
        return { skip: true }
      }
      if (j.status === "failed_final") {
        await event(tx, ctx, j, "failed_final", { errorType: "lease_expired" })
        await failedFinal(tx, ctx, j, "lease_expired")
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
 * 임대를 확인한 트랜잭션: DB 쪽 한도 → 작업 행 잠금(기다림) → 번호 → 만료 → 취소 요청 → fn → commit.
 * 걸리면 던져서 그 트랜잭션을 모두 되돌리고, 거절 사건은 되돌림 뒤 따로 남긴다(E08 · E09).
 * 취소가 걸려 있으면 fn을 부르지 않고 그 트랜잭션에서 cancelled로 끝낸 뒤 JobCancelled를 던진다(결정 8-2 ① · E32)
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
  /** @type {{ value: T } | null} */
  let out = null
  try {
    out = await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`)
      // 작업자가 잠금을 쥔 채 멈춰도 DB가 세션을 끊어 잠금을 푼다(클라이언트 쪽 timeout은 멈춘 프로세스에 듣지 않음)
      await tx.$executeRawUnsafe(
        `SET LOCAL idle_in_transaction_session_timeout = '${IDLE_IN_TX_TIMEOUT}'`,
      )
      if (hasTxTimeout.get(db))
        await tx.$executeRawUnsafe(
          `SET LOCAL transaction_timeout = '${TX_TIMEOUT}'`,
        )
      /** @type {{ lease_no: number, running: boolean, expired: boolean, attempts: number, cancel: boolean }[]} */
      const rows = await tx.$queryRaw`
        SELECT lease_no, status = 'running' AS running, attempts,
          coalesce(lease_until <= clock_timestamp(), true) AS expired,
          cancel_requested_at IS NOT NULL AS cancel
        FROM collect_job WHERE id = ${job.id}::uuid FOR UPDATE`
      const row = rows[0]
      // 번호와 만료를 따로 본다 — 만료된 임대의 쓰기는 번호가 같아도, 아무도 가져가지 않았어도 거절
      if (!row || row.lease_no !== job.lease_no)
        throw new LeaseLost("stale_lease")
      if (!row.running || row.expired) throw new LeaseLost("lease_expired")
      if (row.cancel) {
        // 넣지 않고 끝냄 — 이미 넣은 페이지 · 커서는 그대로(취소 뒤 새 페이지 0건 · T-75)
        await tx.$executeRaw`
          UPDATE collect_job SET status = 'cancelled', finished_at = clock_timestamp(), lease_until = NULL,
            leased_by = NULL
          WHERE id = ${job.id}::uuid`
        await event(tx, ctx, { ...job, attempts: row.attempts }, "cancelled")
        return null
      }
      return { value: await fn(tx, row) }
    }, TX_CLIENT)
  } catch (e) {
    if (e instanceof LeaseLost) await rejected(db, ctx, job, e.reason)
    throw e
  }
  if (out === null) throw new JobCancelled()
  return out.value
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
 *   groups: import("./sources.mjs").Group[], body: Record<string, unknown> }} RawRow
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
 * 계정의 마지막 성공 정보(watermark)를 고친다 — 새 값으로 덮되 「마지막으로 받은 기간 끝」(last_window_to)은 뒤로 물리지 않는다.
 * 까닭(8-J 잼): 기간 다시 수집이 옛 기간을 받거나 옛 날짜 파일을 올려도 그 뒤 날짜의 데이터는 그대로 있다. 덮어쓰면
 * 「○○까지 반영됨」이 앞날로 물러나고 연결이 「데이터 늦음」으로 보였다. 같은 곳은 늘 같은 꼴(날짜 · UTC 시각 ISO)이라 글 비교로 앞뒤를 가린다.
 * watermark를 쓰는 곳은 이 함수 하나(test/unit/collect-static.test.mjs가 막음) · 계정 행을 잠그고 읽은 뒤 쓴다
 * @param {Tx} tx
 * @param {string} accountId
 * @param {Record<string, unknown>} next
 */
export async function mergeWatermark(tx, accountId, next) {
  /** @type {{ w: Record<string, unknown> | null }[]} */
  const rows = await tx.$queryRaw`
    SELECT watermark AS w FROM source_account WHERE id = ${accountId}::uuid FOR UPDATE`
  const old = rows[0]?.w ?? {}
  const merged = { ...old, ...next }
  const before = old.last_window_to
  const after = next.last_window_to
  if (
    typeof before === "string" &&
    (typeof after !== "string" || before > after)
  )
    merged.last_window_to = before
  await tx.$executeRaw`
    UPDATE source_account SET watermark = ${JSON.stringify(merged)}::jsonb WHERE id = ${accountId}::uuid`
}

/**
 * 페이지 한 장(한 트랜잭션): 임대 확인 → 계정 행 잠금(작업 → 계정 순) → 원본 넣기 → 판 규칙(6단계) → 집계(7단계)
 * → 커서 · 건수 · 사건. 겹쳐 받은 줄 · 다시 받은 줄은 원본 고유 제약이 걸러 견주지 않는다(판 규칙 4)
 * @param {Db} db
 * @param {Ctx} ctx
 * @param {Job} job
 * @param {{ rows: RawRow[], cursorBefore: unknown, cursorAfter: Record<string, unknown>, notes: string[],
 *   gap?: Record<string, unknown> | null }} page
 */
export async function writePage(db, ctx, job, page) {
  return guarded(db, ctx, job, async (tx, row) => {
    const { data, inserted, deduped, v } = await writeRows(
      tx,
      ctx,
      job,
      row.attempts,
      page.rows,
    )
    await tx.$executeRaw`
      UPDATE collect_job SET cursor = ${JSON.stringify(page.cursorAfter)}::jsonb,
        pages_done = pages_done + 1, fetched = fetched + ${data.length},
        inserted = inserted + ${inserted}, deduped = deduped + ${deduped},
        stale = stale + ${v.stale}, conflicts = conflicts + ${v.conflicts}
      WHERE id = ${job.id}::uuid`
    const j = { ...job, attempts: row.attempts }
    await event(tx, ctx, j, "page_done", {
      errorType: page.notes[0] ?? null,
      detail: {
        before: page.cursorBefore,
        after: page.cursorAfter,
        fetched: data.length,
        inserted,
        deduped,
        changed: v.changed,
        stale: v.stale,
        conflicts: v.conflicts,
        notes: page.notes,
      },
    })
    // 겹침으로 막지 못한 누락일 수 있음(모의몰 O · F10) → 「확인 필요」
    if (page.gap)
      await event(tx, ctx, j, "possible_gap", {
        errorType: "possible_gap",
        detail: page.gap,
      })
    return { inserted, deduped, ...v }
  })
}

/**
 * 페이지 트랜잭션의 4-7단계(파일 · 손 입력도 같은 규칙 — 결정 8-6 ①): 계정 행 잠금(작업 → 계정 순) → 원본 넣기 →
 * 판 규칙 → 집계. 부르는 쪽이 임대 확인(또는 그 트랜잭션에서 만든 작업)과 커서 · 건수 · 사건을 맡는다
 * @param {Tx} tx
 * @param {Ctx} ctx
 * @param {Job} job
 * @param {number} attempts
 * @param {RawRow[]} rows
 */
export async function writeRows(tx, ctx, job, attempts, rows) {
  /** @type {{ mode: import("./versions.mjs").Mode }[]} */
  const acct = await tx.$queryRaw`
    SELECT s.revision_mode::text AS mode FROM source_account a JOIN source s ON s.code = a.source_code
    WHERE a.id = ${job.account_id}::uuid FOR UPDATE OF a`
  const mode = acct[0].mode
  const data = rows.map((r) => ({ ...r, hash: contentHash(r.body) }))
  /** @type {RawInserted[]} */
  const ins = data.length
    ? await tx.$queryRaw`
      INSERT INTO raw_record (account_id, external_id, revision, revised_at, settled_on, occurred_at,
        business_day, amount_won, metrics, groups, content_hash, body, job_id, lease_no)
      SELECT ${job.account_id}::uuid, x.external_id, x.revision, x.revised_at, x.settled_on, x.occurred_at,
        x.business_day, x.amount_won, x.metrics, x.groups, decode(x.hash, 'hex'), x.body, ${job.id}::uuid,
        ${job.lease_no}
      FROM jsonb_to_recordset(${JSON.stringify(data)}::jsonb) AS x(external_id text, revision int,
        revised_at timestamptz, settled_on date, occurred_at timestamptz, business_day date,
        amount_won bigint, metrics jsonb, groups jsonb, hash text, body jsonb)
      ON CONFLICT (account_id, external_id, content_hash) DO NOTHING
      RETURNING id::text AS raw_id, external_id, revision, revised_at, business_day::text AS business_day,
        amount_won::text AS amount_won`
    : []
  const inserted = ins.length
  const deduped = data.length - inserted
  const v = await applyVersions(tx, ctx, job, attempts, mode, ins)
  return { data, inserted, deduped, v }
}

/**
 * @typedef {{ raw_id: string, external_id: string, revision: number | null, revised_at: Date | null,
 *   business_day: string, amount_won: string }} RawInserted
 */

/**
 * 6 · 7단계: 새로 들어간 원본을 외부 ID마다 지금 판과 견줘(판 규칙 — versions.mjs) 지금 판 · 충돌을 고치고,
 * 판이 바뀐 날(옛 날 · 새 날)의 집계를 지금 판에서 다시 만든다
 * @param {Tx} tx
 * @param {Ctx} ctx
 * @param {Job} job
 * @param {number} attempts
 * @param {import("./versions.mjs").Mode} mode
 * @param {RawInserted[]} ins
 */
async function applyVersions(tx, ctx, job, attempts, mode, ins) {
  if (ins.length === 0) return { changed: 0, stale: 0, conflicts: 0 }
  const toV = (/** @type {RawInserted} */ r) => ({
    raw_id: r.raw_id,
    revision: r.revision,
    revised_at: r.revised_at ? new Date(r.revised_at).toISOString() : null,
    business_day: r.business_day,
    amount_won: r.amount_won,
  })
  /** @type {Map<string, import("./versions.mjs").Version[]>} */
  const byId = new Map()
  for (const r of ins)
    byId.set(r.external_id, [...(byId.get(r.external_id) ?? []), toV(r)])
  /** @type {(RawInserted & { external_id: string })[]} */
  const cur = await tx.$queryRaw`
    SELECT cv.external_id, cv.raw_id::text AS raw_id, r.revision, r.revised_at,
      cv.business_day::text AS business_day, cv.amount_won::text AS amount_won
    FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
    WHERE cv.account_id = ${job.account_id}::uuid AND cv.external_id = ANY(${[...byId.keys()]})`
  const curById = new Map(cur.map((c) => [c.external_id, toV(c)]))
  /** @type {{ external_id: string, raw_id: string, business_day: string, amount_won: string }[]} */
  const takes = []
  /** @type {{ external_id: string, current: string, incoming: string, rule: string, detail: Record<string, unknown> }[]} */
  const conflicts = []
  /** @type {Set<string>} */
  const days = new Set()
  let stale = 0
  for (const [id, list] of byId) {
    const d = decide(mode, curById.get(id) ?? null, list)
    stale += d.stale
    for (const c of d.conflicts)
      conflicts.push({
        external_id: id,
        current: c.current.raw_id,
        incoming: c.incoming.raw_id,
        rule: c.rule,
        detail: {
          external_id: id,
          rule: c.rule,
          current: {
            raw_id: c.current.raw_id,
            amount_won: c.current.amount_won,
            revision: c.current.revision,
            revised_at: c.current.revised_at,
          },
          incoming: {
            raw_id: c.incoming.raw_id,
            amount_won: c.incoming.amount_won,
            revision: c.incoming.revision,
            revised_at: c.incoming.revised_at,
          },
        },
      })
    if (d.take) {
      takes.push({ external_id: id, ...d.take })
      days.add(d.take.business_day)
      if (d.current) days.add(d.current.business_day)
    }
  }
  if (takes.length)
    await tx.$executeRaw`
      INSERT INTO current_version (account_id, external_id, raw_id, business_day, amount_won, decided_by, updated_at)
      SELECT ${job.account_id}::uuid, x.external_id, x.raw_id, x.business_day, x.amount_won, ${RULE_NO[mode]},
        clock_timestamp()
      FROM jsonb_to_recordset(${JSON.stringify(takes)}::jsonb)
        AS x(external_id text, raw_id bigint, business_day date, amount_won bigint)
      ON CONFLICT (account_id, external_id) DO UPDATE SET raw_id = excluded.raw_id,
        business_day = excluded.business_day, amount_won = excluded.amount_won,
        decided_by = excluded.decided_by, updated_at = excluded.updated_at`
  let newConflicts = 0
  if (conflicts.length) {
    /** @type {{ current_raw_id: string, incoming_raw_id: string }[]} */
    const added = await tx.$queryRaw`
      INSERT INTO version_conflict (account_id, external_id, current_raw_id, incoming_raw_id, rule, job_id)
      SELECT ${job.account_id}::uuid, x.external_id, x.current, x.incoming, x.rule::conflict_rule, ${job.id}::uuid
      FROM jsonb_to_recordset(${JSON.stringify(conflicts)}::jsonb)
        AS x(external_id text, current bigint, incoming bigint, rule text)
      ON CONFLICT (current_raw_id, incoming_raw_id) DO NOTHING
      RETURNING current_raw_id::text, incoming_raw_id::text`
    newConflicts = added.length
    const j = { ...job, attempts }
    for (const a of added) {
      const c = conflicts.find(
        (x) =>
          x.current === a.current_raw_id && x.incoming === a.incoming_raw_id,
      )
      await event(tx, ctx, j, "conflict", {
        errorType: "version_conflict",
        detail: c?.detail ?? {},
      })
    }
  }
  if (days.size) await rebuildTotals(tx, job.account_id, [...days])
  return { changed: takes.length, stale, conflicts: newConflicts }
}

/**
 * 7단계: 그 날들의 집계(daily_total)와 묶음 집계(daily_group_total — 결정 7-3 ①)를 지금 판에서 다시 만든다
 * (줄이 없어진 날 · 묶음은 지움). 잠정 = 그날 매체 G partial 줄이 있음(오늘의 잠정은 읽을 때 정함 — D-019)
 * @param {Tx} tx
 * @param {string} accountId
 * @param {string[]} days 한국 날짜 'YYYY-MM-DD'
 */
export async function rebuildTotals(tx, accountId, days) {
  // 은행 · 정산서 계정은 집계를 만들지 않는다(통합 매출에 섞이지 않음 — 결정 D-047)
  /** @type {{ kind: string }[]} */
  const k = await tx.$queryRaw`
    SELECT s.kind::text AS kind FROM source_account a JOIN source s ON s.code = a.source_code
    WHERE a.id = ${accountId}::uuid`
  if (!AGGREGATED_KINDS.includes(k[0]?.kind ?? "")) return
  await tx.$executeRawUnsafe(
    `INSERT INTO daily_total (account_id, business_day, amount_won, item_count, cancelled_count, impressions, clicks,
      provisional, updated_at)
    SELECT cv.account_id, cv.business_day, sum(cv.amount_won), ${ITEM_COUNT_SQL},
      (count(*) FILTER (WHERE r.groups->0->>'status' = 'cancelled'))::int,
      sum(coalesce((r.metrics->>'impressions')::bigint, 0)), sum(coalesce((r.metrics->>'clicks')::bigint, 0)),
      coalesce(bool_or(r.metrics->>'status' = 'partial'), false), clock_timestamp()
    FROM current_version cv JOIN raw_record r ON r.id = cv.raw_id
    WHERE cv.account_id = $1::uuid AND cv.business_day = ANY($2::date[])
    GROUP BY cv.account_id, cv.business_day
    ON CONFLICT (account_id, business_day) DO UPDATE SET amount_won = excluded.amount_won,
      item_count = excluded.item_count, cancelled_count = excluded.cancelled_count, impressions = excluded.impressions, clicks = excluded.clicks,
      provisional = excluded.provisional, updated_at = excluded.updated_at`,
    accountId,
    days,
  )
  await tx.$executeRaw`
    DELETE FROM daily_total t
    WHERE t.account_id = ${accountId}::uuid AND t.business_day = ANY(${days}::date[])
      AND NOT EXISTS (SELECT 1 FROM current_version cv
        WHERE cv.account_id = t.account_id AND cv.business_day = t.business_day)`
  // 묶음 집계: 그 날들을 지우고 다시 넣음(같은 트랜잭션 · 계정 행 잠금 안)
  await tx.$executeRaw`
    DELETE FROM daily_group_total
    WHERE account_id = ${accountId}::uuid AND business_day = ANY(${days}::date[])`
  await tx.$executeRawUnsafe(
    `INSERT INTO daily_group_total (account_id, business_day, group_kind, group_key, group_name, status, amount_won,
       orig_amount_won, item_count, quantity, impressions, clicks, reported_value_won, updated_at)
     SELECT account_id, business_day, group_kind::group_kind, group_key, group_name, status::order_status,
       amount_won, orig_amount_won, item_count, quantity, impressions, clicks, reported_value_won, clock_timestamp()
     FROM (${GROUPS_FROM_CURRENT}) g
     WHERE g.account_id = $1::uuid AND g.business_day = ANY($2::date[])`,
    accountId,
    days,
  )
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
    // 성공하면 연속 실패를 0으로(저절로 멈춤의 셈 — 결정 8-3 ①)
    await mergeWatermark(tx, job.account_id, watermark)
    await tx.$executeRaw`
      UPDATE source_account SET consecutive_failures = 0 WHERE id = ${job.account_id}::uuid`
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
    if (final) await failedFinal(tx, ctx, { ...job, attempts }, err.type)
    return final ? "failed_final" : "retry_wait"
  })
}

/**
 * 작업을 끝내 실패로 적는 트랜잭션 안에서(가져가기의 최대 횟수 · fail): 확인함을 비우고(다시 셈 — 결정 8-1 ①),
 * 계정 행을 잠가 연속 실패 +1 → 기준에 닿고 아직 멈추지 않았으면 저절로 멈춤 · 행동 기록 · 사건 · 알림(결정 8-3 ①).
 * 잠금 순서는 늘 작업 → 계정. 두 실행이 같은 계정을 함께 세도 행 잠금으로 한 번씩(T-72)
 * @param {Tx} tx
 * @param {Ctx} ctx
 * @param {Job} job 시도 횟수는 끝내 실패로 적은 값
 * @param {string} errorType
 */
async function failedFinal(tx, ctx, job, errorType) {
  await tx.$executeRaw`
    UPDATE collect_job SET acked_at = NULL, acked_by = NULL WHERE id = ${job.id}::uuid`
  /** @type {{ failures: number, threshold: number, paused: boolean }[]} */
  const acct = await tx.$queryRaw`
    UPDATE source_account SET consecutive_failures = consecutive_failures + 1
    WHERE id = ${job.account_id}::uuid
    RETURNING consecutive_failures AS failures, auto_pause_threshold AS threshold, paused_at IS NOT NULL AS paused`
  const a = acct[0]
  const label = await accountLabel(tx, job.account_id)
  // 몇 번째 끝내 실패인가 — 부르는 두 곳 모두 이 트랜잭션에서 failed_final 사건을 먼저 적는다. 시도 횟수는 다시 돌리기 · 다시 연결이
  // 0으로 되돌리므로 키에 쓰면 다시 돌린 작업의 둘째 끝내 실패 알림이 첫째와 겹쳐 오지 않았다(블랙박스 채점 1회차 대조)
  /** @type {{ n: number }[]} */
  const round = await tx.$queryRaw`
    SELECT count(*)::int AS n FROM job_event WHERE job_id = ${job.id}::uuid AND type = 'failed_final'`
  await notify(tx, {
    kind: "job_failed_final",
    idemKey: `job_failed_final:${job.id}:${round[0]?.n ?? 1}`,
    subject: { job: job.id, account: job.account_id, error_type: errorType },
    title: `수집 끝내 실패 — ${label}`,
    body: `오류 유형 ${errorType} · 시도 ${job.attempts}번. 수집 기록에서 다시 돌리거나 확인함을 누르십시오.`,
  })
  if (!a || a.paused || a.failures < a.threshold) return
  /** @type {{ at: Date }[]} */
  const paused = await tx.$queryRaw`
    UPDATE source_account SET paused_at = clock_timestamp(), paused_by = 'system', pause_reason = 'auto'
    WHERE id = ${job.account_id}::uuid AND paused_at IS NULL
    RETURNING paused_at AS at`
  if (!paused[0]) return
  const detail = {
    accountId: job.account_id,
    failures: a.failures,
    threshold: a.threshold,
    jobId: job.id,
  }
  await tx.$executeRaw`
    INSERT INTO operator_action (operator_id, occurred_at, request_id, kind, detail)
    VALUES ('system', clock_timestamp(), ${ctx.requestId}, 'source.auto_paused', ${JSON.stringify(detail)}::jsonb)`
  await event(tx, ctx, job, "auto_paused", {
    errorType,
    detail: { failures: a.failures, threshold: a.threshold },
  })
  await notify(tx, {
    kind: "source_auto_paused",
    idemKey: `source_auto_paused:${job.account_id}:${paused[0].at.toISOString()}`,
    subject: { account: job.account_id, job: job.id },
    title: `연결 자동 멈춤 — ${label}`,
    body: `${a.failures}번 잇달아 끝내 실패해 수집을 멈췄습니다(기준 ${a.threshold}번). 연결 설정에서 다시 켜십시오.`,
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
 * 추적 칸: 발생 시각(clock_timestamp — 기본값 now()는 트랜잭션 시작 시각이라 같은 트랜잭션의 복구 시각보다 앞섬 · R-325) · 요청 ID · 고객사 ID · 작업 ID · 임대 번호 · 오류 유형 · 재시도 횟수(· 복구 시각은 나중에)
 * @param {Tx} q
 * @param {Ctx} ctx
 * @param {{ id: string, lease_no: number, attempts: number }} job
 * @param {string} type
 * @param {{ errorType?: string | null, detail?: Record<string, unknown> }} [o]
 */
async function event(q, ctx, job, type, o = {}) {
  await q.$executeRaw`
    INSERT INTO job_event (occurred_at, request_id, tenant, job_id, lease_no, type, error_type, attempts, detail)
    VALUES (clock_timestamp(), ${ctx.requestId}, ${ctx.tenant}, ${job.id}::uuid, ${job.lease_no}, ${type}::job_event_type,
      ${o.errorType ?? null}, ${job.attempts}, ${JSON.stringify(o.detail ?? {})}::jsonb)`
}
