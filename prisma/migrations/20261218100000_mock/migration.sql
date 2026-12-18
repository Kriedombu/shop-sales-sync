-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "mock";

-- CreateEnum
CREATE TYPE "mock"."token_kind" AS ENUM ('access', 'refresh');

-- CreateEnum
CREATE TYPE "mock"."change_kind" AS ENUM ('insert', 'remove', 'revise');

-- CreateTable
CREATE TABLE "mock"."account" (
    "client_id" TEXT NOT NULL,
    "brand_id" TEXT NOT NULL,
    "source_code" TEXT NOT NULL,
    "secret_hash" BYTEA NOT NULL,
    "hmac_secret" TEXT,

    CONSTRAINT "account_pkey" PRIMARY KEY ("client_id")
);

-- CreateTable
CREATE TABLE "mock"."token" (
    "token_hash" BYTEA NOT NULL,
    "client_id" TEXT NOT NULL,
    "kind" "mock"."token_kind" NOT NULL,
    "expires_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "token_pkey" PRIMARY KEY ("token_hash")
);

-- CreateTable
CREATE TABLE "mock"."cursor" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "since" TIMESTAMPTZ(6) NOT NULL,
    "until" TIMESTAMPTZ(6) NOT NULL,
    "cover_end" TIMESTAMPTZ(6) NOT NULL,
    "after_id" BIGINT NOT NULL,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cursor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mock"."fault" (
    "source_code" TEXT NOT NULL,
    "fault" TEXT NOT NULL,
    "param" TEXT,
    "remaining" INTEGER NOT NULL,
    "fired" INTEGER NOT NULL DEFAULT 0,
    "state" JSONB NOT NULL DEFAULT '{}',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fault_pkey" PRIMARY KEY ("source_code","fault")
);

-- CreateTable
CREATE TABLE "mock"."change" (
    "id" BIGSERIAL NOT NULL,
    "client_id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "kind" "mock"."change_kind" NOT NULL,
    "item" JSONB,
    "prev" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "change_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_brand_id_source_code_key" ON "mock"."account"("brand_id", "source_code");

-- CreateIndex
CREATE INDEX "token_client_id_kind_idx" ON "mock"."token"("client_id", "kind");

-- CreateIndex
CREATE INDEX "change_client_id_idx" ON "mock"."change"("client_id");

