#!/usr/bin/env bash
# 사람이 돌리는 SQL 검산 — pnpm sql:hand(사람 확인 액션플랜 「SQL 조회 결과로 확인」) — 공개 DB를 읽기만 해 화면과 견줄 숫자를 찍는다(scripts/sql/hand.mjs)
# 연결 정보(DIRECT_URL_A · DIRECT_URL_B)는 레포 밖 비밀 파일(SSS_SUPABASE_ENV · 기본 ~/.config/shop-sales-sync/supabase.env)을 node --env-file로만 넘긴다 —
# 이 스크립트는 파일을 읽지 않는다(있는지만 봄). 결과에 연결 문자열 꼴(postgres://…)이 섞이면 가린다.
# SQL ①이 통과하면 이어서 ②③④를 공개 주소 화면과 견준다(scripts/sql/screen.mjs — 체험 관리자 계정 · 읽기만 · H-29 사용자 2026-12-24 「자동화로 네가 하지그래」).
# 끝나면(통과 · 결함 · 중단 모두) Discord 알림 한 번 · 요약 .test-tmp/sql-hand.txt(머리에 판정 · 작업 트리 지문)
set -uo pipefail
# 전체를 main 안에 — 도는 동안 이 파일이 바뀌어도 엉뚱한 줄이 돌지 않음
main() {
  local ROOT OUT PART ENV_FILE T0 CODE VERDICT SCODE SV
  ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
  # shellcheck source=../lib/runner.sh
  source "$ROOT/scripts/lib/runner.sh"
  OUT="${SQL_HAND_OUT_DIR:-$ROOT/.test-tmp}/sql-hand.txt"
  PART="${SQL_HAND_OUT_DIR:-$ROOT/.test-tmp}/sql-hand-step.log"
  ENV_FILE="${SSS_SUPABASE_ENV:-$HOME/.config/shop-sales-sync/supabase.env}"
  mkdir -p "$(dirname "$OUT")"
  cd "$ROOT" || return 2
  export NO_COLOR=1 FORCE_COLOR=0
  : > "$OUT"
  T0=$(date +%s)
  say() { echo "$*" | tee -a "$OUT"; }
  say "shop-sales-sync sql:hand · $(date '+%Y-%m-%d %H:%M:%S %Z') · $(git rev-parse --short HEAD) · 트리 $(fingerprint)"
  # 시작 전 확인(몇 초)
  if [ ! -f "$ENV_FILE" ]; then
    say "✗ 시작 전 확인 — DB 비밀 파일이 없음(SSS_SUPABASE_ENV 또는 ~/.config/shop-sales-sync/supabase.env)"
    VERDICT="판정: 중단 — 시작 전 확인 · 모두 $(($(date +%s) - T0))초"
    CODE=2
  else
    watch_run "$PART" node --env-file="$ENV_FILE" scripts/sql/hand.mjs
    CODE=$?
    sed -E -i 's#postgres(ql)?://[^ ]+#postgres://…(가림)#g' "$PART"
    tee -a "$OUT" < "$PART"
    if [ "$CODE" = 99 ]; then
      VERDICT="판정: 중단 — 읽기 · $FATAL_LINE"
    else
      VERDICT="$(grep -E '^판정: ' "$PART" | tail -1)"
      [ -n "$VERDICT" ] || VERDICT="판정: 실패 — 종료 코드 $CODE · 판정 줄 없음"
      if [ "$CODE" = 0 ]; then
        # ②③④ 화면 비교 — SQL 글(지금까지의 요약 파일)을 그대로 넘김
        say ""
        say "── 화면과 견줌(scripts/sql/screen.mjs)"
        : > "$PART"
        watch_run "$PART" node scripts/sql/screen.mjs "$OUT"
        SCODE=$?
        tee -a "$OUT" < "$PART"
        SV="$(grep -E '^판정: ' "$PART" | tail -1)"
        if [ "$SCODE" = 99 ]; then
          VERDICT="판정: 중단 — 화면 비교 · $FATAL_LINE"
        elif [ -z "$SV" ]; then
          VERDICT="판정: 실패 — 화면 비교 종료 코드 $SCODE · 판정 줄 없음"
        else
          # 「판정: 통과 — 화면 …」 + SQL ① 통과
          VERDICT="${SV%% — *} — SQL ① 통과 · ${SV#* — }"
        fi
        CODE=$SCODE
      fi
      VERDICT="$VERDICT · 모두 $(($(date +%s) - T0))초"
    fi
    rm -f "$PART"
  fi
  {
    echo "$VERDICT"
    cat "$OUT"
  } > "$OUT.new" && mv "$OUT.new" "$OUT"
  echo "$VERDICT"
  echo "결과 파일: $OUT"
  local NOTIFY="$HOME/.claude/hooks/notify-done.sh"
  # pnpm release 안에서는 끔(실행 한 번에 알림 한 번 — release가 끝에 알림)
  [ -z "${SSS_NO_NOTIFY:-}" ] && [ -x "$NOTIFY" ] && "$NOTIFY" "sql:hand" "$OUT"
  return "$CODE"
}
main "$@"
exit $?
