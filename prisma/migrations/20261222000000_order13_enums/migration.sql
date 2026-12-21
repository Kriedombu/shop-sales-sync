-- 뒤 순서 13(D-047): 열거형 값 더하기 — 새 값은 더한 트랜잭션 안에서 쓸 수 없어(PostgreSQL) 다음 이주와 나눈다
ALTER TYPE "source_kind" ADD VALUE IF NOT EXISTS 'bank';
ALTER TYPE "source_kind" ADD VALUE IF NOT EXISTS 'settlement';
ALTER TYPE "notification_kind" ADD VALUE IF NOT EXISTS 'recon_mismatch';
