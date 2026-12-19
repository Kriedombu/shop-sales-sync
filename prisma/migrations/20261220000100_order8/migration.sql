-- 먼저 순서 8(D-030): 확인함(8-1) · 취소(8-2) · 멈춤 · 저절로 멈춤(8-3) · 알림 · 웹훅(8-4) · 파일로 넣는 곳(8-6) · 모의 수신함

-- 담당자 `system`: 저절로 멈춤의 행동 기록이 가리키는 줄. 뺀 멤버 꼴(removed_at)이라 로그인 · 멤버 목록 · 관리자 수에 들지 않음
INSERT INTO "public"."operator" ("id", "display_name", "role", "kind", "removed_at")
VALUES ('system', '시스템', 'viewer', 'system', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- 곳: API로 받는 곳과 파일로 넣는 곳
CREATE TYPE "source_transport" AS ENUM ('api', 'file');
ALTER TABLE "public"."source" ADD COLUMN "transport" "source_transport" NOT NULL DEFAULT 'api';
INSERT INTO "public"."source" ("code", "kind", "revision_mode", "display_name", "transport") VALUES
  ('file-sales', 'sales', 'none', '파일로 넣는 매출', 'file'),
  ('file-ad', 'ad', 'none', '파일로 넣는 광고비', 'file')
ON CONFLICT ("code") DO NOTHING;

-- 계정: 멈춤 · 연속 실패 · 저절로 멈춤 기준 · 파일 곳 이름
CREATE TYPE "pause_reason" AS ENUM ('manual', 'auto');
ALTER TABLE "public"."source_account"
  ADD COLUMN "paused_at" TIMESTAMPTZ(6),
  ADD COLUMN "paused_by" TEXT,
  ADD COLUMN "pause_reason" "pause_reason",
  ADD COLUMN "consecutive_failures" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "auto_pause_threshold" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "display_name" TEXT;
ALTER TABLE "public"."source_account" ADD CONSTRAINT "source_account_auto_pause_threshold_check"
  CHECK ("auto_pause_threshold" BETWEEN 1 AND 10);

-- 실행 · 작업: 멈춰서 건너뛴 곳 · 취소 요청 · 확인함
ALTER TABLE "public"."trigger_log" ADD COLUMN "skipped" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "public"."collect_job"
  ADD COLUMN "cancel_requested_at" TIMESTAMPTZ(6),
  ADD COLUMN "cancel_requested_by" TEXT,
  ADD COLUMN "acked_at" TIMESTAMPTZ(6),
  ADD COLUMN "acked_by" TEXT;
ALTER TABLE "public"."version_conflict"
  ADD COLUMN "acked_at" TIMESTAMPTZ(6),
  ADD COLUMN "acked_by" TEXT;
-- 돌고 있는 처음부터 다시 받기는 계정마다 하나(E40)
CREATE UNIQUE INDEX "collect_job_one_active_resync" ON "public"."collect_job"("account_id")
  WHERE "kind" = 'resync' AND "status" IN ('queued', 'running', 'retry_wait');

-- 알림 · 웹훅
CREATE TYPE "notification_kind" AS ENUM ('job_failed_final', 'source_auto_paused', 'anomaly', 'report_daily', 'report_weekly');
CREATE TYPE "delivery_status" AS ENUM ('pending', 'sent', 'failed');
CREATE TABLE "public"."notification" (
    "id" BIGSERIAL NOT NULL,
    "kind" "notification_kind" NOT NULL,
    "idem_key" TEXT NOT NULL,
    "subject" JSONB NOT NULL DEFAULT '{}',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notification_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "notification_idem_key_key" ON "public"."notification"("idem_key");
CREATE INDEX "notification_created_at_idx" ON "public"."notification"("created_at");
CREATE TABLE "public"."notification_read" (
    "operator_id" TEXT NOT NULL,
    "notification_id" BIGINT NOT NULL,
    "read_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notification_read_pkey" PRIMARY KEY ("operator_id", "notification_id")
);
ALTER TABLE "public"."notification_read" ADD CONSTRAINT "notification_read_operator_id_fkey"
  FOREIGN KEY ("operator_id") REFERENCES "public"."operator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "public"."notification_read" ADD CONSTRAINT "notification_read_notification_id_fkey"
  FOREIGN KEY ("notification_id") REFERENCES "public"."notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "public"."notification_rule" (
    "kind" "notification_kind" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "params" JSONB NOT NULL DEFAULT '{}',
    "updated_by" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notification_rule_pkey" PRIMARY KEY ("kind")
);
INSERT INTO "public"."notification_rule" ("kind", "enabled", "params") VALUES
  ('job_failed_final', true, '{}'),
  ('source_auto_paused', true, '{}'),
  ('anomaly', false, '{"metric": "sales", "pct": 30}'),
  ('report_daily', false, '{"hour": 7}'),
  ('report_weekly', false, '{"hour": 7}')
ON CONFLICT ("kind") DO NOTHING;
CREATE TABLE "public"."webhook_endpoint" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "url" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "webhook_endpoint_pkey" PRIMARY KEY ("id")
);
-- 고객사(DB)마다 받는 곳 하나
CREATE UNIQUE INDEX "webhook_endpoint_one" ON "public"."webhook_endpoint"((true));
CREATE TABLE "public"."webhook_delivery" (
    "notification_id" BIGINT NOT NULL,
    "endpoint_id" UUID NOT NULL,
    "status" "delivery_status" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "sent_at" TIMESTAMPTZ(6),
    CONSTRAINT "webhook_delivery_pkey" PRIMARY KEY ("notification_id", "endpoint_id")
);
ALTER TABLE "public"."webhook_delivery" ADD CONSTRAINT "webhook_delivery_notification_id_fkey"
  FOREIGN KEY ("notification_id") REFERENCES "public"."notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."webhook_delivery" ADD CONSTRAINT "webhook_delivery_endpoint_id_fkey"
  FOREIGN KEY ("endpoint_id") REFERENCES "public"."webhook_endpoint"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "webhook_delivery_status_idx" ON "public"."webhook_delivery"("status");

-- 모의 수신함(모의 서버 쪽 — 앱은 HTTP로만 부름 · M15)
CREATE TABLE "mock"."inbox_key" (
    "key_hash" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inbox_key_pkey" PRIMARY KEY ("key_hash")
);
CREATE TABLE "mock"."inbox" (
    "id" BIGSERIAL NOT NULL,
    "key_hash" BYTEA NOT NULL,
    "idem_key" TEXT NOT NULL,
    "headers" JSONB NOT NULL DEFAULT '{}',
    "body" JSONB NOT NULL DEFAULT '{}',
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inbox_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inbox_key_hash_idem_key_key" ON "mock"."inbox"("key_hash", "idem_key");
ALTER TABLE "mock"."inbox" ADD CONSTRAINT "inbox_key_hash_fkey"
  FOREIGN KEY ("key_hash") REFERENCES "mock"."inbox_key"("key_hash") ON DELETE CASCADE ON UPDATE CASCADE;
