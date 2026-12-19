// 수집 작업 읽기. 데이터 접근 층은 고객사 인자를 받지 않고 세션의 DB만 쓴다 —
// 다른 고객사의 ID는 내 DB에 없으므로 「없음」이 된다(남의 것인지 알리지 않음 · E14)
import type { Session } from "../auth/session-core"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getJob(s: Pick<Session, "db">, id: string) {
  if (!UUID.test(id)) return null
  return s.db.collect_job.findUnique({ where: { id } })
}

/** 수집 화면 머리가 이름을 아는 실행 종류. 먼저 순서 8의 resync · file은 그 화면 단계(8-D)에서 이름표와 함께 더한다 —
 *  지금 앱에는 그 실행을 만드는 버튼이 없다(Server Actions는 화면 단계에서 연결) */
const HEAD_KINDS = ["cron", "manual", "recollect", "rerun"] as const

export type RunSummary = {
  kind: (typeof HEAD_KINDS)[number]
  receivedAt: string
  jobs: number
  done: number
  waiting: number
  failed: number
}

/**
 * 수집 화면 머리: 작업을 넣은 마지막 「깨웠다」 기록과 그 작업들의 상태 · 아직 끝나지 않은 작업 수.
 * 겹친 예약 · 「이미 수집 중」 누름은 작업 0개 기록을 남기므로 그것을 마지막 실행으로 읽지 않는다(돌고 있는 실행을 가림)
 */
export async function latestRun(
  s: Pick<Session, "db">,
): Promise<{ last: RunSummary | null; active: number }> {
  const t = await s.db.trigger_log.findFirst({
    where: { enqueued: { gt: 0 }, kind: { in: [...HEAD_KINDS] } },
    orderBy: { received_at: "desc" },
    select: {
      kind: true,
      received_at: true,
      jobs: { select: { status: true } },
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
      waiting: by(["queued", "running", "retry_wait"]),
      failed: by(["failed_final"]),
    },
    active,
  }
}
