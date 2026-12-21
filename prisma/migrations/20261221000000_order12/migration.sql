-- 뒤 순서 12: 모의 매체 캠페인 예산 · 에이전트 실행 · 단계 · 제안(docs/spec/data-model.md 「에이전트」 · api.md 「캠페인 예산」)
-- CreateEnum
CREATE TYPE "agent_mode" AS ENUM ('mock', 'live');

-- CreateEnum
CREATE TYPE "agent_run_status" AS ENUM ('running', 'done', 'failed');

-- CreateEnum
CREATE TYPE "agent_step_kind" AS ENUM ('model', 'tool');

-- CreateEnum
CREATE TYPE "proposal_status" AS ENUM ('pending', 'approved', 'executed', 'failed', 'rejected', 'expired');

-- CreateTable
CREATE TABLE "mock"."budget" (
    "client_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "amount_won" BIGINT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "budget_pkey" PRIMARY KEY ("client_id","campaign_id")
);

-- CreateTable
CREATE TABLE "mock"."budget_request" (
    "idem_key" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "body_hash" TEXT NOT NULL,
    "status" INTEGER NOT NULL,
    "response" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "budget_request_pkey" PRIMARY KEY ("client_id","idem_key")
);

-- CreateTable
CREATE TABLE "agent_run" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversation_id" UUID NOT NULL,
    "operator_id" TEXT NOT NULL,
    "mode" "agent_mode" NOT NULL,
    "model" TEXT,
    "question" TEXT NOT NULL,
    "status" "agent_run_status" NOT NULL DEFAULT 'running',
    "error_type" TEXT,
    "answer" TEXT,
    "evidence" JSONB,
    "unverified" JSONB,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "request_id" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(6),

    CONSTRAINT "agent_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_step" (
    "id" BIGSERIAL NOT NULL,
    "run_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "kind" "agent_step_kind" NOT NULL,
    "tool" TEXT,
    "input" JSONB NOT NULL DEFAULT '{}',
    "output" JSONB,
    "is_error" BOOLEAN NOT NULL DEFAULT false,
    "usage" JSONB,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "duration_ms" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "agent_step_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_proposal" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "run_id" UUID NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'budget',
    "account_id" UUID NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "current_won" BIGINT NOT NULL,
    "proposed_won" BIGINT NOT NULL,
    "evidence" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "proposal_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "decided_by" TEXT,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" TEXT,
    "executed_at" TIMESTAMPTZ(6),
    "result" JSONB,
    "error_type" TEXT,

    CONSTRAINT "agent_proposal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_run_started_at_idx" ON "agent_run"("started_at");

-- CreateIndex
CREATE INDEX "agent_run_operator_id_started_at_idx" ON "agent_run"("operator_id", "started_at");

-- CreateIndex
CREATE UNIQUE INDEX "agent_step_run_id_seq_key" ON "agent_step"("run_id", "seq");

-- CreateIndex
CREATE INDEX "agent_proposal_created_at_idx" ON "agent_proposal"("created_at");

-- AddForeignKey
ALTER TABLE "agent_run" ADD CONSTRAINT "agent_run_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_step" ADD CONSTRAINT "agent_step_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "agent_run"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_proposal" ADD CONSTRAINT "agent_proposal_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "agent_run"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_proposal" ADD CONSTRAINT "agent_proposal_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "source_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- 대기 중 제안은 (계정, 캠페인)마다 하나(E44) — Prisma 스키마로 적을 수 없는 부분 고유 인덱스
CREATE UNIQUE INDEX "agent_proposal_pending_one" ON "agent_proposal"("account_id", "campaign_id") WHERE "status" = 'pending';
