-- 먼저 순서 8(D-030): 열거형 값 더하기 — 새 값은 더한 트랜잭션 안에서 쓸 수 없어(PostgreSQL) 다음 이주와 나눈다
ALTER TYPE "trigger_kind" ADD VALUE IF NOT EXISTS 'resync';
ALTER TYPE "trigger_kind" ADD VALUE IF NOT EXISTS 'file';
ALTER TYPE "job_kind" ADD VALUE IF NOT EXISTS 'resync';
ALTER TYPE "job_kind" ADD VALUE IF NOT EXISTS 'file';
ALTER TYPE "job_status" ADD VALUE IF NOT EXISTS 'cancelled';
ALTER TYPE "job_event_type" ADD VALUE IF NOT EXISTS 'cancel_requested';
ALTER TYPE "job_event_type" ADD VALUE IF NOT EXISTS 'cancelled';
ALTER TYPE "job_event_type" ADD VALUE IF NOT EXISTS 'rerun';
ALTER TYPE "job_event_type" ADD VALUE IF NOT EXISTS 'acked';
ALTER TYPE "job_event_type" ADD VALUE IF NOT EXISTS 'auto_paused';
ALTER TYPE "job_event_type" ADD VALUE IF NOT EXISTS 'file_rows';
-- 수집기가 남기는 행동 기록(저절로 멈춤 source.auto_paused)의 담당자 `system`
ALTER TYPE "operator_kind" ADD VALUE IF NOT EXISTS 'system';
