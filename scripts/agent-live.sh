#!/usr/bin/env bash
# 사람이 터미널에서 돌리는 실제 모드 확인 — pnpm agent:live(뒤 순서 12-G · 시험 T-87 · 판정 G7)
# 키(ANTHROPIC_API_KEY)는 레포 밖 비밀 파일(SSS_AI_ENV · 기본 ~/.config/shop-sales-sync/ai.env)을 node --env-file로 시험에만 넘긴다 —
# 이 스크립트는 파일을 읽지 않는다(있는지만 봄). 결과 파일에 키 꼴(sk-ant-…)이 섞이면 가린다.
# 끝나면(통과 · 실패 · 중단 모두) Discord 알림 한 번 · 요약 .test-tmp/agent-live.txt(머리에 작업 트리 지문) · 전체 기록 .test-tmp/agent-live.log
# 남은 단계를 못 쓰게 하는 실패(시험 DB · 포트 · 메모리 · Docker)가 보이면 그 자리에서 끊고 「중단」 — scripts/lib/runner.sh
set -uo pipefail
# 전체를 main 안에 — 도는 동안 이 파일이 바뀌어도 엉뚱한 줄이 돌지 않음
main() {
  local ROOT OUT LOG T0 FAILED STOP ENV_FILE
  ROOT="$(cd "$(dirname "$0")/.." && pwd)"
  # shellcheck source=lib/runner.sh
  source "$ROOT/scripts/lib/runner.sh"
  OUT="${AGENT_LIVE_OUT_DIR:-$ROOT/.test-tmp}/agent-live.txt"
  LOG="${AGENT_LIVE_OUT_DIR:-$ROOT/.test-tmp}/agent-live.log"
  ENV_FILE="${SSS_AI_ENV:-$HOME/.config/shop-sales-sync/ai.env}"
  mkdir -p "$(dirname "$OUT")"
  cd "$ROOT" || return 2
  export NO_COLOR=1 FORCE_COLOR=0
  : > "$LOG"
  : > "$OUT"
  T0=$(date +%s)
  FAILED=0
  STOP=0
  say() { echo "$*" | tee -a "$OUT"; }
  say "shop-sales-sync agent:live · $(date '+%Y-%m-%d %H:%M:%S %Z') · $(git rev-parse --short HEAD) · 트리 $(fingerprint)"
  run() {
    local name="$1"
    shift
    local start code part
    [ "$STOP" = 0 ] || return 99
    start=$(date +%s)
    # 터미널에만(요약 파일에는 안 씀)
    echo "… $name 도는 중 — $(date +%H:%M:%S) 시작 · 멈추려면 Ctrl-C(단계를 끊고 「중단」으로 요약 · 알림)"
    part="$(dirname "$OUT")/agent-live-step.log"
    echo "===== $name: $*" >> "$LOG"
    watch_run "$part" "$@"
    code=$?
    sed -E -i 's/sk-ant-[A-Za-z0-9_-]+/sk-ant-…(가림)/g' "$part"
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
    fi
    # 시험이 찍은 판정 줄(실행 상태 · 토큰 · 제안 · 오류 유형) · 시험 수 · 실패한 시험 이름
    grep -E "^(T-51|T-81|E41) 실행|^ +Tests +[0-9]|^ +(×|FAIL) " "$part" | sed 's/^ */  /' | tee -a "$OUT"
    rm -f "$part"
    return "$code"
  }
  # 시작 전 확인(몇 초) — 실패면 긴 단계로 들어가지 않음
  if [ ! -f "$ENV_FILE" ]; then
    STOP="시작 전 확인"
    FAILED=1
    say "✗ 시작 전 확인 — 키 비밀 파일이 없음(SSS_AI_ENV 또는 ~/.config/shop-sales-sync/ai.env · 한 줄 ANTHROPIC_API_KEY=…)"
  elif ! docker info > /dev/null 2>&1; then
    STOP="시작 전 확인"
    FAILED=1
    say "✗ 시작 전 확인 — Docker에 닿지 않음(Docker Desktop을 켠 뒤 다시)"
  fi
  if run "로컬 DB(Docker)" docker compose -p shop-sales-sync up -d --wait; then
    run "T-87 실제 모드" node --env-file="$ENV_FILE" node_modules/vitest/vitest.mjs run --config vitest.live.config.mjs --reporter verbose
  fi
  sed -E -i 's/sk-ant-[A-Za-z0-9_-]+/sk-ant-…(가림)/g' "$OUT" "$LOG"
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
  [ -x "$NOTIFY" ] && "$NOTIFY" "agent:live" "$OUT"
  [ "$FAILED" = 0 ]
}
main "$@"
exit $?
