// 수집 작업 읽기. 데이터 접근 층은 고객사 인자를 받지 않고 세션의 DB만 쓴다 —
// 다른 고객사의 ID는 내 DB에 없으므로 「없음」이 된다(남의 것인지 알리지 않음 · E14)
import type { Session } from "../auth/session-core"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getJob(s: Pick<Session, "db">, id: string) {
  if (!UUID.test(id)) return null
  return s.db.collect_job.findUnique({ where: { id } })
}
