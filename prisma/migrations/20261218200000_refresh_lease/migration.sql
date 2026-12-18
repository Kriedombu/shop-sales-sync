-- 매체 G 갱신 임대(먼저 순서 5 · 결정 D-013): 갱신 HTTP를 트랜잭션 밖에서 부르고, 겹친 갱신을 줄이려 누가 · 언제까지 갱신하는지 적는다
ALTER TABLE "source_credential" ADD COLUMN "refresh_lock_by" TEXT,
ADD COLUMN "refresh_lock_until" TIMESTAMPTZ(6);
