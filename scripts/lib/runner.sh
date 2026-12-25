#!/usr/bin/env bash
# 사람이 돌리는 긴 실행기(verify-run.sh · shots-run.sh)의 공용 부분 — 결정 D-043
# - watch_run: 단계 출력을 한 줄씩 보며, 남은 작업을 못 쓰게 만드는 실패(시험 DB · 포트 · 메모리 · 디스크 · Docker)가 보이면
#   그 자리에서 단계를 프로세스 묶음째 끊고 99를 돌려줌 → 실행기는 뒤 단계를 건너뛰고 「중단」으로 요약 · 끝 알림 한 번
#   (보통 시험 실패는 끊지 않음 — 한 번에 모든 실패를 봐야 원인 꼴을 묶어 고침)
# - other_tests · browser_lock: 다른 레포 시험과의 겹침 기록 · 기계 전체 자물쇠(R-361 — 아래 설명)
# - fingerprint: 커밋 안 한 변경 · 새 파일까지 담은 작업 트리 지문 — 요약 머리에 적어, 결과가 지금 코드의 것인지 견줌
#   (실행 뒤 `bash scripts/lib/runner.sh fingerprint`가 요약 머리와 다르면 그 결과는 낡음)
# - 사람이 멈춤(Ctrl-C · 터미널 닫음 · 종료 신호): 단계는 새 세션(setsid)이라 터미널의 Ctrl-C가 닿지 않는다 → 감시 고리가 신호를 받아
#   단계를 묶음째 끊고 99(FATAL_LINE = STOPPED_LINE) · 실행기는 「중단」으로 요약 · 끝 알림 한 번. 고치기 전에는 Ctrl-C가 감시 고리만
#   죽여 단계는 출력을 버린 채 끝까지 돌고 실행기도 그 단계를 기다렸다(2026-12-21 · 재현 R-084)
# 백그라운드 작업(&)을 쓰지 않음: 단계 출력을 파이프로 받는 감시 고리가 끊음

# 이 낱말이 단계 출력에 나오면 남은 시험 · 그림은 모두 빨강이거나 뜻이 없음
FATAL_RE='EADDRINUSE|JavaScript heap out of memory|ENOSPC|dockerDesktopLinuxEngine|Cannot connect to the Docker daemon|ECONNREFUSED 127\.0\.0\.1:55432|reach database server at .?127\.0\.0\.1.?:55432'
FATAL_LINE=""
STOPPED_LINE="사람이 멈춤(Ctrl-C · 터미널 닫음 · 종료 신호)"
LOST_LINE="출력 감시가 끊김 — 이 단계 결과를 믿을 수 없음"

