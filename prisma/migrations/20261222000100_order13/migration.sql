-- 뒤 순서 13: 입금 대조(docs/spec/data-model.md 「입금 대조」 · 결정 D-047) — 은행 계정은 브랜드 없음 · 판매자 번호 · 대조 건 · 사람 짝 · 건 기록
-- DropForeignKey
ALTER TABLE "source_account" DROP CONSTRAINT "source_account_brand_id_fkey";

-- AlterTable
ALTER TABLE "brand" ADD COLUMN     "seller_no" TEXT;

-- AlterTable
ALTER TABLE "source_account" ALTER COLUMN "brand_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "mock"."account" ALTER COLUMN "brand_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "recon_case" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_key" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "match_kind" TEXT,
    "source_code" TEXT,
    "brand_id" TEXT,
    "statement_refs" JSONB NOT NULL DEFAULT '[]',
    "txn_ids" JSONB NOT NULL DEFAULT '[]',
    "pay_date" DATE,
    "received_on" DATE,
    "expected_won" BIGINT,
    "received_won" BIGINT,
    "diff_won" BIGINT NOT NULL DEFAULT 0,
    "lines_diff" INTEGER,
    "fee_diff_won" BIGINT,
    "computed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "first_open_at" TIMESTAMPTZ(6),
    "notified_at" TIMESTAMPTZ(6),
    "resolved_at" TIMESTAMPTZ(6),
    "resolved_by" TEXT,
    "resolve_reason" TEXT,
    "resolve_note" TEXT,

    CONSTRAINT "recon_case_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recon_link" (
    "txn_id" TEXT NOT NULL,
    "statement_refs" JSONB NOT NULL,
    "linked_by" TEXT NOT NULL,
    "linked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recon_link_pkey" PRIMARY KEY ("txn_id")
);

-- CreateTable
CREATE TABLE "recon_event" (
    "id" BIGSERIAL NOT NULL,
    "case_key" TEXT NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "operator_id" TEXT,
    "detail" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "recon_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "recon_case_case_key_key" ON "recon_case"("case_key");

-- CreateIndex
CREATE INDEX "recon_case_status_pay_date_idx" ON "recon_case"("status", "pay_date");

-- CreateIndex
CREATE INDEX "recon_event_case_key_at_idx" ON "recon_event"("case_key", "at");

-- AddForeignKey
ALTER TABLE "source_account" ADD CONSTRAINT "source_account_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 은행 계정은 고객사에 하나(브랜드 없는 계정은 곳마다 하나)
CREATE UNIQUE INDEX "source_account_tenant_level" ON "source_account"("source_code") WHERE "brand_id" IS NULL;

-- 꼴 · 까닭(data-model.md 「입금 대조」 · 업계 대조 권고로 보류금을 더함)
ALTER TABLE "recon_case" ADD CONSTRAINT "recon_case_status_check" CHECK ("status" IN
  ('matched', 'waiting', 'missing', 'amount_diff', 'late', 'duplicate', 'ambiguous', 'no_statement'));
ALTER TABLE "recon_case" ADD CONSTRAINT "recon_case_match_kind_check" CHECK ("match_kind" IS NULL OR "match_kind" IN ('exact', 'batch', 'manual'));
ALTER TABLE "recon_case" ADD CONSTRAINT "recon_case_reason_check" CHECK ("resolve_reason" IS NULL OR "resolve_reason" IN
  ('fee_adjust', 'refund_deduct', 'reserve_hold', 'bank_fee', 'other'));
ALTER TABLE "recon_case" ADD CONSTRAINT "recon_case_note_check" CHECK ("resolve_note" IS NULL OR char_length("resolve_note") BETWEEN 1 AND 200);
ALTER TABLE "recon_case" ADD CONSTRAINT "recon_case_resolved_check" CHECK (("resolved_at" IS NULL) = ("resolve_reason" IS NULL));
ALTER TABLE "recon_event" ADD CONSTRAINT "recon_event_kind_check" CHECK ("kind" IN
  ('opened', 'changed', 'resolved', 'reopened', 'reopened_by_change', 'linked', 'unlinked', 'closed', 'removed'));

-- 알림 규칙 기본 줄: 입금 안 맞음(켜짐 — lib/db/tables.mjs DEFAULT_NOTIFY_RULES_SQL과 같은 값)
INSERT INTO "notification_rule" ("kind", "enabled", "params") VALUES ('recon_mismatch', true, '{}') ON CONFLICT ("kind") DO NOTHING;
