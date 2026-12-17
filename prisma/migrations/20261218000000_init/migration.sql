-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "source_kind" AS ENUM ('sales', 'ad');

-- CreateEnum
CREATE TYPE "revision_mode" AS ENUM ('version', 'time', 'none');

-- CreateEnum
CREATE TYPE "trigger_kind" AS ENUM ('cron', 'manual', 'recollect', 'rerun');

-- CreateEnum
CREATE TYPE "trigger_outcome" AS ENUM ('ok', 'error');

-- CreateEnum
CREATE TYPE "job_kind" AS ENUM ('cron', 'manual', 'recollect');

-- CreateEnum
CREATE TYPE "job_status" AS ENUM ('queued', 'running', 'retry_wait', 'done', 'failed_final');

-- CreateEnum
CREATE TYPE "job_event_type" AS ENUM ('claimed', 'page_done', 'yielded', 'retry_scheduled', 'lease_expired', 'stale_write_rejected', 'done', 'failed_final', 'recovered', 'conflict', 'possible_gap');

-- CreateEnum
CREATE TYPE "conflict_rule" AS ENUM ('same_revision', 'same_revised_at');

-- CreateTable
CREATE TABLE "operator" (
    "id" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,

    CONSTRAINT "operator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "token_hash" BYTEA NOT NULL,
    "operator_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brand" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "brand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source" (
    "code" TEXT NOT NULL,
    "kind" "source_kind" NOT NULL,
    "revision_mode" "revision_mode" NOT NULL,
    "display_name" TEXT NOT NULL,

    CONSTRAINT "source_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "source_account" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "brand_id" TEXT NOT NULL,
    "source_code" TEXT NOT NULL,
    "watermark" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "source_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_credential" (
    "account_id" UUID NOT NULL,
    "client_id" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "access_token" TEXT,
    "access_expires_at" TIMESTAMPTZ(6),
    "refresh_token" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "source_credential_pkey" PRIMARY KEY ("account_id")
);

-- CreateTable
CREATE TABLE "trigger_log" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "request_id" TEXT NOT NULL,
    "kind" "trigger_kind" NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "schedule_header" TEXT,
    "operator_id" TEXT,
    "enqueued" INTEGER NOT NULL DEFAULT 0,
    "outcome" "trigger_outcome" NOT NULL DEFAULT 'ok',
    "error_type" TEXT,

    CONSTRAINT "trigger_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collect_job" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "trigger_id" UUID,
    "kind" "job_kind" NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "window_from" TIMESTAMPTZ(6) NOT NULL,
    "window_to" TIMESTAMPTZ(6) NOT NULL,
    "status" "job_status" NOT NULL DEFAULT 'queued',
    "lease_no" INTEGER NOT NULL DEFAULT 0,
    "lease_until" TIMESTAMPTZ(6),
    "leased_by" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_run_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cursor" JSONB NOT NULL DEFAULT '{}',
    "pages_done" INTEGER NOT NULL DEFAULT 0,
    "fetched" INTEGER NOT NULL DEFAULT 0,
    "inserted" INTEGER NOT NULL DEFAULT 0,
    "deduped" INTEGER NOT NULL DEFAULT 0,
    "stale" INTEGER NOT NULL DEFAULT 0,
    "conflicts" INTEGER NOT NULL DEFAULT 0,
    "last_error_type" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),

    CONSTRAINT "collect_job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_event" (
    "id" BIGSERIAL NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "request_id" TEXT NOT NULL,
    "tenant" TEXT NOT NULL,
    "job_id" UUID NOT NULL,
    "lease_no" INTEGER NOT NULL,
    "type" "job_event_type" NOT NULL,
    "error_type" TEXT,
    "attempts" INTEGER NOT NULL,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "recovered_at" TIMESTAMPTZ(6),

    CONSTRAINT "job_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raw_record" (
    "id" BIGSERIAL NOT NULL,
    "account_id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "revision" INTEGER,
    "revised_at" TIMESTAMPTZ(6),
    "settled_on" DATE,
    "occurred_at" TIMESTAMPTZ(6),
    "business_day" DATE NOT NULL,
    "amount_won" BIGINT NOT NULL,
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "content_hash" BYTEA NOT NULL,
    "body" JSONB NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "job_id" UUID,
    "lease_no" INTEGER,

    CONSTRAINT "raw_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "current_version" (
    "account_id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "raw_id" BIGINT NOT NULL,
    "business_day" DATE NOT NULL,
    "amount_won" BIGINT NOT NULL,
    "decided_by" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "current_version_pkey" PRIMARY KEY ("account_id","external_id")
);

-- CreateTable
CREATE TABLE "version_conflict" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "current_raw_id" BIGINT NOT NULL,
    "incoming_raw_id" BIGINT NOT NULL,
    "rule" "conflict_rule" NOT NULL,
    "detected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "job_id" UUID,

    CONSTRAINT "version_conflict_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_total" (
    "account_id" UUID NOT NULL,
    "business_day" DATE NOT NULL,
    "amount_won" BIGINT NOT NULL,
    "item_count" INTEGER NOT NULL,
    "impressions" BIGINT NOT NULL DEFAULT 0,
    "clicks" BIGINT NOT NULL DEFAULT 0,
    "provisional" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_total_pkey" PRIMARY KEY ("account_id","business_day")
);

-- CreateIndex
CREATE UNIQUE INDEX "session_token_hash_key" ON "session"("token_hash");

-- CreateIndex
CREATE INDEX "session_expires_at_idx" ON "session"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "source_account_brand_id_source_code_key" ON "source_account"("brand_id", "source_code");

-- CreateIndex
CREATE UNIQUE INDEX "trigger_log_request_id_key" ON "trigger_log"("request_id");

-- CreateIndex
CREATE UNIQUE INDEX "collect_job_dedupe_key_key" ON "collect_job"("dedupe_key");

-- CreateIndex
CREATE INDEX "collect_job_status_next_run_at_idx" ON "collect_job"("status", "next_run_at");

-- CreateIndex
CREATE INDEX "job_event_job_id_occurred_at_idx" ON "job_event"("job_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "raw_record_account_id_external_id_content_hash_key" ON "raw_record"("account_id", "external_id", "content_hash");

-- CreateIndex
CREATE INDEX "current_version_account_id_business_day_idx" ON "current_version"("account_id", "business_day");

-- CreateIndex
CREATE UNIQUE INDEX "version_conflict_current_raw_id_incoming_raw_id_key" ON "version_conflict"("current_raw_id", "incoming_raw_id");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_account" ADD CONSTRAINT "source_account_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_account" ADD CONSTRAINT "source_account_source_code_fkey" FOREIGN KEY ("source_code") REFERENCES "source"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_credential" ADD CONSTRAINT "source_credential_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "source_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trigger_log" ADD CONSTRAINT "trigger_log_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operator"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collect_job" ADD CONSTRAINT "collect_job_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "source_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collect_job" ADD CONSTRAINT "collect_job_trigger_id_fkey" FOREIGN KEY ("trigger_id") REFERENCES "trigger_log"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_event" ADD CONSTRAINT "job_event_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "collect_job"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raw_record" ADD CONSTRAINT "raw_record_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "source_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raw_record" ADD CONSTRAINT "raw_record_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "collect_job"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "current_version" ADD CONSTRAINT "current_version_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "source_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "current_version" ADD CONSTRAINT "current_version_raw_id_fkey" FOREIGN KEY ("raw_id") REFERENCES "raw_record"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "version_conflict" ADD CONSTRAINT "version_conflict_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "source_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "version_conflict" ADD CONSTRAINT "version_conflict_current_raw_id_fkey" FOREIGN KEY ("current_raw_id") REFERENCES "raw_record"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "version_conflict" ADD CONSTRAINT "version_conflict_incoming_raw_id_fkey" FOREIGN KEY ("incoming_raw_id") REFERENCES "raw_record"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "version_conflict" ADD CONSTRAINT "version_conflict_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "collect_job"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_total" ADD CONSTRAINT "daily_total_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "source_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- 돌고 있는 「지금 수집」은 계정마다 하나(docs/spec/data-model.md · E22 · T-39). Prisma 스키마로 적을 수 없는 부분 고유 인덱스라 원시 SQL로 둔다
CREATE UNIQUE INDEX "collect_job_one_active_manual" ON "collect_job"("account_id") WHERE "kind" = 'manual' AND "status" IN ('queued', 'running', 'retry_wait');
