// SC-3 수집 로그(docs/spec/screens.md · 시안 B app/design/sian/screens/collect.tsx · 먼저 순서 8)
// 머리(다음 예약 · 지금 수집 · 기간 다시 수집 · 처음부터 다시 받기 · 내려받기) → 경고 띠(끝내 실패 · 멈춘 연결) →
// 오늘 실행 막대 → 실행 목록(거르기 · 사람 행동 줄 · 쪽 넘김) → 확인 필요. 칸마다 따로 읽어 못 읽은 칸만 다시 시도
import { dateTimeText } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { requireSession } from "@/lib/auth/guard"
import { checksPageOf, listChecks, type ChecksPage } from "@/lib/data/checks"
import { getJobDetail } from "@/lib/data/job"
import { faultOfCode } from "@/lib/faults/catalog.mjs"
import { latestRun } from "@/lib/data/jobs"
import {
  collectAlerts,
  listRuns,
  nextSchedule,
  runFilterOf,
  todayHours,
  type RunRow,
} from "@/lib/data/runs"
import { kstToday } from "@/lib/sales/query"
import { CollectView, type RunView } from "./collect-view"
import type { DrawerJob } from "./job-drawer"
import { jobViewOf, tookText } from "./job-view"

export const dynamic = "force-dynamic"
// 「지금 수집」 · 다시 수집 Server Action이 이 경로에서 돈다 — after() 처리도 같은 함수 한도(300초) 안
export const maxDuration = 300

const T = COPY.screens.collect.table

/** 사람 행동 줄의 「무엇」 — 사고 스위치는 켬 · 끔과 사고 번호까지 */
function actionWhat(r: Extract<RunRow, { type: "action" }>) {
  if (r.kind === "fault.set") {
    const f = faultOfCode(String(r.detail.fault ?? ""))
    return T.faultSet(r.detail.on === true, f ? `${f.id} ${f.name}` : "—")
  }
  if (r.kind === "fault.clear")
    return T.faultClear(Number(r.detail.cleared ?? 0))
  if (r.kind === "source.auto_paused")
    return T.autoPaused(Number(r.detail.failures ?? 0))
  if (r.kind === "file.upload" || r.kind === "file.rows")
    return T.fileRows(
      T.action[r.kind],
      Number(r.detail.rows ?? 0),
      Number(r.detail.inserted ?? 0),
    )
  return T.action[r.kind]
}

/** 서버에서 화면 글로 — 브라우저 시간대와 무관하게 같은 글 */
function viewOf(r: RunRow): RunView {
  const at = dateTimeText(r.at)
  if (r.type === "action")
    return {
      type: "action",
      id: r.id,
      at,
      trigger: T.actionText(r.who, actionWhat(r), r.target),
    }
  const name = T.triggerFilter[r.trigger]
  return {
    type: "run",
    id: r.id,
    at,
    trigger: r.who ? T.by(name, r.who) : name,
    jobs: r.jobs,
    fetched: r.fetched,
    inserted: r.inserted,
    deduped: r.deduped,
    stale: r.stale,
    retries: r.retries,
    pastFinal: r.pastFinal,
    took:
      r.state === "running" || r.state === "wait"
        ? T.runningTook(tookText(r.tookMs))
        : tookText(r.tookMs),
    state: r.state,
    open: r.open,
    jobId: r.jobId,
  }
}

/** 주소의 ?job= → 서랍 내용(없음 · 남의 작업은 같은 「찾을 수 없음」 — E14 · 못 읽으면 서랍만 다시 시도) */
async function drawerJob(
  s: Awaited<ReturnType<typeof requireSession>>,
  id: string | string[] | undefined,
): Promise<DrawerJob | null> {
  const v = Array.isArray(id) ? id[0] : id
  if (!v) return null
  try {
    const d = await getJobDetail(s, v)
    return d ? jobViewOf(d) : { notFound: true }
  } catch (e) {
    console.error("작업 상세 읽기 실패", e)
    return { loadError: true }
  }
}

const failSoft =
  (what: string) =>
  (e: unknown): { error: true } => {
    console.error(`${what} 읽기 실패`, e)
    return { error: true }
  }

export default async function CollectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const s = await requireSession("/collect")
  const sp = await searchParams
  const filter = runFilterOf(sp)
  const page = checksPageOf(sp.checks)
  const [{ last, active }, alerts, runs, hours, checks, job] =
    await Promise.all([
      latestRun(s),
      collectAlerts(s),
      listRuns(s, filter).catch(failSoft("실행 목록")),
      todayHours(s).catch(failSoft("오늘 실행")),
      // 「확인 필요」를 못 읽어도 머리는 보인다(이 칸만 다시 시도)
      listChecks(s, page).catch(failSoft("확인 필요")) as Promise<
        ChecksPage | { error: true }
      >,
      drawerJob(s, sp.job),
    ])
  return (
    <CollectView
      viewer={s.role === "viewer"}
      today={kstToday()}
      next={dateTimeText(nextSchedule())}
      active={active}
      alerts={alerts}
      filter={filter}
      runs={
        "error" in runs
          ? runs
          : { ...runs, rows: runs.rows.map(viewOf), filter: runs.filter }
      }
      hours={hours}
      checks={checks}
      job={job}
      last={
        last && {
          trigger: COPY.screens.collect.trigger[last.kind],
          at: dateTimeText(last.receivedAt),
          jobs: last.jobs,
          done: last.done,
          inFlight: last.inFlight,
          retry: last.retry,
          failed: last.failed,
        }
      }
    />
  )
}
