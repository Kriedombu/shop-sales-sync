#!/usr/bin/env bash
# 사람이 터미널에서 돌리는 게이트 실행기 — pnpm verify(전체) · verify:fast · verify:db · verify:e2e [시험 파일…]
#   · verify:repeat <횟수> <시험 파일…> — 새 시험 · 고친 시험을 그 횟수만큼 되풀이(전역 규칙 「새 시험은 10번」 · 먼저 순서 9-H).
#     db · e2e는 같은 시험 DB를 쓰므로 차례로 되풀이(동시에 돌리지 않음) · e2e가 있으면 먼저 한 번 빌드
#   · verify:browser — 브라우저 점검(scripts/browser-check/run.mjs · 엔진 셋 · 점검 표는 .test-tmp/browser-check/summary.md).
#     점검용 DB(sss_bc_*) · 포트(3975 · 3976)는 게이트와 따로 — 그래도 같은 기계 부하라 게이트와 겹쳐 돌리지 않는다
# Claude 세션이 게이트를 직접 돌리면 출력이 대화에 쌓여 토큰을 많이 쓴다(사용자 2026-12-20) → 사람이 돌리고 짧은 요약 파일만 Claude가 읽는다.
#   요약 .test-tmp/verify-<꼴>.txt — 단계마다 종료 코드 · 걸린 시간 · 시험 수 · 실패한 시험 이름만(초록이면 몇 줄)
#   전체 기록 .test-tmp/verify-<꼴>.log — 실패를 자세히 볼 때만
# 단계는 package.json gate:fast · gate와 같다. 앞 단계가 실패해도 뒤 단계를 돈다(한 번에 모든 실패를 봄) — 다만 DB를 못 띄우거나 빌드가 실패하면 그 뒤 db · e2e는 건너뜀.
# 시험 DB: DATABASE_URL_TEST가 없으면 로컬 Docker compose(127.0.0.1:55432) — Docker Desktop이 켜져 있어야 함. 끝나면(성공 · 실패 모두) 알림
set -uo pipefail
# 전체를 main 안에 — bash가 끝까지 읽은 뒤 돌므로 도는 동안 이 파일이 바뀌어도 엉뚱한 줄이 돌지 않음(D-043)
main() {
MODE="${1:-all}"
shift || true
case "$MODE" in all | fast | db | e2e | repeat | browser) ;; *)
  echo "꼴은 all · fast · db · e2e · repeat · browser 가운데 하나"
  exit 2
  ;;
esac
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=lib/runner.sh
source "$ROOT/scripts/lib/runner.sh"
OUT_DIR="${VERIFY_OUT_DIR:-$ROOT/.test-tmp}" # 시험(test/unit/runner.test.mjs)은 임시 폴더로
OUT="$OUT_DIR/verify-$MODE.txt"
LOG="$OUT_DIR/verify-$MODE.log"
mkdir -p "$OUT_DIR"
cd "$ROOT"
export DATABASE_URL_TEST="${DATABASE_URL_TEST:-postgresql://postgres:postgres@127.0.0.1:55432/sss_test}"
export NO_COLOR=1 FORCE_COLOR=0
: > "$LOG"
: > "$OUT"
say() { echo "$*" | tee -a "$OUT"; }
FAILED=0
BLOCKED=0
STOP=0

