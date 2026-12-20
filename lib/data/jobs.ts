// 수집 작업 읽기. 데이터 접근 층은 고객사 인자를 받지 않고 세션의 DB만 쓴다 —
// 다른 고객사의 ID는 내 DB에 없으므로 「없음」이 된다(남의 것인지 알리지 않음 · E14)
import type { Session } from "../auth/session-core"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getJob(s: Pick<Session, "db">, id: string) {
  if (!UUID.test(id)) return null
  return s.db.collect_job.findUnique({ where: { id } })
}

/** 수집 화면 머리가 이름을 아는 실행 종류(trigger_kind 전부 — 이름표는 app/copy.ts screens.collect.trigger) */
const HEAD_KINDS = [
  "cron",
  "manual",
  "recollect",
  "rerun",
  "resync",
  "file",
] as const

export type RunSummary = {
  kind: (typeof HEAD_KINDS)[number]
  receivedAt: string
  jobs: number
  done: number
  /** 지금 받는 중: 도는 작업 + 아직 한 번도 가져가지 않은 대기 작업(실행이 들어온 지 IN_FLIGHT_MS 안) */
  inFlight: number
  /** 재시도 대기 */
  retry: number
  failed: number
}

/**
 * 「수집 중」으로 보는 한도. 예산이 끝나 내려놓은 작업(queued · 한 번 가져간 적 있음)은 다음 실행이 이어 받으므로
 * 「수집 중」이 아니다(E04). 한 번도 가져가지 않은 대기 작업도 실행이 들어온 지 10분(한 실행의 시간 예산보다 김)이
 * 지나면 실행이 멈춘 것이라 다음 실행을 기다린다
 */
export const IN_FLIGHT_MS = 10 * 60_000

/**
 * 수집 화면 머리: 작업을 넣은 마지막 「깨웠다」 기록과 그 작업들의 상태 · 아직 끝나지 않은 작업 수.
 * 겹친 예약 · 「이미 수집 중」 누름은 작업 0개 기록을 남기므로 그것을 마지막 실행으로 읽지 않는다(돌고 있는 실행을 가림)
 */
export async function latestRun(
  s: Pick<Session, "db">,
): Promise<{ last: RunSummary | null; active: number }> {
  const t = await s.db.trigger_log.findFirst({
    // 작업을 가진 기록만 — 다시 돌리기(rerun)는 원래 실행의 작업을 되살려 제 작업이 없다(「0개 중 0개」로 보이지 않게)
    where: { jobs: { some: {} }, kind: { in: [...HEAD_KINDS] } },
    orderBy: { received_at: "desc" },
    select: {
      kind: true,
      received_at: true,
      jobs: { select: { status: true, started_at: true } },
    },
  })
  const active = await s.db.collect_job.count({
    where: { status: { in: ["queued", "running", "retry_wait"] } },
  })
  if (!t) return { last: null, active }
  const by = (st: string[]) =>
    t.jobs.filter((j) => st.includes(j.status)).length
  return {
    last: {
      kind: t.kind as RunSummary["kind"], // 위 where가 HEAD_KINDS로 좁힘
      receivedAt: t.received_at.toISOString(),
      jobs: t.jobs.length,
      done: by(["done"]),
      inFlight: t.jobs.filter(
        (j) =>
          j.status === "running" ||
          (j.status === "queued" &&
            j.started_at === null &&
            Date.now() - t.received_at.getTime() < IN_FLIGHT_MS),
      ).length,
      retry: by(["retry_wait"]),
      failed: by(["failed_final"]),
    },
    active,
  }
}
