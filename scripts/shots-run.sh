#!/usr/bin/env bash
# 사람이 터미널에서 돌리는 그림 찍기 실행기 — pnpm shots:w12(빌드 → 와이어 · W12 시안 그림)
# 끝나면(성공 · 실패 모두) Discord 알림 — 알림이 오지 않으면 명령이 돌지 않은 것(2026-12-21 붙여 넣은 명령이 WSL 터미널에 닿지 않았는데
# 결과 파일 시각으로만 늦게 안 일). 요약 .test-tmp/shots.txt · 전체 기록 .test-tmp/shots.log
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/.test-tmp/shots.txt"
LOG="$ROOT/.test-tmp/shots.log"
mkdir -p "$ROOT/.test-tmp"
cd "$ROOT"
export NO_COLOR=1 FORCE_COLOR=0
: > "$LOG"
: > "$OUT"
T0=$(date +%s)
say() { echo "$*" | tee -a "$OUT"; }
say "shop-sales-sync shots · $(date '+%Y-%m-%d %H:%M:%S %Z') · $(git rev-parse --short HEAD)"
FAILED=0
run() {
  local name="$1"
  shift
  local start code
  start=$(date +%s)
  echo "===== $name: $*" >> "$LOG"
  "$@" >> "$LOG" 2>&1
  code=$?
  if [ "$code" = 0 ]; then
    say "✓ $name $(($(date +%s) - start))초"
  else
    FAILED=$((FAILED + 1))
    say "✗ $name 종료 코드 $code · $(($(date +%s) - start))초"
    tail -12 "$LOG" | sed 's/^/    /' | tee -a "$OUT"
  fi
  return "$code"
}
# 결과 파일의 가로 스크롤 · 렌더 위반 · 덜 찬 줄 칸 수
count() {
  node -e '
    const rows = require(require("node:path").resolve(process.argv[1]))
    const bad = rows.filter((x) => x.horizontalScroll || x.violations || (x.orphans ?? []).length || x.error)
    console.log(`${rows.length}칸 · 걸린 칸 ${bad.length}`)
    process.exit(bad.length ? 1 : 0)
  ' "$1"
}
if run build pnpm build; then
  for pair in "wire:shots docs/wire/results.json 와이어" "sian:w12:shots docs/sian-w12/results.json W12-시안"; do
    set -- $pair
    if run "$1" pnpm "$1"; then
      line=$(count "$2") || FAILED=$((FAILED + 1))
      say "  $3 $line"
    fi
  done
fi
VERDICT="판정: $([ "$FAILED" = 0 ] && echo 통과 || echo "실패 $FAILED") · 모두 $(($(date +%s) - T0))초"
{
  echo "$VERDICT"
  cat "$OUT"
  echo "자세히 $LOG"
} > "$OUT.new" && mv "$OUT.new" "$OUT"
echo "$VERDICT"
echo "결과 파일: $OUT"
NOTIFY="$HOME/.claude/hooks/notify-done.sh"
[ -x "$NOTIFY" ] && "$NOTIFY" "shots:w12" "$OUT"
[ "$FAILED" = 0 ]
