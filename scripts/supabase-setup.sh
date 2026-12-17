#!/usr/bin/env bash
# 사람이 돌리는 명령(pnpm supabase:setup): 비밀 파일 채우기(묻고 답함) → 마이그레이션 · 시드 → 연결 확인을 한 번에.
# 앞 단계가 실패하면 멈춘다. 결과는 단계마다의 결과 파일을 합쳐 .test-tmp/supabase-setup.txt에 남기고 끝에 알림 한 번
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/.test-tmp/supabase-setup.txt"
mkdir -p "$ROOT/.test-tmp"
export SSS_NO_NOTIFY=1
# 앞 실행의 단계 결과가 이번 보고에 섞이지 않게
rm -f "$ROOT/.test-tmp/supabase-env-fill.txt" "$ROOT/.test-tmp/supabase-migrate.txt" "$ROOT/.test-tmp/supabase-check.txt"

STATUS=0
STEP="채우기"
node "$ROOT/scripts/supabase-env-fill.mjs" || STATUS=$?
if [ "$STATUS" -eq 0 ]; then
  STEP="마이그레이션"
  bash "$ROOT/scripts/supabase-run.sh" migrate || STATUS=$?
fi
if [ "$STATUS" -eq 0 ]; then
  STEP="연결 확인"
  bash "$ROOT/scripts/supabase-run.sh" check || STATUS=$?
fi

{
  echo "shop-sales-sync supabase setup · $(date '+%Y-%m-%d %H:%M:%S %Z')"
  if [ "$STATUS" -eq 0 ]; then echo "모두 통과"; else echo "멈춘 단계: $STEP"; fi
  echo "종료 코드 $STATUS"
  echo
  for f in supabase-env-fill supabase-migrate supabase-check; do
    [ -f "$ROOT/.test-tmp/$f.txt" ] && { cat "$ROOT/.test-tmp/$f.txt"; echo; }
  done
} > "$OUT"
echo
echo "결과 파일: $OUT"
NOTIFY="$HOME/.claude/hooks/notify-done.sh"
[ -x "$NOTIFY" ] && "$NOTIFY" "supabase setup" "$OUT"
exit "$STATUS"
