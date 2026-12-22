#!/usr/bin/env bash
# 사람이 돌리는 실행기 pnpm perf(뒤 순서 14 · 결정 D-049 · 명세 data-model.md 「성능 측정 DB」) — 30만 건 측정 DB를 만들고 꼴 셋을 재
# README 「성능 기록」 절 · docs/perf/plans.md를 다시 쓴다. 결과 파일 .test-tmp/perf.txt(판정이 맨 위) → 끝나면(통과 · 실패 · 중단 모두) 알림 한 번
# 실행기 꼴(D-043): 시작 때 Docker 확인 → 닿지 않으면 긴 단계로 들어가지 않음 · 남은 일을 못 쓰게 하는 실패(DB 연결 거절 · 메모리 · 디스크)는
# 그 자리에서 끊고 「판정: 중단」 · 머리에 작업 트리 지문(지금 지문과 다르면 낡은 결과) · 전체를 main 안에
set -uo pipefail
main() {
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=../lib/runner.sh
source "$ROOT/scripts/lib/runner.sh"
OUT_DIR="${PERF_OUT_DIR:-$ROOT/.test-tmp}" # 시험(test/unit/runner.test.mjs)은 임시 폴더로
VITEST="${PERF_VITEST:-node_modules/.bin/vitest}" # 시험은 가짜 측정으로
OUT="$OUT_DIR/perf.txt"
LOG="$OUT_DIR/perf.log"
BODY="$OUT_DIR/perf-body.txt"
mkdir -p "$OUT_DIR"
cd "$ROOT"
export NO_COLOR=1 FORCE_COLOR=0 PERF_BODY="$BODY"
export DATABASE_URL_TEST="${DATABASE_URL_TEST:-postgresql://postgres:postgres@127.0.0.1:55432/sss_test}"
rm -f "$BODY"
: > "$LOG"
HEAD="shop-sales-sync perf · $(date '+%Y-%m-%d %H:%M:%S %Z') · $(git rev-parse --short HEAD)$(git diff --quiet HEAD -- . 2>/dev/null || echo ' + 커밋 안 한 변경') · 트리 $(fingerprint)"
echo "$HEAD"
T0=$(date +%s)
VERDICT=""
STATUS=0
# 시작 전 짧은 확인(몇 초) — Docker · 로컬 DB
if ! docker info > /dev/null 2>&1; then
  VERDICT="판정: 중단 — 시작 전 확인 · Docker에 닿지 않음(Docker Desktop을 켜고 다시)"
  STATUS=2
elif ! docker compose -p shop-sales-sync up -d --wait >> "$LOG" 2>&1; then
  VERDICT="판정: 중단 — 시작 전 확인 · 로컬 DB(Docker compose)를 띄우지 못함"
  STATUS=2
else
  # 병렬 쿼리의 공유 메모리 — 64MB(Docker 기본)면 30분 뒤 90일 측정에서 멈춤(R-306). compose.yaml shm_size가 걸린 컨테이너인지
  SHM="$(docker inspect -f '{{.HostConfig.ShmSize}}' "$(docker compose -p shop-sales-sync ps -q postgres 2>> "$LOG")" 2>> "$LOG")"
  case "$SHM" in '' | *[!0-9]*) SHM=0 ;; esac
  if [ "$SHM" -lt 536870912 ]; then
    VERDICT="판정: 중단 — 시작 전 확인 · 로컬 DB 공유 메모리(/dev/shm) $((SHM / 1048576))MB — 512MB 이상이어야 함(compose.yaml shm_size · 옛 컨테이너면 docker compose -p shop-sales-sync up -d --force-recreate)"
    STATUS=2
  fi
fi
if [ "$STATUS" = 0 ]; then
  echo "… 측정 도는 중 — $(date +%H:%M:%S) 시작(데이터 만들기 몇 분 + 꼴 셋 측정 수십 분 추정) · 멈추려면 Ctrl-C(끊고 「중단」으로 요약 · 알림)"
  PART="$OUT_DIR/perf-step.log"
  watch_run "$PART" "$VITEST" run --config vitest.perf.config.mjs --reporter verbose
  STATUS=$?
  cat "$PART" >> "$LOG"
  grep -E "^[0-9]\. |^   " "$PART" | tail -40
  rm -f "$PART"
  if [ "$STATUS" = 99 ]; then
    VERDICT="판정: 중단 — 측정 · $FATAL_LINE"
  elif [ -s "$BODY" ] && head -1 "$BODY" | grep -q "^판정: "; then
    VERDICT="$(head -1 "$BODY")"
    [ "$STATUS" = 0 ] || case "$VERDICT" in "판정: 통과"*) VERDICT="판정: 실패 — 종료 코드 $STATUS(본문은 통과라 적었으나 측정이 실패로 끝남)" ;; esac
  else
    VERDICT="판정: 실패 — 종료 코드 $STATUS · 본문 없음(자세히 $LOG)"
  fi
  if [ "$STATUS" = 0 ]; then
    node_modules/.bin/prettier --write --log-level warn README.md docs/perf/plans.md >> "$LOG" 2>&1 || {
      STATUS=1
      VERDICT="판정: 실패 — README 서식 맞춤 실패(자세히 $LOG)"
    }
  fi
fi
VERDICT="$VERDICT · 모두 $(($(date +%s) - T0))초"
# 판정을 맨 위로 — 알림은 결과 파일 앞부분만 붙임
{
  echo "$VERDICT"
  echo "$HEAD"
  [ -s "$BODY" ] && tail -n +2 "$BODY"
  echo "자세히 $LOG"
} > "$OUT"
rm -f "$BODY"
echo "$VERDICT"
echo "결과 파일: $OUT"
NOTIFY="$HOME/.claude/hooks/notify-done.sh"
[ -x "$NOTIFY" ] && "$NOTIFY" "perf" "$OUT"
exit "$STATUS"
}
main "$@"
exit $?
