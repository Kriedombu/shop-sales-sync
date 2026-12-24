#!/usr/bin/env bash
# 사람이 돌리는 배포 실행기(먼저 순서 11 · 결정 D-041)
#   pnpm deploy:env                운영 환경 변수를 Vercel에 넣음(비밀 파일 → vercel env add 표준 입력 · 값은 찍지 않음)
#   pnpm deploy:prod               운영 배포(vercel deploy --prod)
#   pnpm check:deploy before       배포 바로 앞: 고객사 DB 지문
#   pnpm check:deploy after        배포 바로 뒤: 지문 견줌 · 공개 주소 확인 D1 – D6 · 에이전트 A1 – A5 · 서버 로그
#   pnpm check:deploy agent        에이전트 줄만 다시(A1 – A5 · 모의 모드 · 제안 → 승인 → 실행 → 기록)
#   pnpm check:deploy cron         배포 뒤 첫 예약 다음: 예약이 실제로 큐를 비웠는지
# 연결 정보는 레포 밖 비밀 파일(SSS_SUPABASE_ENV · 기본 ~/.config/shop-sales-sync/supabase.env)을 node --env-file로만 넘긴다 —
# 이 스크립트는 파일을 읽지 않는다(있는지만 봄). 결과 파일 .test-tmp/deploy-<꼴>.txt → 끝나면(성공 · 실패 모두) 알림
set -uo pipefail
KIND="${1:?env · prod · check}"
MODE="${2:-}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENV_FILE="${SSS_SUPABASE_ENV:-$HOME/.config/shop-sales-sync/supabase.env}"
OUT_DIR="$ROOT/.test-tmp"
NAME="$KIND${MODE:+-$MODE}"
OUT="$OUT_DIR/deploy-$NAME.txt"
mkdir -p "$OUT_DIR"
cd "$ROOT"
{
  echo "shop-sales-sync deploy $NAME · $(date '+%Y-%m-%d %H:%M:%S %Z')"
  STATUS=0
  if [ ! -f "$ENV_FILE" ]; then
    echo "비밀 파일이 없음(SSS_SUPABASE_ENV 또는 ~/.config/shop-sales-sync/supabase.env)"
    STATUS=2
  elif ! command -v vercel > /dev/null; then
    echo "Vercel CLI가 없음"
    STATUS=2
  elif [ "$KIND" = prod ]; then
    # 운영 배포(첫 배포 승인 2026-12-21 · 결정 D-041) — 작업 트리를 올림(.vercelignore가 비밀 · 문서 · 시험을 뺌)
    # 먼저 함수 지역 = DB 지역인지 본다(어긋나면 올리지 않음 — scripts/deploy/region.mjs · R-073)
    node --env-file="$ENV_FILE" scripts/deploy/region.mjs 2>&1
    STATUS=${PIPESTATUS[0]}
    # 공개 배포에 실제 AI 모드 값(AI_MODE · 키)이 있으면 올리지 않는다(뒤 순서 12 · scripts/deploy/ai-mode.mjs)
    if [ "$STATUS" = 0 ]; then
      node scripts/deploy/ai-mode.mjs 2>&1
      STATUS=${PIPESTATUS[0]}
    fi
    if [ "$STATUS" = 0 ]; then
      vercel deploy --prod --yes 2>&1
      STATUS=${PIPESTATUS[0]}
    fi
  elif [ "$KIND" = env ]; then
    node --env-file="$ENV_FILE" scripts/deploy/env.mjs 2>&1
    STATUS=${PIPESTATUS[0]}
    if [ "$STATUS" = 0 ]; then
      node scripts/deploy/ai-mode.mjs 2>&1
      STATUS=${PIPESTATUS[0]}
    fi
  elif [ "$KIND" = check ]; then
    case "$MODE" in before | after | agent | cron) ;; *)
      echo "꼴은 before · after · agent · cron 가운데 하나"
      STATUS=2
      ;;
    esac
    if [ "$STATUS" = 0 ]; then
      node --env-file="$ENV_FILE" scripts/deploy/check.mjs "$MODE" 2>&1
      STATUS=${PIPESTATUS[0]}
    fi
  else
    echo "env · prod · check 가운데 하나"
    STATUS=2
  fi
  echo "종료 코드 $STATUS"
  exit "$STATUS"
} | tee "$OUT"
STATUS=${PIPESTATUS[0]}
echo "결과 파일: $OUT"
NOTIFY="$HOME/.claude/hooks/notify-done.sh"
# pnpm release 안에서는 끔(실행 한 번에 알림 한 번 — release가 끝에 알림)
[ -z "${SSS_NO_NOTIFY:-}" ] && [ -x "$NOTIFY" ] && "$NOTIFY" "deploy $NAME" "$OUT"
exit "$STATUS"
