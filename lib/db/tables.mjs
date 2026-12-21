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
  // 먼저 순서 8: 수집이 쌓는 알림 · 읽음 · 웹훅 보낸 기록(결정 8-4 ①)
  "notification",
  "notification_read",
  "webhook_delivery",
  // 뒤 순서 13: 대조 건(받은 원본에서 다시 셈이 만듦 — 처리 기록은 recon_event · operator_action에 남음)
  "recon_case",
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
  // 먼저 순서 8: 알림 설정 · 웹훅 받는 곳(알림 설정은 비운 뒤 DEFAULT_NOTIFY_RULES_SQL로 기본 줄을 다시 넣음)
  "notification_rule",
  "webhook_endpoint",
  // 뒤 순서 12: 에이전트 물음 · 단계 · 예산 제안(사람이 묻고 승인한 기록 — 「처음부터 다시 받기」로 지우지 않음 · 결정 D-042)
  "agent_run",
  "agent_step",
  "agent_proposal",
  // 뒤 순서 13: 사람 짝 · 건 기록(사람이 한 일 — 「처음부터 다시 받기」로 지우지 않음 · 다시 셈이 사람 짝을 다시 씀)
  "recon_link",
  "recon_event",
])

/** 알림 설정 기본 줄(이주 20261220000100_order8 · 20261222000100_order13과 같은 값) — 설정을 비운 뒤 다시 넣는다 */
export const DEFAULT_NOTIFY_RULES_SQL = `INSERT INTO notification_rule (kind, enabled, params) VALUES
  ('job_failed_final', true, '{}'),
  ('source_auto_paused', true, '{}'),
  ('anomaly', false, '{"metric": "sales", "pct": 30}'),
  ('report_daily', false, '{"hour": 7}'),
  ('report_weekly', false, '{"hour": 7}'),
  ('recon_mismatch', true, '{}')
ON CONFLICT (kind) DO NOTHING`

/** 계정의 멈춤 · 연속 실패를 처음 값으로(시험 정리 — 수집 실패가 쌓아 저절로 멈춘 계정이 다음 시험의 작업을 막지 않게) */
export const RESET_PAUSE_SQL = `UPDATE source_account SET paused_at = NULL, paused_by = NULL, pause_reason = NULL,
  consecutive_failures = 0, auto_pause_threshold = 3`
