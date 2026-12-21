#!/usr/bin/env bash
# 사람이 터미널에서 돌리는 그림 찍기 실행기 — pnpm shots:w12(빌드 → 와이어 · W12 시안 그림)
# 끝나면(통과 · 실패 · 중단 모두) Discord 알림 한 번 — 알림이 오지 않으면 명령이 돌지 않은 것(2026-12-21 붙여 넣은 명령이 WSL 터미널에 닿지 않았는데
# 결과 파일 시각으로만 늦게 안 일 · 결정 D-043). 요약 .test-tmp/shots.txt(머리에 작업 트리 지문) · 전체 기록 .test-tmp/shots.log
# 남은 단계를 못 쓰게 하는 실패(포트 · 메모리 · 디스크)가 보이면 그 자리에서 끊고 「중단」 — scripts/lib/runner.sh
set -uo pipefail
# 전체를 main 안에 — 도는 동안 이 파일이 바뀌어도 엉뚱한 줄이 돌지 않음
main() {
  local ROOT OUT LOG T0 FAILED STOP
  ROOT="$(cd "$(dirname "$0")/.." && pwd)"
  # shellcheck source=lib/runner.sh
  source "$ROOT/scripts/lib/runner.sh"
  OUT="$ROOT/.test-tmp/shots.txt"
  LOG="$ROOT/.test-tmp/shots.log"
  mkdir -p "$ROOT/.test-tmp"
  cd "$ROOT" || return 2
  export NO_COLOR=1 FORCE_COLOR=0
  : > "$LOG"
  : > "$OUT"
  T0=$(date +%s)
  FAILED=0
  STOP=0
  say() { echo "$*" | tee -a "$OUT"; }
  say "shop-sales-sync shots · $(date '+%Y-%m-%d %H:%M:%S %Z') · $(git rev-parse --short HEAD) · 트리 $(fingerprint)"
  run() {
    local name="$1"
    shift
    local start code part
    [ "$STOP" = 0 ] || return 99
    start=$(date +%s)
    # 터미널에만(요약 파일에는 안 씀) — 긴 단계(e2e 수십 분)가 멈춘 것처럼 보이지 않게
    echo "… $name 도는 중 — $(date +%H:%M:%S) 시작 · 멈추려면 Ctrl-C(단계를 끊고 「중단」으로 요약 · 알림)"
    part="$ROOT/.test-tmp/shots-step.log"
    echo "===== $name: $*" >> "$LOG"
    watch_run "$part" "$@"
    code=$?
    cat "$part" >> "$LOG"
    if [ "$code" = 99 ]; then
      FAILED=$((FAILED + 1))
      STOP="$name"
      say "✗ $name 중단 · $(($(date +%s) - start))초 — 남은 단계를 못 쓰게 하는 실패: $FATAL_LINE"
    elif [ "$code" = 0 ]; then
      say "✓ $name $(($(date +%s) - start))초"
    else
      FAILED=$((FAILED + 1))
      say "✗ $name 종료 코드 $code · $(($(date +%s) - start))초"
      tail -12 "$part" | sed 's/^/    /' | tee -a "$OUT"
    fi
    rm -f "$part"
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
  local pair line
  if run build pnpm build; then
    for pair in "wire:shots docs/wire/results.json 와이어" "sian:w12:shots docs/sian-w12/results.json W12-시안"; do
      # shellcheck disable=SC2086
      set -- $pair
      if run "$1" pnpm "$1"; then
        line=$(count "$2") || FAILED=$((FAILED + 1))
        say "  $3 $line"
      fi
    done
  fi
  local VERDICT
  if [ "$STOP" != 0 ]; then
    VERDICT="판정: 중단 — $STOP · 모두 $(($(date +%s) - T0))초"
  else
    VERDICT="판정: $([ "$FAILED" = 0 ] && echo 통과 || echo "실패 $FAILED") · 모두 $(($(date +%s) - T0))초"
  fi
  {
    echo "$VERDICT"
    cat "$OUT"
    echo "자세히 $LOG"
  } > "$OUT.new" && mv "$OUT.new" "$OUT"
  echo "$VERDICT"
  echo "결과 파일: $OUT"
  local NOTIFY="$HOME/.claude/hooks/notify-done.sh"
  [ -x "$NOTIFY" ] && "$NOTIFY" "shots:w12" "$OUT"
  [ "$FAILED" = 0 ]
}
main "$@"
exit $?