# 단계 하나 — 이름 · 명령. 요약에 한 줄(+ 실패면 실패한 시험 이름이나 끝 몇 줄)
step() {
  local name="$1"
  shift
  local start end code part
  [ "$STOP" = 0 ] || return 99
  start=$(date +%s)
  # 터미널에만(요약 파일에는 안 씀) — 긴 단계(e2e 수십 분)가 멈춘 것처럼 보이지 않게
  echo "… $name 도는 중 — $(date +%H:%M:%S) 시작 · 멈추려면 Ctrl-C(단계를 끊고 「중단」으로 요약 · 알림)"
  part="$OUT_DIR/verify-step.log"
  echo "===== $name: $*" >> "$LOG"
  OVERLAP_FILE="$OUT_DIR/verify-overlap.tmp"
  : > "$OVERLAP_FILE"
  watch_run "$part" "$@"
  code=$?
  end=$(date +%s)
  cat "$part" >> "$LOG"
  local tests
  tests=$(grep -E "^ +Tests +[0-9]" "$part" | tail -1 | sed -E 's/^ +//')
  if [ "$code" = 99 ]; then
    FAILED=$((FAILED + 1))
    STOP="$name"
    say "✗ $name 중단 · $((end - start))초 — 남은 단계를 못 쓰게 하는 실패: $FATAL_LINE"
    say "  뒤 단계는 돌지 않음 — 위 원인을 고친 뒤 다시"
  elif [ "$code" = 0 ]; then
    say "✓ $name $((end - start))초${tests:+ · $tests}"
  else
    FAILED=$((FAILED + 1))
    say "✗ $name 종료 코드 $code · $((end - start))초${tests:+ · $tests}"
    if grep -qE "^ (FAIL|×)| × " "$part"; then
      grep -E "^ FAIL | × " "$part" | sed -E 's/ [0-9]+ms$//' | sort -u | head -20 | sed 's/^/    /' | tee -a "$OUT"
    else
      grep -vE "^\s*$" "$part" | tail -12 | sed 's/^/    /' | tee -a "$OUT"
    fi
  fi
  # 겹침(R-361) — 이 단계가 도는 동안 다른 레포의 시험이 돌았으면 그 단계 줄 밑에(시간을 재는 시험의 실패는 늦음 탓일 수 있음)
  # 단계가 남긴 프로세스를 거뒀으면(R-362) — 다음 단계 · 다음 실행의 포트 충돌을 막음
  if [ "${LEFTOVER:-0}" -gt 0 ]; then
    say "  ⚠ 남은 프로세스 ${LEFTOVER}개를 거둠 — 시험이 끄지 못한 서버 · 브라우저(정리 훅이 끊겼을 수 있음 · R-362)"
  fi
  # 60초 넘는 단계만(짧은 검사는 늦어도 끊기지 않음 · 줄마다 적으면 요약이 묻힘 — R-362)
  if [ -s "$OVERLAP_FILE" ] && [ $((end - start)) -ge "${OVERLAP_MIN_SECS:-60}" ]; then
    say "  ⚠ 겹침: 이 단계가 도는 동안 다른 레포의 시험이 돎 — $(head -1 "$OVERLAP_FILE" | cut -d' ' -f1) – $(tail -1 "$OVERLAP_FILE" | cut -d' ' -f1) · $(cut -d' ' -f2 "$OVERLAP_FILE" | tr ',' '\n' | sort -u | paste -sd, -) · 제한 시간에 끊긴 시험은 그쪽이 끝난 뒤 그 파일만 다시(R-361)"
  fi
  rm -f "$part" "$OVERLAP_FILE"
  return "$code"
}

say "shop-sales-sync verify:$MODE · $(date '+%Y-%m-%d %H:%M:%S %Z') · $(git rev-parse --short HEAD)$(git diff --quiet HEAD -- . 2>/dev/null || echo ' + 커밋 안 한 변경') · 트리 $(fingerprint)${*:+ · 파일: $*}"
T0=$(date +%s)

# 시작 전 짧은 확인 — 시험 DB가 필요한 꼴은 Docker부터(몇 초). 닿지 않으면 긴 단계로 들어가지 않음
if [ "$MODE" = all ] || [ "$MODE" = db ] || [ "$MODE" = e2e ] || [ "$MODE" = browser ]; then
  if ! docker info > /dev/null 2>&1; then
    FAILED=1
    STOP="시작 전 확인"
    say "✗ 시작 전 확인: Docker에 닿지 않음 — Docker Desktop을 켜고(설정 → Resources → WSL integration → Ubuntu) 다시"
  fi
fi

# 기계 자물쇠 · 시작 때 겹침(R-361) — 시험 DB · 브라우저를 쓰는 꼴만
if [ "$STOP" = 0 ] && [ "$MODE" != fast ]; then
  browser_lock
  [ "$BROWSER_LOCK_WAITED" -gt 0 ] && say "⏳ 다른 실행기가 기계 자물쇠를 쥐고 있어 ${BROWSER_LOCK_WAITED}초 기다림"
  START_OTHERS=$(other_tests | paste -sd, -)
  [ -n "$START_OTHERS" ] && say "⚠ 시작할 때 다른 레포의 시험이 돎: $START_OTHERS — 겹친 단계에는 「겹침」을 적음(R-361)"
fi

if [ "$MODE" = all ] || [ "$MODE" = fast ]; then
  step guard pnpm guard
  step spec:check pnpm spec:check
  step theme:check pnpm theme:check
  step sian:check pnpm sian:check
  step palette:check pnpm palette:check
  step typecheck pnpm typecheck
  step lint pnpm lint
  step format:check pnpm format:check
  step kui:check pnpm kui:check
  step copy:check pnpm copy:check
  step test:unit pnpm test:unit
fi

