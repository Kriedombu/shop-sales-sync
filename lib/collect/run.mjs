// 한 실행(docs/spec/data-model.md 「한 실행」): 고객사들을 동시에 돌되 고객사마다 따로 실패를 받고(REQ-14),
// 고객사 안에서는 작업을 하나씩 가져가 페이지 단위로 처리한다. 예산이 끝나면 쥔 작업을 내려놓는다.
// 예약이 불렸다는 것과 수집이 끝났다는 것은 다르다 — 결과는 큐의 상태로 판정한다
import { randomUUID } from "node:crypto"
import {
  DUPLICATE_PAGE_RETRIES,
  JOBS_PER_RUN,
  PAGE_START_LIMIT_MS,
  REQUEST_TIMEOUT_MS,
} from "./config.mjs"
import {
  CollectError,
  isDbUnavailable,
  JobCancelled,
  LeaseLost,
} from "./errors.mjs"
import {
  claim,
  enqueue,
  fail,
  finish,
  waitingCount,
  writePage,
  yieldJob,
} from "./queue.mjs"
import { ADAPTERS, loadAccount, signature } from "./sources.mjs"
import { afterRun } from "../notify/after-run.mjs"
import { recomputeRecon } from "../recon/recompute.mjs"

/**
 * @typedef {import("@prisma/client").PrismaClient} Db
 * @typedef {import("./queue.mjs").Job} Job
 * @typedef {{
 *   db: Db, tenant: string, requestId: string, workerId: string, baseUrl: string,
 *   pageStartAt: number, deadlineAt: number, timeoutMs: number, maxJobs: number,
 *   sleep: (ms: number) => Promise<void>, runKind: string, afterRun: boolean,
 * }} RunCtx
 * @typedef {"done" | "yielded" | "retry_wait" | "failed_final" | "lost" | "cancelled"} JobOutcome
 */

const realSleep = (/** @type {number} */ ms) =>
  new Promise((r) => setTimeout(r, ms))

/**
 * 시간 값(결정 5-1 ①): 주소 · Server Action은 정한 값으로 부르고, 시험만 짧게 넘긴다
 * @typedef {{ startedAt?: number, pageStartMs?: number, runLimitMs?: number, timeoutMs?: number,
 *   maxJobs?: number, sleep?: (ms: number) => Promise<void>, workerId?: string, baseUrl?: string,
 *   runKind?: string, afterRun?: boolean }} RunOptions
 *   runKind: 실행 끝 단계에 넘길 종류(예약이면 정기 보고 — 기본 manual) · afterRun: false면 실행 끝 단계를 건너뜀(시험)
 */

/**
 * @param {Db} db
 * @param {string} tenant
 * @param {string} requestId
 * @param {RunOptions} o
 * @returns {RunCtx}
 */
export function runContext(db, tenant, requestId, o = {}) {
  const startedAt = o.startedAt ?? Date.now()
  const baseUrl = o.baseUrl ?? process.env.MOCK_BASE_URL
  if (!baseUrl) throw new Error("MOCK_BASE_URL이 없음")
  return {
    db,
    tenant,
    requestId,
    workerId: o.workerId ?? `w-${randomUUID().slice(0, 8)}`,
    baseUrl,
    pageStartAt: startedAt + (o.pageStartMs ?? PAGE_START_LIMIT_MS),
    deadlineAt: startedAt + (o.runLimitMs ?? 300_000),
    timeoutMs: o.timeoutMs ?? REQUEST_TIMEOUT_MS,
    maxJobs: o.maxJobs ?? JOBS_PER_RUN,
    sleep: o.sleep ?? realSleep,
    runKind: o.runKind ?? "manual",
    afterRun: o.afterRun ?? true,
  }
}

/**
 * 고객사 하나의 큐를 돈다: 예산 · 작업 수 안에서 하나씩 가져가 처리
 * @param {RunCtx} ctx
 */
