-- 먼저 순서 7-F: 대기 중 초대 거두기(W7 시안 판정 D-023) — 거둔 초대는 링크로 들어올 수 없다
ALTER TABLE "public"."invite" ADD COLUMN     "revoked_at" TIMESTAMPTZ(6);
