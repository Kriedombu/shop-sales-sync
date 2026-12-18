-- 먼저 순서 7(결정 D-021): 역할 · 초대 · 담당자 설정 · 사람 행동 기록 · 비용 · 목표 · 원본 묶음 줄 · 묶음 집계
-- CreateEnum
CREATE TYPE "operator_role" AS ENUM ('admin', 'viewer');

-- CreateEnum
CREATE TYPE "operator_kind" AS ENUM ('demo', 'invited');

-- CreateEnum
CREATE TYPE "cost_kind" AS ENUM ('fee_rate', 'cogs_rate', 'shipping_won');

-- CreateEnum
CREATE TYPE "target_metric" AS ENUM ('sales', 'ad_cost', 'roas');

-- CreateEnum
CREATE TYPE "group_kind" AS ENUM ('product', 'campaign', 'none');

-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('normal', 'cancelled');

-- AlterTable
ALTER TABLE "operator" ADD COLUMN     "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "kind" "operator_kind" NOT NULL DEFAULT 'demo',
ADD COLUMN     "last_seen_at" TIMESTAMPTZ(6),
ADD COLUMN     "removed_at" TIMESTAMPTZ(6),
ADD COLUMN     "role" "operator_role" NOT NULL DEFAULT 'admin';

-- AlterTable
ALTER TABLE "raw_record" ADD COLUMN     "groups" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "invite" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "token_hash" BYTEA NOT NULL,
    "display_name" TEXT NOT NULL,
    "role" "operator_role" NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "operator_id" TEXT,

    CONSTRAINT "invite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operator_pref" (
    "operator_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operator_pref_pkey" PRIMARY KEY ("operator_id","key")
);

-- CreateTable
CREATE TABLE "operator_action" (
    "id" BIGSERIAL NOT NULL,
    "operator_id" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "request_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "detail" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "operator_action_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_rate" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" "cost_kind" NOT NULL,
    "target" TEXT NOT NULL,
    "value" DECIMAL(12,4) NOT NULL,
    "effective_from" DATE NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cost_rate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_target" (
    "brand_id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "metric" "target_metric" NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "updated_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_target_pkey" PRIMARY KEY ("brand_id","month","metric")
);

-- CreateTable
CREATE TABLE "daily_group_total" (
    "account_id" UUID NOT NULL,
    "business_day" DATE NOT NULL,
    "group_kind" "group_kind" NOT NULL,
    "group_key" TEXT NOT NULL,
    "group_name" TEXT NOT NULL,
    "status" "order_status" NOT NULL,
    "amount_won" BIGINT NOT NULL,
    "orig_amount_won" BIGINT NOT NULL DEFAULT 0,
    "item_count" INTEGER NOT NULL,
    "quantity" BIGINT NOT NULL DEFAULT 0,
    "impressions" BIGINT NOT NULL DEFAULT 0,
    "clicks" BIGINT NOT NULL DEFAULT 0,
    "reported_value_won" BIGINT NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_group_total_pkey" PRIMARY KEY ("account_id","business_day","group_kind","group_key","status")
);

-- CreateIndex
CREATE UNIQUE INDEX "invite_token_hash_key" ON "invite"("token_hash");

-- CreateIndex
CREATE INDEX "operator_action_occurred_at_idx" ON "operator_action"("occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "cost_rate_kind_target_effective_from_key" ON "cost_rate"("kind", "target", "effective_from");

-- AddForeignKey
ALTER TABLE "operator_pref" ADD CONSTRAINT "operator_pref_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operator_action" ADD CONSTRAINT "operator_action_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_group_total" ADD CONSTRAINT "daily_group_total_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "source_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

