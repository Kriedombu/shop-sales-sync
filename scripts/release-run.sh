#!/usr/bin/env bash
# 사람이 돌리는 다시 배포 실행기 — pnpm release [--repeat <횟수> <시험 파일…>] (결정 D-062 · 사용자 2026-12-25 「스크립트 하나로」)
# 한 줄로 차례대로: 게이트 전체(pnpm verify) → [고친 시험 되풀이(pnpm verify:repeat)] → 예약 앞뒤 59분이면 벗어날 때까지 기다림
#   → 배포 전 확인(check:deploy before) → 운영 배포(deploy:prod) → 배포 뒤 확인(check:deploy after) → SQL 검산 · 화면 견줌(sql:hand)
# - 앞 단계가 실패하면 뒤 단계는 돌지 않음(빨강 코드를 올리지 않음 · 올리지 못했으면 확인하지 않음)
# - 같은 작업 트리에서 이미 통과한 게이트 · 되풀이(요약 머리의 트리 지문이 지금과 같음)는 다시 돌리지 않고 그 결과를 씀
# - 시작 전 몇 초짜리 확인: 커밋 안 한 변경 · push 안 한 커밋 없음(배포는 작업 트리를 올림 — 올린 것 = 기록한 커밋) · Docker ·
#   비밀 파일이 있는지(열지 않음) · Vercel CLI. 하나라도 걸리면 긴 단계로 들어가지 않음
# - 요약 .test-tmp/release.txt(단계마다 판정 줄과 그 단계 요약 파일) · 전체 기록 .test-tmp/release.log · 끝 알림 한 번
#   (단계 실행기들의 알림은 SSS_NO_NOTIFY=1로 끔 — 실행 한 번에 알림 한 번)
# - 배포 뒤 첫 예약 다음 확인(check:deploy cron)은 예약을 기다려야 해서 넣지 않음 — 필요하면 따로
# 시험: test/unit/release-run.test.mjs(가짜 pnpm · docker · vercel · sleep을 PATH 앞에 · 임시 레포 · HOME 임시)
set -uo pipefail
# 전체를 main 안에 — bash가 끝까지 읽은 뒤 돌므로 도는 동안 이 파일이 바뀌어도 엉뚱한 줄이 돌지 않음(D-043)
main() {
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=lib/runner.sh
source "$ROOT/scripts/lib/runner.sh"
OUT_DIR="${RELEASE_OUT_DIR:-$ROOT/.test-tmp}"
OUT="$OUT_DIR/release.txt"
LOG="$OUT_DIR/release.log"
ENV_FILE="${SSS_SUPABASE_ENV:-$HOME/.config/shop-sales-sync/supabase.env}"
mkdir -p "$OUT_DIR"
cd "$ROOT"

REPEAT_N=""
REPEAT_FILES=()
while [ $# -gt 0 ]; do
  case "$1" in
    --) shift ;;
    --repeat)
      REPEAT_N="${2:-}"
      shift 2 || true
      while [ $# -gt 0 ] && [ "${1#--}" = "$1" ]; do
        REPEAT_FILES+=("$1")
        shift
      done
      ;;
    *)
      echo "쓰는 법: pnpm release [--repeat <횟수> <시험 파일…>]"
      exit 2
      ;;
  esac
