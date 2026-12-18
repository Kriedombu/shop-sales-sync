-- 먼저 순서 7: 취소 주문 수(REQ-26) — 묶음 집계의 줄 수는 상품 줄마다라 주문 수가 아니다
ALTER TABLE "public"."daily_total" ADD COLUMN     "cancelled_count" INTEGER NOT NULL DEFAULT 0;