# 겹침(R-361): 같은 기계(스팀덱 8코어 · 7.8GB)에서 다른 레포의 브라우저 시험이 함께 돌면 시간을 재는 e2e가 몇 배 늦어 제한 시간에 끊긴다
# (2026-12-25 22:29 사고 스위치 e2e가 CI 17초 → 120초 넘음 — 같은 때 데모 B가 e2e 전체를 10번 되풀이). 끊을 일은 아니라(남은 단계는 쓸 수 있음)
# 요약에 「겹침」을 적어 원인 추적 없이 알아보게 하고, 기계 전체 자물쇠로 이 자물쇠를 쓰는 실행기끼리는 차례로 돈다
PROC_DIR="${PROC_DIR:-/proc}"
# 시험 실행기만(브라우저 · 서버는 세지 않음 — 시험이 끝난 뒤 남은 크롬이 늘 「겹침」으로 보였다 · 2026-12-26 R-362)
OTHER_RE='vitest|playwright test|node (.* )?--test( |$)|test/e2e/'
# other_tests — 이 레포 밖(같은 홈 아래)에서 도는 시험 프로세스의 폴더 이름(한 줄에 하나)
other_tests() {
  local root="${ROOT:-$PWD}" d cwd cmd
  for d in "$PROC_DIR"/[0-9]*; do
    cwd=$(readlink "$d/cwd" 2>/dev/null) || continue
    case "$cwd" in "$root" | "$root"/*) continue ;; "$HOME"/*) ;; *) continue ;; esac
    cmd=$(tr '\0' ' ' < "$d/cmdline" 2>/dev/null) || continue
    [[ $cmd =~ $OTHER_RE ]] || continue
    basename "$cwd"
  done | sort -u
}

# browser_lock — 기계 전체 자물쇠(이 자물쇠를 쓰는 실행기끼리 브라우저 · DB 시험을 차례로). 기다린 초를 BROWSER_LOCK_WAITED에
BROWSER_LOCK="${BROWSER_LOCK:-$HOME/.cache/browser-tests.lock}"
BROWSER_LOCK_WAITED=0
browser_lock() {
  [ -n "${BROWSER_LOCK_HELD:-}" ] && return 0
  local t0=$SECONDS
  mkdir -p "$(dirname "$BROWSER_LOCK")"
  exec 8> "$BROWSER_LOCK"
  if ! flock -n 8; then
    echo "… 다른 실행기가 기계 자물쇠($BROWSER_LOCK)를 쥐고 있어 풀릴 때까지 기다립니다 — $(date +%H:%M:%S)"
    flock 8
  fi
  BROWSER_LOCK_WAITED=$((SECONDS - t0))
  export BROWSER_LOCK_HELD=1
}

# watch_run <출력 파일> <명령…> — 명령의 종료 코드 · 중단이면 99(FATAL_LINE에 걸린 줄)
# OVERLAP_FILE이 있으면 출력 줄이 올 때 OVERLAP_EVERY초(기본 20)마다 other_tests를 떠 「시각 이름,…」을 덧붙임
watch_run() {
  local part="$1"
  shift
  local pidf hitf code
  pidf=$(mktemp)
  hitf=$(mktemp)
  : > "$part"
  FATAL_LINE=""
  # setsid: 단계가 띄운 프로세스(pnpm → vitest → 일꾼 · 브라우저)를 한 묶음으로 끊으려고 새 세션에서 돌림
  set +e
  (
    echo "$BASHPID" > "$pidf"
    exec setsid "$@"
  ) 2>&1 | {
    # 터미널의 Ctrl-C는 이 고리(실행기와 같은 묶음)에만 온다 — 단계 묶음을 끊고 출력이 끝날 때까지 마저 읽음
    trap 'printf "%s\n" "$STOPPED_LINE" > "$hitf"; kill -TERM -- "-$(cat "$pidf")" 2>/dev/null' INT TERM HUP
    local probe_at=0 others
    while IFS= read -r line || [ -n "$line" ]; do
      printf '%s\n' "$line" >> "$part"
      if [ -n "${OVERLAP_FILE:-}" ] && [ "$SECONDS" -ge "$probe_at" ]; then
        probe_at=$((SECONDS + ${OVERLAP_EVERY:-20}))
        others=$(other_tests | paste -sd, -)
        [ -n "$others" ] && printf '%s %s\n' "$(date +%H:%M)" "$others" >> "$OVERLAP_FILE"
      fi
      if [ ! -s "$hitf" ] && [[ $line =~ $FATAL_RE ]]; then
        printf '%s\n' "$line" > "$hitf"
        kill -TERM -- "-$(cat "$pidf")" 2>/dev/null
      fi
    done
  }
  local codes=("${PIPESTATUS[@]}")
  code=${codes[0]}
  # 감시 고리가 끝까지 읽지 못하고 끝남(신호 처리 밖의 죽음 — SIGKILL 등) → 단계 출력을 못 봤으니 단계의 종료 코드를 믿지 않음.
  # 고치기 전 Ctrl-C 뒤 e2e가 출력을 버린 채 0으로 끝나 요약에 거짓 「✓」가 남았다(2026-12-21 · R-084 · R-086)
  if [ "${codes[1]}" != 0 ] && [ ! -s "$hitf" ]; then
    printf '%s\n' "$LOST_LINE (감시 종료 코드 ${codes[1]})" > "$hitf"
  fi
  if [ -s "$hitf" ]; then
    kill -KILL -- "-$(cat "$pidf")" 2>/dev/null
    FATAL_LINE=$(head -c 300 "$hitf")
    code=99
  fi
  # 단계가 끝난 뒤 그 묶음에 남은 프로세스(시험이 끄지 못한 서버 · 브라우저)를 거둠 — 수를 LEFTOVER에(R-362).
  # 고치기 전: e2e 정리 훅이 멈춰 끄지 못한 Next 서버가 게이트가 끝난 뒤에도 포트 3948을 쥐어 다음 실행이 EADDRINUSE였다
  local group
  group=$(cat "$pidf")
  LEFTOVER=$(ps -eo pgid= | awk -v g="$group" '$1 == g' | wc -l)
  if [ "$LEFTOVER" -gt 0 ]; then
    kill -TERM -- "-$group" 2>/dev/null
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      ps -eo pgid= | awk -v g="$group" '$1 == g' | grep -q . || break
      sleep 0.3
    done
    kill -KILL -- "-$group" 2>/dev/null
  fi
  rm -f "$pidf" "$hitf"
  return "$code"
}

# fingerprint — 작업 트리 지문 12자(.gitignore가 뺀 파일은 담지 않음)
fingerprint() {
  local idx tree
  idx=$(mktemp)
  cp "$(git rev-parse --git-dir)/index" "$idx" 2>/dev/null || rm -f "$idx"
  GIT_INDEX_FILE="$idx" git add -A >/dev/null 2>&1
  tree=$(GIT_INDEX_FILE="$idx" git write-tree 2>/dev/null)
  rm -f "$idx"
  echo "${tree:0:12}"
}

if [ "${BASH_SOURCE[0]}" = "$0" ] && [ "${1:-}" = fingerprint ]; then
  fingerprint
fi