export async function runTenant(ctx) {
  /** @type {Record<JobOutcome, number>} */
  const out = {
    done: 0,
    yielded: 0,
    retry_wait: 0,
    failed_final: 0,
    lost: 0,
    cancelled: 0,
  }
  for (let n = 0; n < ctx.maxJobs; n++) {
    if (Date.now() >= ctx.pageStartAt) break
    const job = await claim(ctx.db, ctx)
    if (!job) break
    out[await processJob(ctx, job)]++
  }
  // 실행 끝: 이상 감지 · (예약) 정기 보고 · 웹훅 보내기 — 실패해도 수집 결과는 그대로(먼저 순서 8 · 결정 8-4 ①)
  const notified = ctx.afterRun
    ? await afterRun(ctx.db, {
        kind: ctx.runKind,
        log: (line) => console.error(`collect ${ctx.requestId} ${line}`),
      })
    : null
  return { ...out, waiting: await waitingCount(ctx.db), notified }
}

/**
 * 작업 하나: 페이지마다 받기(트랜잭션 밖) → 쓰기(한 트랜잭션) · 커서가 끝나면 끝
 * @param {RunCtx} ctx
 * @param {Job} job
 * @returns {Promise<JobOutcome>}
 */
export async function processJob(ctx, job) {
  const account = await loadAccount(ctx.db, job.account_id)
  const adapter = ADAPTERS[account.source_code]
  if (!adapter) throw new Error(`모르는 곳 ${account.source_code}`)
  /** @type {import("./http.mjs").HttpCtx} */
  const http = {
    baseUrl: ctx.baseUrl,
    timeoutMs: ctx.timeoutMs,
    remainingMs: () => ctx.deadlineAt - Date.now(),
    sleep: ctx.sleep,
  }
  const sc = {
    db: ctx.db,
    http,
    account,
    auth: adapter.auth(ctx.db, http, account),
  }
  /** @type {Record<string, unknown>} */
  let cursor =
    job.cursor && Object.keys(job.cursor).length > 0
      ? resumeCursor(adapter, job.cursor)
      : adapter.start(job, account, Date.now())
  try {
    for (;;) {
      if (Date.now() >= ctx.pageStartAt) {
        await yieldJob(ctx.db, ctx, job)
        return "yielded"
      }
      /** @type {import("./sources.mjs").Page} */
      let page
      http.notes = []
      try {
        page = await fetchChecked(sc, adapter, cursor)
        page.notes = [...new Set([...page.notes, ...http.notes])]
      } catch (e) {
        if (!(e instanceof CollectError)) throw e
        return /** @type {JobOutcome} */ (await fail(ctx.db, ctx, job, e))
      }
      const next = nextCursor(cursor, page)
      await writePage(ctx.db, ctx, job, {
        rows: page.rows,
        cursorBefore: cursor,
        cursorAfter: next ?? { ...cursor, done: true },
        notes: page.notes,
        gap: page.gap ?? null,
      })
      if (!next) {
        await finish(ctx.db, ctx, job, adapter.watermark(cursor, Date.now()))
        await afterJobRecon(ctx, account.source_code)
        return "done"
      }
      cursor = next
    }
  } catch (e) {
    if (e instanceof LeaseLost) return "lost"
    if (e instanceof JobCancelled) return "cancelled"
    throw e
  }
}

/** 입금 대조를 다시 셀 곳(은행 · 정산서 · 정산서 줄과 견주는 판매 곳 — 뒤 순서 13 · 결정 D-047) */
export const RECON_TRIGGER = /^(bank|settle|mall)-/

/**
 * 작업이 끝난 뒤 짧은 트랜잭션으로 대조를 다시 셈. 실패해도 수집 결과는 그대로(다음 작업 끝에 다시 셈)
 * @param {RunCtx} ctx
 * @param {string} source
 */
async function afterJobRecon(ctx, source) {
  if (!RECON_TRIGGER.test(source)) return
  try {
    await recomputeRecon(ctx.db)
  } catch (e) {
    const code =
      /** @type {any} */ (e)?.code ?? /** @type {any} */ (e)?.name ?? "unknown"
    console.error(`collect ${ctx.requestId} recon 다시 셈 실패 ${code}`)
  }
}

/**
 * 끊긴 작업을 다시 가져갈 때의 커서: 곳이 겹쳐 받기를 정했으면(P — k−1쪽) 그 커서로.
 * 겹쳐 받는 첫 페이지는 앞서 넣은 페이지와 같으므로 같은 페이지 중복(F06)으로 보지 않게 그 서명을 지운다
 * @param {import("./sources.mjs").Adapter} adapter
 * @param {Record<string, unknown>} saved
 */
