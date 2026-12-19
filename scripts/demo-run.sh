#!/usr/bin/env bash
# 사람이 돌리는 확인 실행기(pnpm demo:lock-race · demo:crash-after-commit — 먼저 순서 5 · demo:shift · demo:recollect · demo:totals — 먼저 순서 6 · demo:sales · demo:roles — 먼저 순서 7).
# 로컬 Docker DB를 띄우고(빌드가 필요한 것은 빌드가 없을 때만 빌드) 실행 → 결과 파일 .test-tmp/demo-<이름>.txt → 끝나면(성공 · 실패 모두) 알림
set -uo pipefail
NAME="${1:?lock-race · crash-after-commit · shift · recollect · totals · sales · roles}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT/.test-tmp"
OUT="$OUT_DIR/demo-$NAME.txt"
mkdir -p "$OUT_DIR"
cd "$ROOT"
{
  echo "shop-sales-sync demo:$NAME · $(date '+%Y-%m-%d %H:%M:%S %Z')"
  STATUS=0
  docker compose -p shop-sales-sync up -d --wait > /dev/null 2>&1 || { echo "로컬 DB(Docker)를 띄우지 못함"; STATUS=2; }
  if [ "$STATUS" = 0 ] && [ "$NAME" != "lock-race" ] && [ ! -f "$ROOT/.next/BUILD_ID" ]; then
    echo "빌드가 없어 빌드합니다"
    pnpm build > /dev/null 2>&1 || { echo "빌드 실패"; STATUS=2; }
  fi
  if [ "$STATUS" = 0 ]; then
    node "$ROOT/scripts/demo/$NAME.mjs" 2>&1
    STATUS=${PIPESTATUS[0]}
  fi
  echo "종료 코드 $STATUS"
  exit "$STATUS"
} | tee "$OUT"
STATUS=${PIPESTATUS[0]}
echo "결과 파일: $OUT"
NOTIFY="$HOME/.claude/hooks/notify-done.sh"
[ -x "$NOTIFY" ] && "$NOTIFY" "demo:$NAME" "$OUT"
exit "$STATUS"
