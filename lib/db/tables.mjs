// 고객사 DB의 public 표를 세 갈래로 나눈 한 곳(먼저 순서 7). 새 표를 만들면 여기에 넣어야 한다 — 어느 갈래에도 없으면
// test/unit/test-hygiene.test.mjs가 빨강(시험 정리 · 다시 받기 목록에서 새 표가 빠지는 일을 막음 — 2026-12-19
// daily_group_total이 시험 정리에서 빠져 견줌이 어긋난 일)

/** 수집이 만드는 표 — 시험 정리(resetQueue)와 「처음부터 다시 받기」(결정 7-1 ①)가 비우는 것 */
export const COLLECT_TABLES = /** @type {const} */ ([
  "job_event",
  "collect_job",
  "trigger_log",
  "raw_record",
  "current_version",
  "version_conflict",
  "daily_total",
  "daily_group_total",
])

/** 수집 데이터를 비우는 SQL(시험 정리 resetQueue · 「처음부터 다시 받기」 supabase:recollect-all이 함께 씀).
 *  연결 정보 · 계정 · 설정은 남기고 받은 원본 · 판 · 집계 · 큐 진행만 비운다(G 갱신 토큰은 모의 서버와 맞아야 하므로
 *  남기고, 접근 토큰만 지워 다시 받게 함). 모의 서버 쪽 상태(mock 스키마)는 넣지 않는다 — 앱 · 스크립트는 모의 서버를
 *  HTTP로만 만난다(M15) */
export const CLEAR_COLLECTED_SQL = `TRUNCATE ${COLLECT_TABLES.join(", ")} CASCADE;
UPDATE source_account SET watermark = '{}';
UPDATE source_credential SET access_token = NULL, access_expires_at = NULL`

/** 시드가 만드는 표 — 연결 정보 · 계정 · 체험 계정(비우지 않음) */
export const SEED_TABLES = /** @type {const} */ ([
  "operator",
  "session",
  "brand",
  "source",
  "source_account",
  "source_credential",
])

/** 사람이 넣는 설정 · 기록 — 설정 시험이 따로 비움(resetSettings) */
export const SETTINGS_TABLES = /** @type {const} */ ([
  "invite",
  "operator_pref",
  "operator_action",
  "cost_rate",
  "sales_target",
])
