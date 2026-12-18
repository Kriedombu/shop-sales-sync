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

## D-005 화면 정리 · 테마: 테마 ⑤ · 배치 L1-L4 모두 A (2026-12-18)

- 결정(사람이 고름 — 「권고대로」): 테마 ⑤ = 씨앗 색 `#f4a91e`로 `createTheme` + 밝게 모드 주된 버튼 `#2b1f04` · 모서리 `base`. 배치 L1 SC-5는 곳 × 사고 표 · L2 768에서 옆 메뉴 펼침이 기본 · L3 SC-3 거르기는 표 위 탭 · L4 SC-1 왼쪽 칸에 데모 설명
- 근거: 견본 5테마 × 6화면 × 3너비(+768 접힘)를 찍어 견줌(`docs/screens-layout.md`) — 다섯 테마 모두 페이지 가로 스크롤 0 · 렌더 검사 0. 씨앗 색만 쓰면(④) 밝게 모드 주된 버튼의 글 대비가 낮아 버튼 색만 짙게 덮었다(⑤). 어둡게 모드 버튼은 씨앗 색 그대로 — 같은 짙은 색을 쓰면 어두운 바탕에서 사라진다(`ink` 선택지를 쓰지 않은 까닭)
- 테마는 `scripts/theme.mjs` 하나가 만든다: `pnpm theme:build`가 `app/theme.css` · `app/theme.gen.ts`를 쓰고, `pnpm theme:check`(gate:fast)가 파일이 만든 결과와 다르거나 대비 문제가 있으면 실패. 견본 그림(`pnpm layout:shots`)도 같은 모듈을 부른다
- 확인 방법: `app/theme.css`의 색 하나를 손으로 바꾸면 `theme:check` 종료 1 · 되돌리면 0. 판정 표 D15(axe · 가로 스크롤 · 렌더 검사)
- 견본(`app/layout-preview/*`)은 실제 본문이 생기는 먼저 순서 7-9까지 둔다(`LAYOUT_PREVIEW=1`이 아니면 404 — e2e가 확인)

## D-006 kriedombu-ui 0.9.1 결함 셋은 앱에서 고치지 않고 패키지에 넘긴다 · e2e는 정확히 그 둘만 건너뛴다 (2026-12-18)

- 찾은 것(3-D e2e · 측정)
  1. axe `label-content-name-mismatch`(WCAG 2.5.3 — axe 4.14부터 기본으로 켜짐): `AdminFrame` 사용자 메뉴 버튼. 보이는 글이 이니셜(aria-hidden이지만 화면에 보이는 DOM 글)과 이름 · 보조 글을 공백 없이 이어 「고고객사 … 담당자고객사 …」가 된다. 낭독 경계(`SrGap`)는 CSS `::before`라 axe가 보지 못한다. 실험: 이니셜을 CSS 글로 · 이름 뒤에 공백 글 노드를 두면 위반 0(둘 중 하나만으로는 남음)
  2. axe `region`(best-practice): 옆 칸 브랜드 줄 `.kui-side-brand`가 랜드마크(`nav`) 밖. 실험: 옆 칸을 랜드마크로 두면 위반 0
  3. WCAG 1.4.11(axe가 보지 않음): 밝게 모드 꺼진 `Switch` — 트랙/바탕 1.14:1 · 손잡이/트랙 1.14:1(3:1 미만). 어둡게는 손잡이/트랙 14.34:1로 통과
- 결정: 앱은 `className` · 전역 CSS로 패키지 요소를 덮지 않는다(`kriedombu-ui check`가 막는 길). 패키지에서 고친다. 그 전까지 `test/e2e/screens.test.mjs`의 `KNOWN`이 1 · 2를 **규칙 + 요소**로 정확히 짚어 건너뛰고, 마지막 시험이 그 둘이 아직 나는지 본다 — 패키지가 고쳐지면 빨강이 되어 목록을 지우게 한다. 다른 규칙 · 다른 요소의 위반은 그대로 빨강
- 3은 사고 스위치 화면(먼저 순서 8) 전에 패키지 판을 올려 고친다. 그 화면의 e2e에 스위치 대비 측정을 넣는다
- 확인 방법(위반 주입 — 한 빌드에 넷): 로그인 화면에 600px 칸 → 가로 스크롤 91-269 빨강 · 수집 로그에 alt 없는 그림 → `image-alt` 빨강 · 로그아웃이 세션을 지우지 않음 → 옛 쿠키 통과로 빨강 · `KNOWN`에 나지 않는 항목 → 마지막 시험 빨강. 되돌려 초록

## D-007 Supabase 명령은 레포 밖 비밀 파일을 `node --env-file`로만 넘기고 판정만 남긴다 (2026-12-18)

- 결정: `pnpm supabase:env:init`이 빈 틀(`scripts/supabase.env.example`)을 `~/.config/shop-sales-sync/supabase.env`(권한 600 · 덮지 않음)로 복사하고, 사람이 값을 넣는다. `pnpm db:migrate:supabase` · `pnpm check:supabase`는 `scripts/supabase-run.sh`가 그 파일을 `node --env-file`로 넘긴다 — 셸 스크립트는 파일이 있는지만 본다
- 결과(`.test-tmp/supabase-<명령>.txt`)에는 고객사 · 판정 · 오류 코드(SQLSTATE · Node · Prisma)만. 연결 문자열 · 호스트 · 오류 문장은 찍지 않는다(문장에 호스트가 섞임)
- 판정 코드는 Supabase와 로컬이 같다: `test/db/supabase-check.test.mjs`가 로컬 고객사 DB 둘로 돌린다(풀러 꼴만 로컬에서 건너뜀)
- 확인 방법: 로컬 판정 실패 0 · A 실행 연결에 B 주소 → 고객사 표지 · 잠금 끊기 빨강 · `SET LOCAL lock_timeout`을 뺌 → 잠금 끊기 빨강(4.0초 잠금 얻음) · 실행기 결과 파일에서 연결 문자열 0건
- 남은 일: 사람이 Supabase에서 두 명령을 돌린 결과로 「연결 구성」 결정을 적는다(판정 표 D14)