done
if [ -n "$REPEAT_N" ] || [ ${#REPEAT_FILES[@]} -gt 0 ]; then
  case "$REPEAT_N" in '' | *[!0-9]*)
    echo "쓰는 법: pnpm release --repeat <횟수> <시험 파일…>"
    exit 2
    ;;
  esac
  [ ${#REPEAT_FILES[@]} -gt 0 ] || {
    echo "--repeat 뒤에 시험 파일을 하나 이상 주세요"
    exit 2
  }
fi

export SSS_NO_NOTIFY=1
: > "$LOG"
: > "$OUT"
say() { echo "$*" | tee -a "$OUT"; }
FP=$(fingerprint)
say "shop-sales-sync release · $(date '+%Y-%m-%d %H:%M:%S %Z') · $(git rev-parse --short HEAD) · 트리 $FP${REPEAT_N:+ · 되풀이 $REPEAT_N × ${REPEAT_FILES[*]}}"
T0=$(date +%s)
STOP=""

# 시작 전 확인(몇 초)
pre() { STOP="시작 전 확인"; say "✗ 시작 전 확인: $*"; }
if [ -n "$(git status --porcelain)" ]; then
  pre "커밋 안 한 변경이 있음 — 배포는 작업 트리를 올리므로 커밋 · push한 뒤 다시"
elif ! UP=$(git rev-parse '@{u}' 2>/dev/null); then
  pre "올라갈 원격 갈래가 없음"
elif [ "$UP" != "$(git rev-parse HEAD)" ]; then
  pre "push 안 한 커밋이 있음(또는 원격이 앞섬) — 맞춘 뒤 다시"
elif ! docker info > /dev/null 2>&1; then
  pre "Docker에 닿지 않음 — Docker Desktop을 켜고 다시"
elif [ ! -f "$ENV_FILE" ]; then
  pre "비밀 파일이 없음(SSS_SUPABASE_ENV 또는 ~/.config/shop-sales-sync/supabase.env)"
elif ! command -v vercel > /dev/null; then
  pre "Vercel CLI가 없음"
fi

# 요약 파일의 판정 줄 — 맨 윗줄이 판정이면 그것(verify · sql:hand), 아니면 마지막 판정 줄(check:deploy)
verdict_of() {
  [ -f "$1" ] || return 0
  if head -1 "$1" | grep -q '^판정:'; then head -1 "$1"; else grep '^판정:' "$1" | tail -1; fi
}

# 단계 하나 — 이름 · 요약 파일 · 명령
step() {
  local name="$1" sum="$2"
  shift 2
  [ -z "$STOP" ] || return 0
  local start code part
  start=$(date +%s)
  echo "… $name 도는 중 — $(date +%H:%M:%S) 시작 · 멈추려면 Ctrl-C(단계를 끊고 「중단」으로 요약 · 알림)"
  part="$OUT_DIR/release-step.log"
  echo "===== $name: $*" >> "$LOG"
  rm -f "$sum"
  watch_run "$part" "$@"
  code=$?
  cat "$part" >> "$LOG"
  rm -f "$part"
  local v
  v=$(verdict_of "$sum")
  if [ "$code" = 0 ]; then
    say "✓ $name $(($(date +%s) - start))초 — ${v:-판정 줄 없음} · $sum"
  else
    STOP="$name"
    say "✗ $name 종료 코드 $code · $(($(date +%s) - start))초 — ${v:-판정 줄 없음}${FATAL_LINE:+ · $FATAL_LINE} · $sum"
    say "  뒤 단계는 돌지 않음"
  fi
}

# 같은 트리에서 이미 통과한 요약이면 건너뜀 — 「판정: 통과」 · 머리의 트리 지문 = 지금 · (되풀이면) 같은 파일 목록
already() {
  local sum="$1" want="${2:-}"
  [ -f "$sum" ] || return 1
  head -1 "$sum" | grep -q '^판정: 통과' || return 1
  sed -n 2p "$sum" | grep -q "트리 $FP" || return 1
  [ -z "$want" ] || sed -n 2p "$sum" | grep -qF "파일: $want" || return 1
}

VA="$OUT_DIR/verify-all.txt"
if [ -z "$STOP" ] && already "$VA"; then
  say "✓ 게이트 전체 — 같은 트리에서 이미 통과(다시 돌리지 않음) · $VA"
else
  step "게이트 전체" "$VA" pnpm verify
fi

if [ -n "$REPEAT_N" ]; then
  VR="$OUT_DIR/verify-repeat.txt"
  if [ -z "$STOP" ] && already "$VR" "$REPEAT_N ${REPEAT_FILES[*]}"; then
    say "✓ 되풀이 — 같은 트리 · 같은 파일로 이미 통과(다시 돌리지 않음) · $VR"
  else
    step "되풀이 $REPEAT_N × ${REPEAT_FILES[*]}" "$VR" pnpm verify:repeat "$REPEAT_N" "${REPEAT_FILES[@]}"
  fi
fi

# 예약 앞뒤 59분이면 벗어날 때까지 기다림(1분마다 다시 셈 · Ctrl-C면 중단)
if [ -z "$STOP" ]; then
  trap 'STOP="사람이 멈춤(기다리는 중)"' INT TERM HUP
  while [ -z "$STOP" ]; do
    W=$(node scripts/release/window.mjs)
    SECS=$(echo "$W" | head -1)
    case "$SECS" in '' | *[!0-9]*)
      STOP="예약 시각 계산"
      say "✗ 예약 시각을 셈하지 못함: $W"
      break
      ;;
    esac
    [ "$SECS" -gt 0 ] || break
    echo "… $(echo "$W" | sed -n 2p) — 남은 $((SECS / 60))분"
    sleep $((SECS < 60 ? SECS : 60))
  done
  trap - INT TERM HUP
  [ -n "$STOP" ] && [ "$STOP" != "예약 시각 계산" ] && say "✗ $STOP — 배포하지 않음"
fi

step "배포 전 확인" "$OUT_DIR/deploy-check-before.txt" pnpm check:deploy before
step "운영 배포" "$OUT_DIR/deploy-prod.txt" pnpm deploy:prod
step "배포 뒤 확인" "$OUT_DIR/deploy-check-after.txt" pnpm check:deploy after
step "SQL 검산 · 화면 견줌" "$OUT_DIR/sql-hand.txt" pnpm sql:hand

STATUS=0
if [ -n "$STOP" ]; then
  STATUS=1
  VERDICT="판정: 중단 — $STOP · 모두 $(($(date +%s) - T0))초"
else
  VERDICT="판정: 통과 — 게이트 · 배포 · 배포 뒤 확인 · SQL 검산 · 모두 $(($(date +%s) - T0))초"
fi
echo "$VERDICT"
{
  echo "$VERDICT"
  cat "$OUT"
  echo "자세히 $LOG"
} > "$OUT.new" && mv "$OUT.new" "$OUT"
echo "결과 파일: $OUT"
NOTIFY="$HOME/.claude/hooks/notify-done.sh"
[ -x "$NOTIFY" ] && "$NOTIFY" "release" "$OUT"
exit "$STATUS"
}
main "$@"
exit $?
