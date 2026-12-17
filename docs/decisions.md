# 결정 기록

결정마다 근거를 적는다. 대안을 견준 결정은 장단 · 구현 비용 · 확인 방법을 함께 적는다.

## D-001 TypeScript는 6.0.3에 고정한다 (2026-12-18)

- 결정: `typescript` 6.0.3
- 근거: 7.0.2를 넣으면 `eslint-config-next` 16.5.0의 피어 범위(`<6.1.0`)를 벗어나 설치가 거부된다
- 확인 방법: `pnpm install`이 피어 경고 없이 끝나고 `pnpm typecheck` · `pnpm lint`가 0
- 다시 볼 때: `eslint-config-next`가 피어 범위를 넓히면 올린다

## D-002 공개 레포 가드는 스크립트 하나를 로컬 훅과 CI가 함께 부른다 (2026-12-18)

- 결정: `scripts/guard.mjs` 하나에 모드(`staged` · `message` · `pre-push` · `ci` · `range` · `tree`)를 두고, `.githooks/`의 세 훅과 CI `guard` 작업이 모두 이것을 부른다
- 근거: 검사 규칙이 두 군데에 있으면 한쪽만 고쳐지는 일이 생긴다. 공개 레포라 CI는 push 뒤에 돈다 — 막는 것은 로컬 훅이고 CI는 알아채는 장치다
- 금지어 목록은 레포 밖에 둔다(로컬은 `git config guard.listPath`, CI는 Actions 비밀 값 `GUARD_WORDS`). 목록이 없거나 비면 통과가 아니라 실패(종료 코드 2)
- 걸린 낱말 · 브랜치 이름 · 걸린 경로를 찍지 않는다(「파일:줄 · 종류」, 경로가 걸리면 경로를 가림)
- 확인 방법: 판정 표 G1-G14 — 로컬 시험 17건 · 시험 브랜치를 실제로 push한 CI 실행(가운데 커밋 위반 · 지우고 옮긴 위반 · 비밀 값 없음 · 브랜치 이름 · 커밋 메시지 모두 빨강, 로그에 걸린 낱말 0)

## D-003 CI 가드 작업은 actions/checkout을 쓰지 않는다 (2026-12-18)

- 결정: `guard` 작업은 `git fetch`를 커밋 해시로만 해서 받고, 브랜치 이름은 스크립트 안에서 `GITHUB_REF_NAME`으로 읽는다
- 근거: actions/checkout은 받는 브랜치 이름을 로그에 찍는다. 브랜치 이름에 금지어가 있으면 가드가 걸리기 전에 로그에 남는다. `gate` 작업은 `needs: guard`라 가드를 통과한 push에서만 checkout이 돈다
- 확인 방법: 금지어가 든 브랜치 이름으로 push한 실행의 로그 전체에서 그 낱말 0번

## D-004 e2e는 Puppeteer로 돌리고 `checkRender`에는 얇은 어댑터를 둔다 (2026-12-18)

- 결정: `test/e2e/render.mjs`의 `checkPage(page)`가 Puppeteer Page를 kriedombu-ui `checkRender`가 받는 꼴로 감싼다
- 근거: `checkRender`의 타입은 Playwright 쪽 페이지 꼴만 받는다. 어댑터 하나로 시험 코드가 타입 우회 없이 쓴다
- 확인 방법: 첫 화면 글자를 일부러 잘랐을 때 `pnpm gate`가 `test:e2e`에서 빨강(판정 표 Q6)
- 남은 일: 패키지 쪽에 Puppeteer Page를 받는 타입을 알린다
