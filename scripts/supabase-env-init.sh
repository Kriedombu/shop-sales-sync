#!/usr/bin/env bash
# 사람이 돌리는 명령(pnpm supabase:env:init): 연결 정보 틀을 레포 밖 비밀 파일 자리로 복사한다(있으면 덮지 않음 · 권한 600)
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${SSS_SUPABASE_ENV:-$HOME/.config/shop-sales-sync/supabase.env}"
OUT="$ROOT/.test-tmp/supabase-env-init.txt"
mkdir -p "$ROOT/.test-tmp" "$(dirname "$ENV_FILE")"
if [ -e "$ENV_FILE" ]; then
  MSG="이미 있음 — 덮지 않았습니다: $ENV_FILE"
  STATUS=0
elif cp "$ROOT/scripts/supabase.env.example" "$ENV_FILE" && chmod 600 "$ENV_FILE"; then
  MSG="틀을 복사했습니다(권한 600): $ENV_FILE — 이 파일에 값을 넣으세요"
  STATUS=0
else
  MSG="복사 실패: $ENV_FILE"
  STATUS=1
fi
printf '%s\n종료 코드 %s\n' "$MSG" "$STATUS" | tee "$OUT"
NOTIFY="$HOME/.claude/hooks/notify-done.sh"
[ -x "$NOTIFY" ] && "$NOTIFY" "supabase env init" "$OUT"
exit "$STATUS"
