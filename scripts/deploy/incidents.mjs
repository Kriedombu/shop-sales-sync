// 사고 넷(재현 기록 R-101 – R-104)의 운영 데이터 검사 — `pnpm check:deploy cron`이 배포 뒤 첫 예약 다음에 고객사 DB마다 돌린다.
// 원문 「결과를 재현 기록에 넣는다」(먼저 순서 11)의 「배포 뒤 확인」 칸 재료. 재현 장면(scripts/repro/scenario.mjs)이 옛 꼴 · 지금 코드에서
// 재는 값과 같은 것을, 운영에서 실제 예약이 받은 데이터 전체에 대고 잰다. 위반 주입 시험 test/db/deploy-incidents.test.mjs
//   R-101 중복 집계    같은 원본(외부 ID + 내용)이 두 번 든 줄 0 · 집계 · 묶음 집계 = 지금 판에서 다시 센 값(lib/collect/totals.mjs 견줌 SQL)
//   R-102 누락         배포 뒤 예약이 넣은 작업이 모두 끝남 · 누락 의심(possible_gap) 사건 0
//   R-103 늦은 금액    지금 판이 판 규칙의 가장 큰 판(버전 · 수정 시각 · 받은 순서)이고 그 원본과 금액 · 날이 같음
//   R-104 인증 멈춤    인증 끝내 실패 작업마다 알림이 있음 · 인증 실패를 다시 해 보려고 기다리는 작업 0
// 찍는 것은 수 · 판정뿐(외부 ID · 금액 값은 찍지 않음)
import {
  GROUP_TOTALS_DIFF_SQL,
  TOTALS_DIFF_SQL,
} from "../../lib/collect/totals.mjs"

/**
 * @typedef {{ id: string, incident: string, label: string, sql: string, since: boolean,
 *   judge: (rows: Record<string, any>[]) => { ok: boolean, n: number, detail: string } }} IncidentCheck
 *   since: 첫 매개변수로 「배포 바로 앞 지문 시각」을 받음 · n: 위반 수(0이어야 함 — 시험이 주입 앞뒤로 견줌)
 */

const count =
  (/** @type {string} */ what) =>
  /** @type {IncidentCheck["judge"]} */ (rows) => {
    const n = Number(rows[0]?.n ?? 0)
    return { ok: n === 0, n, detail: `${what} ${n}` }
  }
const diffRows =
  (/** @type {string} */ what) =>
  /** @type {IncidentCheck["judge"]} */ (rows) => ({
    ok: rows.length === 0,
    n: rows.length,
    detail: `${what} ${rows.length}줄`,
  })

/** @type {IncidentCheck[]} */
export const INCIDENT_CHECKS = [
  {
    id: "dup-raw",
    incident: "R-101",
    label: "같은 원본(외부 ID + 내용)이 두 번 든 줄",
    since: false,
    sql: `SELECT coalesce(sum(n - 1), 0)::int AS n FROM (
            SELECT count(*) AS n FROM raw_record
            GROUP BY account_id, external_id, md5(body::text) HAVING count(*) > 1) x`,
    judge: count("남는 줄"),
  },
  {
    id: "totals",
    incident: "R-101",
    label: "일 집계 = 지금 판에서 다시 센 값",
    since: false,
    sql: TOTALS_DIFF_SQL,
    judge: diffRows("다른"),
  },
  {
    id: "group-totals",
    incident: "R-101",
    label: "묶음 집계 = 지금 판 묶음 줄에서 다시 센 값",
    since: false,
    sql: GROUP_TOTALS_DIFF_SQL,
    judge: diffRows("다른"),
  },
  {
    id: "cron-done",
    incident: "R-102",
    label: "배포 뒤 예약이 넣은 작업이 모두 끝남",
    since: true,
    sql: `SELECT count(*) FILTER (WHERE j.status <> 'done')::int AS n, count(*)::int AS total,
                 string_agg(DISTINCT j.status::text, ' · ') FILTER (WHERE j.status <> 'done') AS states
            FROM collect_job j JOIN trigger_log l ON l.id = j.trigger_id
           WHERE l.kind = 'cron' AND l.received_at > $1`,
    judge: (rows) => {
      const n = Number(rows[0]?.n ?? 0)
      const total = Number(rows[0]?.total ?? 0)
      return {
        ok: n === 0 && total > 0,
        n: total === 0 ? 1 : n,
        detail:
          total === 0
            ? "배포 뒤 예약 작업 없음(예약 뒤 다시)"
            : `끝나지 않음 ${n}/${total}${n ? ` · ${rows[0].states}` : ""}`,
      }
    },
  },
  {
    id: "gap",
    incident: "R-102",
    label: "배포 뒤 누락 의심(possible_gap) 사건",
    since: true,
    // 사고 스위치(모의 서버 표)는 읽지 않는다 — 모의 서버는 관리 주소로만(M15 · test/unit/mock-boundary.test.mjs)
    sql: `SELECT count(*)::int AS n FROM job_event WHERE type = 'possible_gap' AND occurred_at > $1`,
    judge: count("사건"),
  },
  {
    id: "version-rule",
    incident: "R-103",
    label: "지금 판 = 판 규칙의 가장 큰 판 · 그 원본과 금액 · 날이 같음",
    since: false,
    sql: `SELECT count(*)::int AS n FROM current_version cv
            JOIN raw_record c ON c.id = cv.raw_id
            JOIN source_account a ON a.id = cv.account_id
            JOIN source s ON s.code = a.source_code
           WHERE c.account_id <> cv.account_id OR c.external_id <> cv.external_id
              OR c.amount_won <> cv.amount_won OR c.business_day <> cv.business_day
              OR EXISTS (
                SELECT 1 FROM raw_record r
                 WHERE r.account_id = cv.account_id AND r.external_id = cv.external_id
                   AND CASE s.revision_mode
                         WHEN 'version' THEN r.revision > c.revision
                         WHEN 'time' THEN r.revised_at > c.revised_at
                         ELSE r.id > c.id
                       END)`,
    judge: count("어긋난 지금 판"),
  },
  {
    id: "auth-alert",
    incident: "R-104",
    label: "인증 끝내 실패 작업마다 알림",
    since: false,
    sql: `SELECT count(*)::int AS n FROM collect_job j
           WHERE j.status = 'failed_final' AND j.last_error_type = 'auth_invalid'
             AND NOT EXISTS (SELECT 1 FROM notification n
                              WHERE n.kind = 'job_failed_final' AND n.subject->>'job' = j.id::text)`,
    judge: count("알림 없는 작업"),
  },
  {
    id: "auth-retry",
    incident: "R-104",
    label: "인증 실패를 다시 해 보려고 기다리는 작업",
    since: false,
    sql: `SELECT count(*)::int AS n FROM collect_job
           WHERE status IN ('queued', 'retry_wait') AND last_error_type = 'auth_invalid'`,
    judge: count("작업"),
  },
]

/**
 * 고객사 DB 하나에 검사를 모두 돌린다
 * @param {{ query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, any>[] }> }} c pg 연결
 * @param {Date | string} since 배포 바로 앞 지문 시각
 */
export async function runIncidentChecks(c, since) {
  /** @type {(IncidentCheck & { ok: boolean, n: number, detail: string })[]} */
  const out = []
  for (const k of INCIDENT_CHECKS) {
    const { rows } = await c.query(k.sql, k.since ? [since] : [])
    out.push({ ...k, ...k.judge(rows) })
  }
  return out
}
