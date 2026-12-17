# 재현 기록

재현(로그 · 데이터 · 화면) → 실패하는 시험 → 원인 → 사람의 결정 → 수정 → 정상과 예외 시험 통과 → 배포 뒤 확인. AI의 첫 구현이 틀렸던 것도 적는다.

## R-001 CI에서 가드 시험 9건이 빨강 (2026-12-18)

- 재현: 첫 CI 실행의 `gate` 작업에서 `test/unit/guard.test.mjs` 9건 실패. 로컬에서 `GUARD_WORDS`를 넣고 돌리니 같은 9건이 실패
- 원인: `gate` 작업이 환경 변수로 받은 `GUARD_WORDS`를 시험이 만든 임시 git 레포의 훅이 물려받아, 시험용 목록 대신 CI 목록으로 검사함 (AI의 첫 구현이 틀림)
- 수정: 시험이 자식 프로세스에 넘기는 환경에서 `GUARD_WORDS` · `GIT_*`를 뺌(`cleanEnv()`) — d4795e6
- 확인: 로컬에서 `GUARD_WORDS`를 넣은 채 17건 초록 · CI 초록

## R-002 로컬 검사가 실패한 채 커밋 · push함 (2026-12-18)

- 재현: R-001 수정 커밋 뒤 `pnpm gate:fast`가 종료 코드 2(`cleanEnv()`의 JSDoc 타입 오류)였는데 커밋 · push가 먼저 됨 (AI의 작업 순서가 틀림)
- 수정: 타입을 `NodeJS.ProcessEnv`로 맞춤 — 66a62a9
- 재발 방지: 커밋 명령을 `pnpm gate:fast &&` 뒤에만 잇는다
- 확인: main CI 실행 guard · gate 성공
