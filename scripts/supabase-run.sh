#!/usr/bin/env bash
# 사람이 돌리는 Supabase 명령(pnpm db:migrate:supabase · pnpm check:supabase · pnpm supabase:recollect-all · pnpm supabase:recollect-recon).
# 연결 정보는 레포 밖 비밀 파일(SSS_SUPABASE_ENV · 기본 ~/.config/shop-sales-sync/supabase.env)을 node --env-file로만 넘긴다 —
# 이 스크립트는 파일을 읽지 않는다(있는지만 봄). 결과 파일에는 판정만 남고, 끝나면(성공 · 실패 모두) 알림 도우미가 있으면 부른다
set -uo pipefail
MODE="${1:?migrate · check · recollect-all · recollect-recon}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${SSS_SUPABASE_ENV:-$HOME/.config/shop-sales-sync/supabase.env}"
OUT_DIR="$ROOT/.test-tmp"
OUT="$OUT_DIR/supabase-$MODE.txt"
mkdir -p "$OUT_DIR"
{
  echo "shop-sales-sync supabase $MODE · $(date '+%Y-%m-%d %H:%M:%S %Z')"
  if [ ! -f "$ENV_FILE" ]; then
    echo "비밀 파일이 없음(SSS_SUPABASE_ENV 또는 ~/.config/shop-sales-sync/supabase.env)"
    STATUS=2
  else
    STATUS=0
    # 다시 받기는 이 기계에서 빌드한 앱을 모의 서버로 띄운다 — 빌드가 없을 때만 빌드.
    # 은행 · 정산서 받기(recollect-recon)는 늘 새로 빌드한다 — 모의 서버가 올릴 코드와 같아야 운영 예약이 받을 데이터와 같음
    if { [ "$MODE" = "recollect-all" ] && [ ! -f "$ROOT/.next/BUILD_ID" ]; } || [ "$MODE" = "recollect-recon" ]; then
      echo "빌드합니다"
      (cd "$ROOT" && pnpm build > /dev/null 2>&1) || { echo "빌드 실패"; STATUS=2; }
    fi
    if [ "$STATUS" = 0 ]; then
      node --env-file="$ENV_FILE" "$ROOT/scripts/db/supabase.mjs" "$MODE" 2>&1
      STATUS=${PIPESTATUS[0]}
    fi
  fi
  echo "종료 코드 $STATUS"
  exit "$STATUS"
} | tee "$OUT"
STATUS=${PIPESTATUS[0]}
echo "결과 파일: $OUT"
NOTIFY="$HOME/.claude/hooks/notify-done.sh"
# pnpm supabase:setup이 부르면 그쪽이 끝에 한 번만 알린다
[ -z "${SSS_NO_NOTIFY:-}" ] && [ -x "$NOTIFY" ] && "$NOTIFY" "supabase $MODE" "$OUT"
exit "$STATUS"
