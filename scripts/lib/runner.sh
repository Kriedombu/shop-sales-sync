#!/usr/bin/env bash
# 사람이 돌리는 긴 실행기(verify-run.sh · shots-run.sh)의 공용 부분 — 결정 D-043
# - watch_run: 단계 출력을 한 줄씩 보며, 남은 작업을 못 쓰게 만드는 실패(시험 DB · 포트 · 메모리 · 디스크 · Docker)가 보이면
#   그 자리에서 단계를 프로세스 묶음째 끊고 99를 돌려줌 → 실행기는 뒤 단계를 건너뛰고 「중단」으로 요약 · 끝 알림 한 번
#   (보통 시험 실패는 끊지 않음 — 한 번에 모든 실패를 봐야 원인 꼴을 묶어 고침)
# - fingerprint: 커밋 안 한 변경 · 새 파일까지 담은 작업 트리 지문 — 요약 머리에 적어, 결과가 지금 코드의 것인지 견줌
#   (실행 뒤 `bash scripts/lib/runner.sh fingerprint`가 요약 머리와 다르면 그 결과는 낡음)
# 백그라운드 작업(&)을 쓰지 않음: 단계 출력을 파이프로 받는 감시 고리가 끊음

# 이 낱말이 단계 출력에 나오면 남은 시험 · 그림은 모두 빨강이거나 뜻이 없음
FATAL_RE='EADDRINUSE|JavaScript heap out of memory|ENOSPC|dockerDesktopLinuxEngine|Cannot connect to the Docker daemon|ECONNREFUSED 127\.0\.0\.1:55432|reach database server at .?127\.0\.0\.1.?:55432'
FATAL_LINE=""

# watch_run <출력 파일> <명령…> — 명령의 종료 코드 · 중단이면 99(FATAL_LINE에 걸린 줄)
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
    while IFS= read -r line || [ -n "$line" ]; do
      printf '%s\n' "$line" >> "$part"
      if [ ! -s "$hitf" ] && [[ $line =~ $FATAL_RE ]]; then
        printf '%s\n' "$line" > "$hitf"
        kill -TERM -- "-$(cat "$pidf")" 2>/dev/null
      fi
    done
  }
  code=${PIPESTATUS[0]}
  if [ -s "$hitf" ]; then
    kill -KILL -- "-$(cat "$pidf")" 2>/dev/null
    FATAL_LINE=$(head -c 300 "$hitf")
    code=99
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
