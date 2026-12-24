// SC-4 작업 상세 서랍 · SC-4.1 사건 줄 견본 데이터(LAYOUT_PREVIEW 쪽만) — 실제 부품에 넣어 상태 8종을 그림 판정 · e2e가 본다
import type { DrawerJob } from "@/app/(app)/collect/job-drawer"
import { jobViewOf } from "@/app/(app)/collect/job-view"
import type { EventRow, EventsPage, JobDetail } from "@/lib/data/job"
import { stepsOf } from "@/lib/data/job"

const JOB_ID = "7a2d3b50-0000-4000-8000-000000000002"
const RUN_ID = "6f1c2a40-0000-4000-8000-000000000002"
const LONG_REQ =
  "manual-2026-12-18T10:12:40.118Z-operator-demo-a-retry-after-reconnect-0007"

const base: JobDetail = {
  id: JOB_ID,
  triggerId: RUN_ID,
  requestId: "9f1c0a7e-3b2d-4e5f-8a9b-0c1d2e3f4a5b",
  kind: "manual",
  status: "failed_final",
  source: "모의몰 L",
  sourceCode: "mall-l",
  brand: "브랜드 A2",
  accountId: "8b3e4c60-0000-4000-8000-000000000001",
  windowFrom: "2026-12-11T15:00:00.000Z",
  windowTo: "2026-12-18T15:00:00.000Z",
  attempts: 1,
  maxAttempts: 5,
  pastFinal: { n: 0, lastError: null },
  leaseNo: 4,
  nextRunAt: null,
  createdAt: "2026-12-18T01:12:38.000Z",
  startedAt: "2026-12-18T01:12:40.000Z",
  finishedAt: "2026-12-18T01:20:41.000Z",
  pagesDone: 2,
  fetched: 200,
  inserted: 196,
  deduped: 4,
  lastError: "auth_invalid",
  cursor: { page: 3 },
  cancelRequested: false,
  acked: null,
  steps: stepsOf("failed_final", 2),
  pages: [
    {
      n: 1,
      fetched: 100,
      inserted: 98,
      deduped: 2,
      at: "2026-12-18T01:12:44.000Z",
      error: null,
      notes: [],
    },
    {
      n: 2,
      fetched: 100,
      inserted: 98,
      deduped: 2,
      at: "2026-12-18T01:12:47.000Z",
      error: null,
      // 넘어간 오류의 사건 문장(F03 · D-038)
      notes: ["http_5xx"],
    },
    {
      n: 3,
      fetched: 0,
      inserted: 0,
      deduped: 0,
      at: "2026-12-18T01:20:41.000Z",
      error: "auth_invalid",
      notes: [],
    },
  ],
  siblings: [
    {
      id: "7a2d3b50-0000-4000-8000-000000000001",
      where: "모의몰 P · 브랜드 A2",
      status: "done",
    },
    { id: JOB_ID, where: "모의몰 L · 브랜드 A2", status: "failed_final" },
    {
      id: "7a2d3b50-0000-4000-8000-000000000003",
      where: "매체 G · 브랜드 A2",
      status: "running",
    },
  ],
}

/** 서랍 견본 — 상태 이름(job=) → 서랍 내용 */
export function drawerSample(state: string | undefined): DrawerJob | null {
  switch (state) {
    case undefined:
    case "":
      return null
    case "notfound":
      return { notFound: true }
    case "error":
      return { loadError: true }
    case "empty":
      return jobViewOf({
        ...base,
        status: "queued",
        attempts: 0,
        startedAt: null,
        finishedAt: null,
        pagesDone: 0,
        fetched: 0,
        inserted: 0,
        deduped: 0,
        lastError: null,
        cursor: {},
        steps: stepsOf("queued", 0),
        pages: [],
      })
    case "running":
      return jobViewOf({
        ...base,
        status: "retry_wait",
        attempts: 2,
        nextRunAt: "2026-12-18T01:50:41.000Z",
        finishedAt: null,
        lastError: "http_5xx",
        steps: stepsOf("retry_wait", 2),
      })
    case "many":
      return jobViewOf({
        ...base,
        pagesDone: 40,
        steps: stepsOf("failed_final", 40),
        pages: Array.from({ length: 41 }, (_, i) => ({
          n: i + 1,
          fetched: i === 40 ? 0 : 100,
          inserted: i === 40 ? 0 : 97,
          deduped: i === 40 ? 0 : 3,
          at: new Date(
            Date.parse("2026-12-18T01:12:44Z") + i * 3000,
          ).toISOString(),
          error: i === 40 ? "auth_invalid" : null,
          notes: [],
        })),
      })
    case "long":
      return jobViewOf({
        ...base,
        requestId: LONG_REQ,
        brand:
          "브랜드 A2(고객사 A 온라인 사업부 · 자사몰 외 위탁 판매 채널 묶음)",
        cursor: {
          cur: "eyJvcmRlcl9pZCI6IjI2MTIxNi0wMDEyLVBBUlRJQUwtUkVGVU5ELVJFVFJZIn0",
        },
      })
    case "acked":
      return jobViewOf({
        ...base,
        acked: { by: "김운영", at: "2026-12-18T02:00:00.000Z" },
      })
    default:
      return jobViewOf(base)
  }
}

const ev = (i: number, o: Partial<EventRow> = {}): EventRow => ({
  id: String(i),
  at: new Date(Date.parse("2026-12-18T01:12:40Z") + i * 3000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " "),
  requestId: base.requestId as string,
  tenant: "a",
  jobId: JOB_ID,
  leaseNo: 4,
  type: "page_done",
  errorType: null,
  attempts: 0,
  recoveredAt: null,
  detail: {},
  ...o,
})

const EVENTS: EventRow[] = [
  ev(0, { type: "claimed" }),
  ev(1),
  ev(2),
  ev(3, { type: "retry_scheduled", errorType: "http_5xx", attempts: 1 }),
  ev(4, { type: "claimed", leaseNo: 5, attempts: 1 }),
  ev(5, {
    type: "failed_final",
    errorType: "auth_invalid",
    attempts: 1,
    leaseNo: 5,
    recoveredAt: "2026-12-18 11:02:10",
  }),
]

/** 사건 줄 견본 — 상태 이름 → (작업 · 사건) */
export function eventsSample(state: string | undefined): {
  job: DrawerJob | null
  events: EventsPage | { error: true } | null
} {
  const job = drawerSample(state === "long" ? "long" : "fail")
  const page = (rows: EventRow[], total = rows.length): EventsPage => ({
    rows,
    total,
    page: 1,
    filter: { page: 1, group: "all", error: "", q: "" },
    errors: ["auth_invalid", "http_5xx"],
  })
  switch (state) {
    case "notfound":
      return { job: null, events: null }
    case "error":
      return { job, events: { error: true } }
    case "empty":
      return { job: drawerSample("empty"), events: page([]) }
    case "many":
      return {
        job,
        events: page(
          Array.from({ length: 50 }, (_, i) =>
            ev(
              i,
              i % 9 === 4
                ? { type: "retry_scheduled", errorType: "http_5xx" }
                : {},
            ),
          ),
          137,
        ),
      }
    case "long":
      return {
        job,
        events: page(EVENTS.map((e) => ({ ...e, requestId: LONG_REQ }))),
      }
    default:
      return { job, events: page(EVENTS) }
  }
}