export function resumeCursor(adapter, saved) {
  if (!adapter.resume || saved.done) return saved
  const cur = adapter.resume(saved)
  if (cur === saved) return saved
  return {
    ...cur,
    prev_sig: null,
    first_sig: Number(cur.page) === 1 ? null : (cur.first_sig ?? null),
  }
}

/**
 * 받은 페이지 다음의 커서: 이 페이지 서명(prev_sig)과 그 기간의 첫 페이지 서명(first_sig)을 싣는다 —
 * 같은 페이지 중복 응답(F06)이 바로 앞 페이지나 첫 페이지를 다시 줄 때 알아챔. 다른 기간으로 넘어가면 첫 페이지 서명을 비움
 * @param {Record<string, unknown>} cursor
 * @param {{ ids: string[], next: Record<string, unknown> | null }} page
 * @returns {Record<string, unknown> | null}
 */
export function nextCursor(cursor, page) {
  if (!page.next) return null
  const sig = page.ids.length ? signature(page.ids) : null
  return {
    ...page.next,
    prev_sig: sig,
    first_sig: segmentChanged(cursor, page.next)
      ? null
      : (cursor.first_sig ?? sig),
  }
}

/** 다음 커서가 다른 기간(덮은 끝 다음 구간 · 커서 만료로 처음부터)으로 넘어갔는지 */
function segmentChanged(
  /** @type {Record<string, unknown>} */ cur,
  /** @type {Record<string, unknown>} */ next,
) {
  for (const k of ["from", "since", "start", "seg_since", "restarts", "day"])
    if (k in next && next[k] !== cur[k]) return true
  return false
}

/**
 * 한 페이지 받기 + 같은 페이지 중복 알아채기(F06 · E): 바로 앞 페이지나 그 기간의 첫 페이지와 외부 ID 목록이 같으면
 * 넣지 않고 같은 요청을 한 번 더 → 또 같으면 작업 실패 한 번. 커서를 넘기지 않는다(넘기면 그 페이지의 진짜 내용을 놓침)
 * @param {import("./sources.mjs").SourceCtx} sc
 * @param {import("./sources.mjs").Adapter} adapter
 * @param {Record<string, unknown>} cursor
 */
export async function fetchChecked(sc, adapter, cursor) {
  for (let i = 0; i <= DUPLICATE_PAGE_RETRIES; i++) {
    const page = await adapter.page(sc, cursor)
    const sig = page.ids.length ? signature(page.ids) : null
    const dup =
      sig !== null && (sig === cursor.prev_sig || sig === cursor.first_sig)
    if (!dup) return page
  }
  throw new CollectError("duplicate_page")
}

/**
 * 예약 · 지금 수집의 한 실행: 고객사마다 작업을 넣고(예약) 큐를 돈다. 고객사 하나의 실패는 그 고객사의 결과로만
 * @param {{ tenants: string[], dbFor: (tenant: string) => Db, kind: "cron" | "manual", requestId: string,
 *   scheduleHeader?: string | null, options?: RunOptions, log?: (line: string) => void }} o
 */
export async function runCollect(o) {
  const startedAt = Date.now()
  const settled = await Promise.allSettled(
    o.tenants.map(async (tenant) => {
      const db = o.dbFor(tenant)
      const e =
        o.kind === "cron"
          ? await enqueue(db, {
              kind: "cron",
              requestId: o.requestId,
              scheduleHeader: o.scheduleHeader ?? null,
            })
          : { enqueued: 0 }
      const r = await runTenant(
        runContext(db, tenant, o.requestId, {
          startedAt,
          runKind: o.kind,
          ...o.options,
        }),
      )
      return {
        tenant,
        ok: true,
        enqueued: e.enqueued,
        done: r.done,
        waiting: r.waiting,
      }
    }),
  )
  return settled.map((s, i) => {
    if (s.status === "fulfilled") return s.value
    const err = s.reason
    const code =
      /** @type {any} */ (err)?.code ??
      /** @type {any} */ (err)?.name ??
      "unknown"
    o.log?.(`collect ${o.requestId} 고객사 ${o.tenants[i]} 실패 ${code}`)
    return {
      tenant: o.tenants[i],
      ok: false,
      error: isDbUnavailable(err) ? "db_unavailable" : "internal_error",
    }
  })
}