if [ "$MODE" = repeat ]; then
  N="${1:-}"
  shift || true
  case "$N" in '' | *[!0-9]*)
    echo "쓰는 법: pnpm verify:repeat <횟수> <시험 파일…>"
    exit 2
    ;;
  esac
  [ $# -gt 0 ] || {
    echo "시험 파일을 하나 이상 주세요"
    exit 2
  }
  for f in "$@"; do
    [ -f "$f" ] || {
      echo "시험 파일이 없습니다: $f"
      exit 2
    }
  done
  NEED_DB=0
  NEED_BUILD=0
  for f in "$@"; do
    case "$f" in
      test/db/*) NEED_DB=1 ;;
      test/e2e/*)
        NEED_DB=1
        NEED_BUILD=1
        ;;
    esac
  done
  if [ "$NEED_DB" = 1 ]; then
    step "로컬 DB(Docker)" docker compose -p shop-sales-sync up -d --wait || {
      [ "$STOP" = 0 ] && say "  Docker Desktop을 켠 뒤 다시 돌리세요"
      BLOCKED=1
    }
  fi
  if [ "$BLOCKED" = 0 ] && [ "$NEED_BUILD" = 1 ]; then
    step build pnpm build || BLOCKED=2
  fi
  if [ "$BLOCKED" = 0 ]; then
    for i in $(seq 1 "$N"); do
      for f in "$@"; do
        proj=unit
        case "$f" in test/db/*) proj=db ;; test/e2e/*) proj=e2e ;; esac
        step "$i/$N $f" pnpm exec vitest run --project "$proj" "$f"
      done
    done
  fi
fi

if [ "$MODE" = browser ]; then
  step "로컬 DB(Docker)" docker compose -p shop-sales-sync up -d --wait || BLOCKED=1
  [ "$BLOCKED" = 0 ] && { step build pnpm build || BLOCKED=2; }
  if [ "$BLOCKED" = 0 ]; then
    step "브라우저 점검(${ENGINES:-chromium firefox webkit})" env BC_OUT="$OUT_DIR/browser-check" node scripts/browser-check/run.mjs
    BC="$OUT_DIR/browser-check/summary.md"
    [ -f "$BC" ] && { echo "  점검 표: $BC"; sed -n '3,40p' "$BC" | grep -E '^\| ' | sed 's/^/  /'; } | tee -a "$OUT"
  fi
fi

if [ "$MODE" != fast ] && [ "$MODE" != repeat ] && [ "$MODE" != browser ]; then
  step "로컬 DB(Docker)" docker compose -p shop-sales-sync up -d --wait || {
    [ "$STOP" = 0 ] && say "  Docker Desktop을 켠 뒤 다시 돌리세요 — db · e2e 건너뜀"
    BLOCKED=1
  }
fi
if [ "$BLOCKED" = 0 ] && { [ "$MODE" = all ] || [ "$MODE" = e2e ]; }; then
  # e2e는 빌드한 앱을 띄워 시험하므로 늘 지금 코드로 빌드
  step build pnpm build || {
    [ "$STOP" = 0 ] && say "  빌드 실패 — e2e 건너뜀"
    BLOCKED=2
  }
fi
if [ "$BLOCKED" != 1 ] && { [ "$MODE" = all ] || [ "$MODE" = db ]; }; then
  step test:db pnpm test:db
fi
if [ "$BLOCKED" = 0 ] && { [ "$MODE" = all ] || [ "$MODE" = e2e ]; }; then
  step test:e2e pnpm test:e2e "$@"
fi

STATUS=0
[ "$FAILED" -gt 0 ] && STATUS=1
if [ "$STOP" != 0 ]; then
  VERDICT="판정: 중단 — $STOP · 모두 $(($(date +%s) - T0))초"
else
  VERDICT="판정: $([ "$STATUS" = 0 ] && echo 통과 || echo "실패 $FAILED단계") · 모두 $(($(date +%s) - T0))초"
fi
echo "$VERDICT"
# 판정을 맨 위로 — Discord 알림은 요약 파일 앞 1,500자만 붙이므로 실패가 길어도 판정이 보이게
{
  echo "$VERDICT"
  cat "$OUT"
  echo "자세히 $LOG"
} > "$OUT.new" && mv "$OUT.new" "$OUT"
echo "결과 파일: $OUT"
NOTIFY="$HOME/.claude/hooks/notify-done.sh"
# pnpm release 안에서는 끔(실행 한 번에 알림 한 번 — release가 끝에 알림)
[ -z "${SSS_NO_NOTIFY:-}" ] && [ -x "$NOTIFY" ] && "$NOTIFY" "verify:$MODE" "$OUT"
exit "$STATUS"
}
main "$@"
exit $?
