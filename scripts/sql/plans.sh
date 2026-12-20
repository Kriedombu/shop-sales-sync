#!/usr/bin/env bash
# 사람이 돌리는 실행기 pnpm sql:plans(먼저 순서 10 · 결정 D-040) — 지표 SQL의 실행 계획을 실제 데이터에서 떠 README 절을 다시 쓴다.
# 로컬 Docker DB를 띄우고 → 늘 새로 빌드(모의 서버 · 관리자 액션이 지금 코드여야 함) → scripts/sql/plans.run.mjs → README 서식 맞춤
# 결과 파일 .test-tmp/sql-plans.txt → 끝나면(성공 · 실패 모두) 알림
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT_DIR="$ROOT/.test-tmp"
OUT="$OUT_DIR/sql-plans.txt"
mkdir -p "$OUT_DIR"
cd "$ROOT"
export NO_COLOR=1 FORCE_COLOR=0
{
  echo "shop-sales-sync sql:plans · $(date '+%Y-%m-%d %H:%M:%S %Z')"
  STATUS=0
  docker compose -p shop-sales-sync up -d --wait > /dev/null 2>&1 || { echo "로컬 DB(Docker)를 띄우지 못함"; STATUS=2; }
  if [ "$STATUS" = 0 ]; then
    echo "빌드합니다"
    pnpm build > "$OUT_DIR/sql-plans-build.log" 2>&1 || { echo "빌드 실패 — $OUT_DIR/sql-plans-build.log"; STATUS=2; }
  fi
  if [ "$STATUS" = 0 ]; then
    node_modules/.bin/vitest run --config vitest.sql.config.mjs --reporter verbose 2>&1
    STATUS=${PIPESTATUS[0]}
  fi
  if [ "$STATUS" = 0 ]; then
    node_modules/.bin/prettier --write --log-level warn README.md 2>&1 || STATUS=$?
  fi
  echo "종료 코드 $STATUS"
  exit "$STATUS"
} | tee "$OUT"
STATUS=${PIPESTATUS[0]}
echo "결과 파일: $OUT"
NOTIFY="$HOME/.claude/hooks/notify-done.sh"
[ -x "$NOTIFY" ] && "$NOTIFY" "sql:plans" "$OUT"
exit "$STATUS"
