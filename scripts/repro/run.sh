#!/usr/bin/env bash
# 사람이 돌리는 재현 실행기(먼저 순서 9 · D-037) — pnpm repro:duplicate · repro:missing · repro:late-amount · repro:auth-stop · repro:all
# 사고마다: 막는 장치를 걷어낸 옛 꼴(scripts/repro/patches/<이름>.patch)을 레포 밖 worktree에 얹어 → 시험 빨강 · 장면(로그 · 데이터 · 화면)에서 사고가 남
#           → 지금 코드(이 작업 트리)에서 같은 시험 초록 · 같은 장면에서 사고가 나지 않음
# 결과 .test-tmp/repro-<이름>.txt(판정이 맨 위) · 전체 기록 .test-tmp/repro-<이름>.log · 화면 docs/repro/<사고>-<옛꼴|지금>-*.png · 끝나면(성공 · 실패 모두) 알림
# 로컬 Docker DB(Docker Desktop이 켜져 있어야 함) · 시험 DB sss_test · 장면 DB sss_demo_a(demo:*와 같음 — 실행마다 새로 만듦)
set -uo pipefail
NAME="${1:?duplicate · missing · late-amount · auth-stop · all}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT_DIR="$ROOT/.test-tmp"
OUT="$OUT_DIR/repro-$NAME.txt"
LOG="$OUT_DIR/repro-$NAME.log"
mkdir -p "$OUT_DIR"
cd "$ROOT"
export DATABASE_URL_TEST="${DATABASE_URL_TEST:-postgresql://postgres:postgres@127.0.0.1:55432/sss_test}"
export NO_COLOR=1 FORCE_COLOR=0
: > "$LOG"
node "$ROOT/scripts/repro/run.mjs" "$NAME" "$OUT" "$LOG"
STATUS=$?
echo "결과 파일: $OUT"
NOTIFY="$HOME/.claude/hooks/notify-done.sh"
[ -x "$NOTIFY" ] && "$NOTIFY" "repro:$NAME" "$OUT"
exit "$STATUS"
