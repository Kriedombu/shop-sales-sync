// SC-3 수집 로그 실행 목록의 상태 견본(먼저 순서 8 · 8-D · 그림 판정용) — LAYOUT_PREVIEW=1일 때만 열린다.
// 실제 화면(app/(app)/collect)과 같은 부품(CollectView · RunsBlock · loading.tsx)에 견본 데이터를 넣는다.
// 주소 /layout-preview/collect/runs?state= 기본(없음 — 끝내 실패 · 멈춘 연결 띠 · 사람 행동 줄 포함) · empty · loading · error ·
// many · long · forbidden(조회자) · full(SC-3 전체 — 실행 목록 + 「확인 필요」 견본 줄 · D-020 다시 견주기 `pnpm d020:shots`). 창(기간 다시 수집 · 처음부터 · 취소 · 내려받기)은 실제 화면에서 눌러 연다(e2e)
// 작업 상세 서랍(SC-4)은 &job= fail(기본 견본) · empty · running · many · long · acked · notfound · error — 조회자는 state=forbidden과 함께
import { dateTimeText } from "kriedombu-ui"
import { CollectView, type RunView } from "@/app/(app)/collect/collect-view"
import Loading from "@/app/(app)/collect/loading"
import {
  RUN_FILTER_ALL,
  type CollectAlerts,
  type HourBar,
  type RunFilter,
} from "@/lib/data/runs"
import { checkRow } from "@/lib/data/checks"
import { BASE as CHECKS } from "../check-samples"
import { drawerSample } from "../job-samples"

const AT = (min: number) =>
  dateTimeText(
    new Date(Date.parse("2026-12-18T09:00:04Z") - min * 60000).toISOString(),
  )

const ALL: RunFilter = RUN_FILTER_ALL

const run = (
  i: number,
  o: Partial<Extract<RunView, { type: "run" }>> = {},
): RunView => ({
  type: "run",
  id: `6f1c2a40-0000-4000-8000-${String(i).padStart(12, "0")}`,
  at: AT(i * 360),
  trigger: "예약",
  jobs: 12,
  fetched: 12040 - i * 37,
  inserted: 11982 - i * 41,
  deduped: 58 + i,
  stale: i % 4 === 1 ? 3 : 0,
  retries: 0,
  pastFinal: 0,
  took: `3분 ${String(12 + i).padStart(2, "0")}초`,
  state: "ok",
  open: 0,
  jobId: `7a2d3b50-0000-4000-8000-${String(i).padStart(12, "0")}`,
  ...o,
})

const BASE: RunView[] = [
  run(0, {
    trigger: "지금 수집 — 김운영",
    took: "도는 중 · 41초",
    state: "running",
    open: 7,
    fetched: 2140,
    inserted: 2120,
    deduped: 20,
  }),
  {
    type: "action",
    id: "41",
    at: AT(20),
    trigger: "김운영 — 연결 멈춤 · 모의몰 O · 브랜드 A2",
  },
  run(1, { state: "partial", retries: 4, took: "8분 01초" }),
  run(2, { trigger: "기간 다시 수집 — 김운영", state: "fail", retries: 3 }),
  run(3, { state: "wait", retries: 1, took: "도는 중 · 12분 4초", open: 1 }),
  run(4, { trigger: "처음부터 다시 받기 — 김운영", state: "cancelled" }),
  // 끝내 실패한 뒤 다시 돌려 끝난 실행 — 실패 횟수 0 아래 「앞서 끝내 실패 1번」(R-350)
  run(5, { pastFinal: 1 }),
]

const HOURS: HourBar[] = Array.from({ length: 12 }, (_, i) => ({
  hour: String(i * 2).padStart(2, "0"),
  jobs: [0, 0, 0, 12, 2, 1, 0, 0, 0, 12, 0, 0][i],
  tone: (
    [
      null,
      null,
      null,
      "success",
      "warning",
      "danger",
      null,
      null,
      null,
      "accent",
      null,
      null,
    ] as const
  )[i],
}))

const ALERTS: CollectAlerts = {
  failed: {
    count: 1,
    where: "모의몰 L · 브랜드 A2",
    error: "auth_invalid",
    jobId: "7a2d3b50-0000-4000-8000-000000000002",
  },
  paused: 1,
  sources: [
    { value: "mall-p", label: "모의몰 P" },
    { value: "mall-c", label: "모의몰 C" },
    { value: "mall-o", label: "모의몰 O" },
    { value: "mall-l", label: "모의몰 L" },
    { value: "media-g", label: "매체 G" },
    { value: "media-m", label: "매체 M" },
  ],
  unchecked: 0,
}

const LONG_TRIGGER =
  "기간 다시 수집 — 김운영(고객사 A 운영팀 · 데이터 담당 · 12월 1일 - 12월 17일 다시 받기 요청 건)"

export default async function RunsPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; job?: string }>
}) {
  const { state, job } = await searchParams
  if (state === "loading") return <Loading />
  const empty = state === "empty"
  const rows =
    state === "many"
      ? Array.from({ length: 20 }, (_, i) =>
          i === 1 ? BASE[1] : run(i, { state: i % 7 === 3 ? "partial" : "ok" }),
        )
      : state === "long"
        ? BASE.map((r, i) => (i === 3 ? { ...r, trigger: LONG_TRIGGER } : r))
        : BASE
  return (
    <CollectView
      viewer={state === "forbidden"}
      today="2026-12-18"
      next={dateTimeText("2026-12-18T09:00:00Z")}
      active={empty ? 0 : 8}
      alerts={
        empty
          ? {
              ...ALERTS,
              failed: { count: 0, where: null, error: null, jobId: null },
              paused: 0,
            }
          : state === "long"
            ? {
                ...ALERTS,
                failed: {
                  count: 1,
                  where:
                    "모의몰 L · 브랜드 A1(고객사 A 온라인 사업부 · 자사몰 외 위탁 판매 채널 묶음)",
                  error: "http_5xx",
                  jobId: "7a2d3b50-0000-4000-8000-000000000002",
                },
              }
            : ALERTS
      }
      filter={ALL}
      runs={
        state === "error"
          ? { error: true }
          : empty
            ? { rows: [], total: 0, page: 1, filter: ALL }
            : {
                rows,
                total: state === "many" ? 47 : rows.length,
                page: 1,
                filter: ALL,
              }
      }
      hours={state === "error" ? { error: true } : HOURS}
      checks={
        state === "full"
          ? { rows: CHECKS.map(checkRow), total: CHECKS.length, page: 1 }
          : { rows: [], total: 0, page: 1 }
      }
      job={drawerSample(job)}
      last={
        empty
          ? null
          : {
              trigger: "지금 수집",
              at: AT(0),
              // 견본은 3초 다시 읽기를 돌리지 않는다(inFlight 0 — 시험의 networkidle이 흔들리지 않게)
              jobs: 12,
              done: 11,
              inFlight: 0,
              retry: 0,
              failed: 1,
            }
      }
    />
  )
}