## D-008 Supabase 비밀 파일은 묻고 답해 채우고, 채우기 · migrate · check를 한 명령으로 (2026-12-18)

- 까닭: 사람이 파일에 문자열 넷을 손으로 넣은 05:26 실행에서 check 「설정 꼴」이 고객사 a · b 모두 실패(`DATABASE_URL` 포트 6543 아님 · `pgbouncer=true` · `connection_limit=1` 없음 · `DIRECT_URL` 포트 5432 아님 — 나머지 판정은 통과). 사용자 「스크립트로 수행 안되나?」
- 결정: `pnpm supabase:setup`(`scripts/supabase-setup.sh`)이 `scripts/supabase-env-fill.mjs`(묻고 답함) → `supabase-run.sh migrate` → `check`를 차례로 돌고 앞이 실패하면 멈춘다. 채우기는 고객사마다 풀러 문자열 하나(트랜잭션 · 세션 어느 쪽이든)와 비밀번호만 받아, 같은 풀러 호스트 · `postgres.<ref>` 사용자로 트랜잭션 풀러(6543 · `?pgbouncer=true&connection_limit=1`)와 세션 풀러(5432)를 만든다. 비밀번호는 퍼센트 부호로 바꾸고 화면에 찍지 않는다. 파일은 임시 파일 → 이름 바꾸기 · 권한 600 · 값이 이미 있으면 물어보고 덮는다. 터미널이 아니면 종료 코드 2
- 결과: `.test-tmp/supabase-setup.txt`에 세 단계 판정을 합쳐 남기고(시작할 때 앞 결과를 지움) 알림은 끝에 한 번(`SSS_NO_NOTIFY`로 단계별 알림을 끔). 따로 쓰는 `supabase:env:init` · `db:migrate:supabase` · `check:supabase`는 그대로
- 가드: Supabase 화면의 자리 표시 `[YOUR-PASSWORD]` · 코드의 `${…}`가 든 주소를 비밀 값 꼴에서 허용(`test/unit/guard.test.mjs`에 허용 줄)
- 고침(같은 날 08:40 migrate 고객사 a · b `P1000` 뒤 · 사용자 「내가 비밀번호까지 바꿔서 넣도록 바꿔」): 비밀번호를 따로 묻지 않고 `[YOUR-PASSWORD]` 자리에 비밀번호를 넣은 문자열 하나를 받는다(입력은 화면에 안 찍힘). 비밀번호 칸은 URL 해석기(`new URL`)에 맡기지 않고 첫 `:` 뒤부터 마지막 `@` 앞까지 그대로 잘라 쓴다 — 해석기는 `% # / ?`가 든 비밀번호를 바꾸거나 자른다. 퍼센트 부호 꼴이면 푼 값으로도 로그인해 본다. 받은 즉시 세션 풀러로 로그인해 보고 되는 것만 파일에 쓴다(안 되면 `28P01` 비밀번호 · `XX000` 프로젝트를 못 찾음 · 네트워크로 알리고 다시 묻기 3번 · 한글이 섞이면 한/영 확인 안내). 비밀번호는 바꾸지 않는다(관리 API로 무작위 값으로 바꾸는 안은 사용자 「비밀번호 아는데 왜 바꿔」로 버림)
- 고침(check가 08:44 `P1000`에서 죽음): `sameBackend`가 클라이언트 셋을 `Promise.all`로 띄워 하나가 먼저 실패하면 아직 연결을 시작하는 중인 나머지를 `$disconnect()` — Prisma의 `$disconnect()`는 시작 중인 연결을 기다려 그 오류를 다시 던진다 → `Promise.allSettled`로 셋이 끝난 뒤 끊는다. `lockTimeout`은 잠금을 쥐는 트랜잭션이 잠그기 전에 실패하면 그 거절을 아무도 받지 않았다 → `Promise.race([isLocked, hold])`. 같은 꼴(동시에 띄운 클라이언트를 끊음 · 기다리지 않은 Promise)을 레포 전체에서 훑어 이 두 곳뿐
- 확인 방법: `test/unit/supabase-env-fill.test.mjs` 23건(기호 `@ : / ? # %` · 공백이 든 비밀번호를 그대로 잘라 냄 · 되읽으면 원래 값 · `[YOUR-PASSWORD]` 그대로 · Direct connection · 다른 프로토콜 · ref 없는 사용자 거절 · 오류 문장에 값 없음) · `test/db/supabase-check.test.mjs` 「A의 비밀번호가 틀려도 죽지 않음」 — 위반 주입: `allSettled` → `all`이면 빨강(예외) · `race` → `isLocked`만이면 빨강(시간 초과 · 거절 처리 안 됨), 되돌려 초록 · 가상 터미널: `[YOUR-PASSWORD]` 그대로 → 다시 묻기 · 없는 호스트 → `ENOTFOUND` 안내 · 3번 실패 → 파일 안 씀 · 입력 화면 출력 0
