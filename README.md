# shop-sales-sync

판매 채널 4곳의 매출과 광고 매체 2곳의 광고비를 하루 두 번 모아, 브랜드별 · 채널별 · 일별로 한 화면에서 보여 주는 데모입니다. 가상 고객사 2곳이 같은 요구를 냈다고 두고, 고객사마다 데이터베이스를 따로 씁니다. 수집이 끊겨도 멈춘 곳부터 다시 받고, 다시 받아도 같은 주문이 두 번 잡히지 않게 만드는 것이 이 데모의 중심입니다([요구 구체화](docs/spec/README.md)).

- 공개 주소: https://shop-sales-sync.vercel.app (2026-12-21 첫 배포 · 함수 지역 서울 `icn1` — 고객사 DB와 같은 곳)
- 체험 계정: 로그인 화면의 버튼 넷 — 고객사마다 관리자 · 조회자 하나씩입니다([화면 동작 「역할」](docs/spec/screens.md)). 조회자는 보기 · 거르기 · 내보내기만 할 수 있습니다

## 구조

채널과 매체는 실제 서비스가 아니라 이 데모가 만든 모의 서버입니다. 모의 서버는 같은 Next 앱의 `/mock/*` 경로에 있고, 수집기는 `MOCK_BASE_URL`을 거쳐 HTTP로만 부릅니다. 그래서 타임아웃 · 5xx · 호출 제한 같은 실패가 실제 연동과 같은 길로 납니다([D-012](docs/decisions.md) · [명세 N1](docs/spec/README.md)). 데이터베이스는 고객사마다 PostgreSQL 하나(Supabase 프로젝트 하나)이고, 가운데 DB는 없습니다. 작업 큐 · 원본 · 집계 · 수집 로그 · 세션 · 모의 서버 상태가 모두 그 고객사 DB 안에 있습니다([D-010](docs/decisions.md) · [데이터 모델](docs/spec/data-model.md)). 큐가 데이터와 같은 DB에 있으므로, 받은 페이지를 넣는 일과 큐의 진행(커서)을 적는 일이 한 트랜잭션입니다. 큐를 깨우는 것은 Vercel 예약 실행입니다. `vercel.json`에 하루 한 번짜리 예약 둘(UTC 21:00 · 09:00 = 한국 06시 · 18시)을 두어 하루 두 번 `/api/cron/collect`를 부릅니다([API 계약 「예약 실행 주소」](docs/spec/api.md#예약-실행-주소)). 화면의 「지금 수집」 · 「기간 다시 수집」 · 「다시 돌리기」도 같은 큐에 작업을 넣고 같은 규칙으로 처리합니다(`app/(app)/ops-result.ts:12` · [명세 N2](docs/spec/README.md)).

- 앱: Next.js 16 · React 19 · Prisma 6 · PostgreSQL 17(`package.json` · `compose.yaml`)
- 예약 주소는 `Authorization: Bearer <CRON_SECRET>`가 맞을 때만 일합니다. 없거나 틀리면 401이고 작업은 0건입니다(`app/api/cron/collect/route.ts:20-25` · 시험 `test/e2e/collect-routes.test.mjs` 「C12」 · T-12)
- 한 실행의 함수 한도는 300초이고, 240초가 지나면 새 페이지를 시작하지 않습니다(`app/api/cron/collect/route.ts:9` · `lib/collect/config.mjs:21-22`)

## 로컬에서 돌리기

필요한 것: Node 26.13.1(`.node-version`) · pnpm 11.24.0(`package.json` `packageManager`) · Docker(로컬 PostgreSQL 17.7 — `compose.yaml`).

1. `pnpm install`
2. `pnpm db:up` — 로컬 PostgreSQL을 띄웁니다(127.0.0.1:55432)
3. `pnpm dev:local` — 고객사 DB 둘(`sss_a` · `sss_b`)과 고객사마다 다른 로그인 역할을 만들고, 마이그레이션 · 시드를 넣은 뒤 `next dev`를 띄웁니다(http://localhost:3000). 역할 비밀번호는 실행할 때마다 무작위로 만듭니다(`scripts/db/local.mjs:4-5` · `:107-125`)
   - `dev:local`은 `TENANTS` · 고객사마다의 `DATABASE_URL_<X>` · `DIRECT_URL_<X>` · `APP_ORIGIN`과 함께, 같은 앱의 모의 서버 주소(`MOCK_BASE_URL`)와 실행마다 무작위로 만든 모의 관리 키(`MOCK_ADMIN_KEY`)를 넘깁니다. 셸에서 준 값은 덮지 않습니다(`scripts/db/local.mjs` `devEnv` · 시험 `test/unit/dev-env.test.mjs` · [R-070](docs/repro-log.md)). 예약 비밀(`CRON_SECRET`)은 넘기지 않으므로 로컬에서 예약 주소는 500(`CONFIG`)이고, 수집은 수집 로그의 「지금 수집」으로 돌립니다(`app/api/cron/collect/route.ts:20-21`)

게이트와 재현

| 명령                                                                                                | 하는 일                                                                                                                                        |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm verify`                                                                                       | 전체 게이트(검사 · 타입 · 린트 · 단위 · 빌드 · DB 시험 · 화면 시험). 요약은 `.test-tmp/verify-all.txt`([D-035](docs/decisions.md))             |
| `pnpm verify:fast` · `verify:db` · `verify:e2e`                                                     | 게이트의 한 부분만                                                                                                                             |
| `pnpm repro:all`                                                                                    | 네 사고(중복 · 누락 · 뒤늦게 바뀐 금액 · 인증 만료 뒤 멈춤)를 옛 꼴에서 일으키고 지금 코드에서 막히는지 봅니다([재현 기록](docs/repro-log.md)) |
| `pnpm repro:duplicate` · `repro:missing` · `repro:late-amount` · `repro:auth-stop`                  | 사고 하나만                                                                                                                                    |
| `pnpm demo:lock-race` · `demo:crash-after-commit` · `demo:shift` · `demo:recollect` · `demo:totals` | 잠금 경쟁 · commit 직후 죽음 · 경계 밀림 · 기간 다시 수집 · 집계 견줌을 사람이 결과 파일로 확인(`scripts/demo-run.sh`)                         |
| `pnpm sql:plans`                                                                                    | 아래 「지표 SQL과 실행 계획」 절을 다시 만듭니다([D-040](docs/decisions.md))                                                                   |
| `pnpm deploy:env` · `pnpm deploy:prod` · `pnpm check:deploy before` · `after` · `agent` · `cron`    | 운영 환경 변수 넣기 · 배포 앞뒤 확인(아래 「배포와 배포 뒤 확인」 · [D-041](docs/decisions.md))                                                |
| `pnpm agent:live`                                                                                   | 실제 모델로 에이전트 확인(키는 레포 밖 비밀 파일 · 아래 「AI 질문과 승인형 에이전트」 · [D-046](docs/decisions.md))                            |

## 배포와 배포 뒤 확인

공개 주소는 Vercel 프로젝트 하나이고, 고객사 DB는 Supabase 프로젝트 둘입니다. 배포는 게이트를 통과한 커밋을 사람이 승인한 때에만 `vercel deploy --prod`로 올립니다. push마다 운영이 바뀌는 자동 배포는 쓰지 않습니다(「배포 전후 데이터가 같은지」를 견주려고 — [D-041](docs/decisions.md)).

1. `pnpm deploy:env` — 레포 밖 비밀 파일의 연결 값과, 실행마다 무작위로 만든 예약 비밀 · 모의 관리 키를 Vercel 운영 환경 변수로 넣습니다. 값은 화면 · 결과 파일에 찍지 않습니다
2. `pnpm check:deploy before` — 배포 바로 앞에 고객사 DB마다 지문(표 열둘의 줄 수 · 줄 해시)을 남깁니다
3. `pnpm deploy:prod` — 함수 지역(`vercel.json` `regions`)이 고객사 DB 지역과 같은지 먼저 보고, 같을 때만 작업 트리를 `vercel deploy --prod`로 올립니다(`.vercelignore`가 비밀 파일 · 문서 · 시험을 뺌). 첫 배포에서 함수가 기본 지역(미국 동부)에 떠 DB 왕복으로 통합 매출이 연결 기다림 초과를 낸 뒤 더한 검사입니다([R-073](docs/repro-log.md))
4. `pnpm check:deploy after` — 공개 주소에서 확인합니다
   - D1 DB 연결과 조회: 고객사마다 로그인하고, DB에서 고른 최근 작업의 상세가 화면에 보이는지(「찾을 수 없음」 · 「불러오지 못했습니다」가 아닌지 — 작업 ID는 주소에서 그대로 페이지 데이터에 실리므로 ID 글자로는 가르지 않음)
   - D2 주요 시나리오: 통합 매출 · 거르기 · 수집 로그 · 작업 상세 · 사고 스위치 · 연결 · 알림 · 설정 셋을 실제 Chrome으로 열어 콘솔 오류 · 페이지 오류 · 5xx가 0인지 · 로그아웃한 세션이 거절되는지(같은 화면 목록을 로컬 빌드에서도 `test/e2e/console-clean.test.mjs`가 엶)
   - D3 정상과 예외 응답: 세션 없음 → 로그인으로 · 없는 주소 404 · 틀린 내보내기 400 · 디자인 견본 주소가 운영에서 404
   - D4 서버 로그와 브라우저 콘솔: 확인하는 동안 운영 런타임 로그의 오류 · 치명 줄이 0인지
   - D5 배포 전후 데이터: 지문이 같은지(예약 시각 06 · 18시 ± 59분은 피함)
   - D6 거절: 다른 고객사의 작업 · 쿠키의 고객사 표시만 바꾼 세션 · 비밀 없는 · 틀린 예약 호출 · 다른 출처의 로그인
   - A 에이전트(모의 모드 — `pnpm check:deploy agent`로 따로도): 서랍 모의 띠 → 사고 스위치 F13(광고비 급증) 켬 → 매체 G 연결 하나 「지금 수집」 → 급증을 묻고 → 제안 → 승인 → 실행 → 제안 executed · 매체 예산 = 제안 금액 · 이번 실행 모두 모의 · 토큰 0 · 응답 어디에도 키 꼴 없음 → 기록 한 건 서랍의 시간 순서. 운영에 급증 · 바뀐 모의 예산 · 실행 기록이 남습니다(데모 자료 · D5 뒤에 돎 — [D-046](docs/decisions.md)). 같은 확인을 로컬 빌드에도 돌립니다(`test/e2e/deploy-agent.test.mjs`)
5. `pnpm check:deploy cron` — 배포 뒤 첫 예약 다음에, 예약 기록이 생기고 작업이 끝났는지 봅니다. 이어서 예약이 받은 운영 데이터 전체에 사고 넷의 검사를 겁니다(`scripts/deploy/incidents.mjs` — 같은 원본 두 번 0 · 집계 = 지금 판 · 예약 작업이 모두 끝남 · 누락 의심 0 · 지금 판 = 판 규칙의 가장 큰 판 · 인증 끝내 실패마다 알림 · 인증 실패를 다시 해 보는 작업 0)

결과는 [재현 기록](docs/repro-log.md) 「배포 뒤 확인」(R-201 – R-203)에 남겼습니다 — 2026-12-21 첫 배포 확인 34개 중 5개 실패를 고쳐 다시 올린 뒤 35개 통과 · 06시 첫 예약 뒤 18개 통과 · 2026-12-22 뒤 순서 12(AI 질문 · 승인형 에이전트)를 올린 뒤 에이전트 줄 A1 – A5를 더한 44개 통과(R-204). 추적표의 증거 칸에도 운영에서 확인한 항목을 적습니다([요구 구체화](docs/spec/README.md) 「요구사항-검증 추적표」).

## AI 질문과 승인형 에이전트

통합 매출 화면 머리의 「질문하기」(넓은 폭에서는 「더보기」 안)로 서랍을 열어 말로 묻습니다. 모델은 도구만으로 숫자를 읽습니다 — 지표 읽기(통합 매출과 같은 SQL 조각) · 광고비 급증 찾기(어제 광고비 ≥ 앞 7일 평균 × 2.5 · 1만 원 이상). 도구는 세션 고객사 DB만 읽고 입력에 고객사가 없습니다. 답 글의 숫자가 도구 결과에 없으면 「근거에서 찾지 못한 숫자」로 표시합니다(`lib/agent/verify.ts`).

급증 캠페인에는 일 예산 조정을 **제안**만 합니다(지금 예산의 0.3 – 1배 · 1만 원 단위). 관리자가 확인 창에서 승인해야 매체 API로 실행하고, 결과와 함께 「에이전트 기록」(`/agent`)에 질문 → 모델 왕복 → 도구 → 답 · 제안 → 결정(누가 · 언제) → 실행(전후 · 매체 요청 ID)이 한 줄로 남습니다([명세 SC-2.1 · SC-10](docs/spec/screens.md) · [D-044](docs/decisions.md) · [D-045](docs/decisions.md)).

- 승인 없이는 매체 예산 변화 0 · 조회자는 승인 · 거절을 못 함 · 겹친 승인 둘도 실행은 한 번(T-81 · T-82 · T-84 — `test/db/agent-approve.test.mjs`)
- 예산 바꾸기는 다시 보내지 않습니다. 매체 답이 없으면 「결과 모름」으로 남기고, 관리자가 「결과 확인」으로 매체에서 다시 읽습니다(T-83 · 사고 F14)
- 다른 고객사의 실행 주소는 「기록을 찾을 수 없습니다」입니다(T-88)
- **공개 배포는 모의 응답만 씁니다**(`AI_MODE`가 `live`일 때만 실제 — `lib/agent/model.ts`). `pnpm deploy:env` · `pnpm deploy:prod`는 운영 환경 변수에 `AI_MODE` · `ANTHROPIC_API_KEY`가 있으면 거절합니다(`scripts/deploy/ai-mode.mjs`). 키는 서버 환경 변수에만 있고 응답 · 화면에 나가지 않습니다(T-86 · 배포 뒤 확인 A)
- 실제 모드는 키를 넣은 로컬에서만 확인합니다: 레포 밖 비밀 파일 `~/.config/shop-sales-sync/ai.env`(또는 `SSS_AI_ENV`)에 `ANTHROPIC_API_KEY`를 넣고 `pnpm agent:live` — 같은 질문 꼴의 근거 = 집계 SQL · 제안 범위 · 승인 뒤 매체 예산 = 제안 금액 · 틀린 키는 실패로(T-87 · `test/live/agent-live.test.mjs` · 결과 `.test-tmp/agent-live.txt`)
- 실제 호출이 실패하면 모의 응답으로 바꾸지 않고 「AI를 부르지 못했습니다」와 오류 유형을 보입니다(E41 · T-89)

## 운영에서 보장하는 것과 한계

이 절의 말은 모두 시험 · 재현 기록 · 코드 줄을 근거로 답니다. 시험한 범위를 넘는 것은 「보장하지 않음」에 적습니다.

### 큐가 보장하는 것 — 적어도 한 번 실행 · 결과는 한 번

- **작업은 적어도 한 번 실행됩니다.** 실행이 도중에 죽거나 멈춰도 작업은 큐에 남습니다. 임대(작업을 쥔 실행이 6분 동안만 그 작업을 쓸 수 있는 권리)가 끝나면 다음 실행이 가져가 이어 받습니다(`lib/collect/config.mjs:30` · `lib/collect/queue.mjs:152-181` · 시험 `test/e2e/collect-crash.test.mjs` 「C3」 · 「C6」 · T-03 · T-06)
- **같은 작업이 두 번 돌 수 있습니다.** 그래서 「한 번만 실행」이 아니라 「결과는 한 번」을 지킵니다(`lib/collect/queue.mjs:2`)
- **결과는 한 번만 남습니다.** 근거는 네 가지입니다
  - 같은 예약이 두 번 와도 작업은 한 벌입니다. 작업 키가 (한국 날짜, 06 · 18시 칸, 계정)이고 고유 제약이 걸려 있습니다(`lib/collect/queue.mjs:108-117` · 시험 `test/db/queue.test.mjs` 「C1」 · `test/e2e/collect-routes.test.mjs` 「C1」 · T-01)
  - 같은 원본은 한 번만 들어갑니다. 원본에 (계정, 외부 ID, 내용 해시) 고유 제약이 있습니다(`lib/collect/queue.mjs:435` · [데이터 모델 「고유 제약이 막는 중복」](docs/spec/data-model.md))
  - 페이지를 넣는 트랜잭션은 먼저 임대 번호와 만료를 확인합니다. 멈췄다 돌아온 옛 실행의 늦은 쓰기는 번호가 다르거나 임대가 끝나 거절되고, 그 트랜잭션은 통째로 되돌려집니다(`lib/collect/queue.mjs:240-269` · 시험 `test/db/queue.test.mjs` 「C8」 · 「C9」 · 「C14」 · T-08 · T-09 · T-14)
  - 데이터와 커서가 한 트랜잭션이라 commit 직후에 죽어도 둘이 함께 남고, commit 전에 죽으면 둘 다 없습니다(시험 `test/e2e/collect-crash.test.mjs` 「C3 · C7」 · T-07)
- 겹친 두 실행은 `FOR UPDATE SKIP LOCKED`로 서로 다른 작업을 가져갑니다(`lib/collect/queue.mjs:161` · 시험 `test/db/queue.test.mjs` 「C15」 · T-15)
- 이 보장은 **실행이 와야** 성립합니다. 큐는 스스로 돌지 않습니다. 다음 예약이나 사람이 누른 「지금 수집」이 와야 남은 작업이 돕니다([API 계약 「예약 실행 주소」](docs/spec/api.md#예약-실행-주소))
- 재현: 중복 집계 사고를 옛 꼴에서 일으키면 두 번 든 원본 522줄 · 집계 차이 51,694,900원이고, 지금 코드에서는 0줄 · 0원입니다(2026-12-20 `pnpm repro:all` · [R-101](docs/repro-log.md))

### 한 실행 안에서 다시 해 보는 범위와 다음 실행까지 기다리는 범위

한 실행 안에서 다시 해 보는 것(근거: `lib/collect/config.mjs` · `lib/collect/http.mjs` · [예외 처리 기준 「재시도 규칙」](docs/spec/exceptions.md#재시도-규칙))

| 경우                             | 한 실행 안에서 하는 일                                                                                          | 근거 · 시험                                                                |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 5xx · 타임아웃(10초) · 연결 오류 | 같은 요청을 1초 · 3초 뒤 두 번 더                                                                               | `lib/collect/config.mjs:9-10` · `lib/collect/http.mjs:30-63` · T-31 · T-33 |
| 호출 제한(429) — 짧음            | `Retry-After`가 10초 이하이고 남은 시간이 `Retry-After + 10초` 이상이면 기다렸다 같은 요청. 한 페이지에 3번까지 | `lib/collect/config.mjs:13-16` · `lib/collect/http.mjs:82-94` · T-30       |
| 인증 만료(401)                   | 토큰을 한 번 새로 받아 같은 요청. 시도 횟수는 올리지 않음                                                       | `lib/collect/http.mjs:96-103` · T-29                                       |
| 같은 페이지가 두 번 옴           | 넣지 않고 같은 요청을 한 번 더. 커서를 넘기지 않음                                                              | `lib/collect/config.mjs:47` · `lib/collect/run.mjs:248` · T-34             |
| 커서 만료(모의몰 C)              | 그 기간을 처음부터. 한 작업에 한 번까지                                                                         | `lib/collect/sources.mjs:442-454` · T-36                                   |
| 일부 구간만 응답                 | 받은 것은 넣고 남은 구간을 이어 받음. 실패로 치지 않음                                                          | `lib/collect/sources.mjs:396` · T-32                                       |

다음 실행(예약 또는 「지금 수집」)까지 기다리는 것

| 경우                                             | 작업 상태 · 다음 시도                                                                                          | 근거 · 시험                                                                |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 위 재시도로도 넘어가지 못한 실패                 | 재시도 대기. 시도 횟수 +1 · 1분 · 5분 · 30분 · 2시간 뒤로 다음 시각을 적음. 5번째 실패면 끝내 실패             | `lib/collect/config.mjs:5-6` · `lib/collect/queue.mjs:667-691` · T-11      |
| 호출 제한 — 긺                                   | 재시도 대기. `max(Retry-After, 60초)` 뒤. 시도 횟수는 올리지 않음                                              | `lib/collect/config.mjs:18` · `lib/collect/queue.mjs:649-665` · T-30       |
| 240초가 지남                                     | 쥔 작업을 내려놓음(시도 횟수 · 커서 그대로). 다음 실행이 그 페이지부터                                         | `lib/collect/run.mjs:94` · `:138-139` · `lib/collect/queue.mjs:755` · T-04 |
| 한 실행이 고객사마다 작업 21개(계정 수)를 가져감 | 남은 작업은 대기로 남음                                                                                        | `lib/collect/config.mjs:27` · `lib/collect/run.mjs:93-97`                  |
| 실행이 죽거나 DB 연결이 끊김                     | 그 페이지는 되돌려짐. 임대(6분)가 끝난 뒤 다음 실행이 같은 페이지부터. 임대가 끝나 가져간 것도 시도 1번으로 셈 | `lib/collect/queue.mjs:152-181` · T-05 · T-06                              |

- 한 실행은 고객사마다 작업을 21개(계정 수 — 뒤 순서 13에서 정산서 · 은행 계정 9개가 더해짐)까지, 240초가 될 때까지 가져갑니다. 작업 실패의 재시도 시각(1분 · 5분)이 그 사이에 지나고 자리가 남아 있으면 같은 실행이 그 작업을 다시 가져갈 수 있습니다. 코드가 그렇게 되어 있고(`lib/collect/run.mjs:93-97` · `lib/collect/queue.mjs:154`) 시험하지 않았습니다([판정 J-37](docs/협업-요청.md))
- 재시도 시각은 「그 시각이 지나면 가져가도 된다」는 뜻입니다. 시각이 지나도 실행이 오지 않으면 돌지 않습니다([예외 처리 기준 「재시도 규칙」](docs/spec/exceptions.md#재시도-규칙))
- 예약은 하루 두 번입니다. 예약만 기다리면 실패한 작업은 하루에 두 번까지만 다시 시도됩니다. 그 사이에 다시 받으려면 수집 로그의 「지금 수집」을 누릅니다
- 다시 해도 같은 결과인 실패는 기다리지 않고 바로 끝내 실패로 둡니다. 연결 정보가 틀린 경우(`auth_invalid`)입니다(`lib/collect/http.mjs:98` · `:123` · 시험 `test/e2e/collect.test.mjs` 「C24」 · T-38)

### 예약이 실패했을 때 복구가 시작되는 때와 수동 복구

예약은 빠지거나, 겹치거나, 도중에 실패할 수 있습니다. Vercel 예약은 실패해도 다시 부르지 않습니다([API 계약 「예약 실행 주소」](docs/spec/api.md#예약-실행-주소)). 예약이 불렸다는 기록(`trigger_log`)과 작업의 성공 · 실패(`collect_job`)는 다른 표에 남습니다([데이터 모델 「큐 · 실행 기록」](docs/spec/data-model.md)).

복구가 시작되는 때

- **다음 예약**(최대 약 12시간 뒤) 또는 **사람이 누른 「지금 수집」** 중 먼저 오는 것입니다. 그 실행이 못 끝낸 작업(임대가 끝난 것) · 재시도 시각이 지난 작업 · 넣기만 된 작업을 찾아 이어 갑니다(시험 `test/e2e/collect.test.mjs` 「C2」 · T-02 · `test/e2e/collect-crash.test.mjs` 「C3」 · T-03)
- 「지금 수집」은 그 고객사의 작업(계정마다 하나 — 21개)을 새로 넣고, 이미 돌고 있으면 새 작업 없이 큐만 깨웁니다(`app/(app)/collect/actions.ts:38-43` · 시험 `test/e2e/collect-routes.test.mjs` 「C25」 · T-39)
- 고객사 하나의 DB가 실패해도 다른 고객사는 끝까지 수집합니다. 응답에 그 고객사만 `db_unavailable`로 남습니다(시험 `test/e2e/collect-routes.test.mjs` 「C10」 · T-10)
- 예약이 빠진 것 자체는 알아챌 수 없습니다(불리지 않았으므로). 대신 마지막 성공이 24시간보다 오래되면 통합 매출 화면에 경고 띠가 뜹니다(`lib/sales/view.ts:189` · [예외 처리 기준 E02](docs/spec/exceptions.md))

수동 복구 방법(수집 로그 `/collect` · 관리자만 — [화면 동작 SC-3](docs/spec/screens.md))

| 상황                                | 누를 것                     | 하는 일                                                                                      | 근거                                                                    |
| ----------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 예약이 빠졌거나 재시도 대기가 쌓임  | 「지금 수집」               | 오늘 포함 지난 7일을 다시 받는 작업을 넣고 바로 처리                                         | `lib/collect/queue.mjs:56` · `lib/collect/config.mjs:39` · T-39         |
| 끝내 실패한 작업                    | 작업 상세의 「다시 돌리기」 | 시도 횟수 0 · 커서는 멈춘 곳 그대로 대기로 → 바로 처리                                       | `lib/ops/runs.ts:210-238` · `app/(app)/collect/actions.ts:89-93` · T-42 |
| 연결 정보가 거절됨(`auth_invalid`)  | 연결 관리의 「다시 연결」   | 시험 연결이 맞을 때만 저장 · 끝내 실패한 작업을 멈춘 커서에서 다시 대기로 · 저절로 멈춤도 풂 | [D-038](docs/decisions.md) · T-69 · [R-104](docs/repro-log.md)          |
| 7일보다 앞의 기간이 비었거나 의심됨 | 「기간 다시 수집」          | 고른 기간(31일까지 · 오늘까지)을 처음부터 받음                                               | `lib/ops/runs.ts:20` · `:90-129` · T-22 · T-40                          |
| 한 곳의 데이터 전체가 의심됨        | 「처음부터 다시 받기」      | 고른 곳의 60일 전체를 다시 받음. 겹쳐 누르면 거절                                            | `lib/collect/queue.mjs:44` · `lib/ops/runs.ts:132-152` · T-74           |

- 다시 받아도 중복 · 되돌림이 없습니다. 열두 계정을 같은 기간으로 두 번 받은 시험에서 두 번째는 새로 들어간 건 0 · 바뀐 판 0 · 집계 그대로였습니다(시험 `test/e2e/versions.test.mjs` 「V13」 · T-22)
- 다시 받기는 연결이 멈춘 곳(`paused_at`)을 건너뜁니다. 연결 관리에서 다시 켜면 멈춘 곳부터 이어 받습니다(T-66)

### 판을 가르지 못하는 한계

같은 주문 · 정산이 여러 번 오면 「지금 유효한 판」을 고릅니다. 순서는 수정 버전 → 수정 시각 → 받은 시각입니다([데이터 모델 「판 규칙」](docs/spec/data-model.md#판-규칙) · `lib/collect/versions.mjs:51` · [D-019](docs/decisions.md)). 아래는 이 규칙으로 가르지 못하는 경우입니다.

1. **수정 정보가 없는 곳(모의몰 O · 매체 G)** 은 받은 시각으로만 가립니다. 처음 보는 옛 내용이 늦게 오면 새 판으로 잘못 반영합니다. 예전에 받은 적 있는 옛 내용은 내용 해시가 같아 넣지 않으므로 되돌리지 않습니다([예외 처리 기준 「보장하지 않는 범위」 1](docs/spec/exceptions.md) · 판 규칙 3 · 4)
2. **수정 버전이나 수정 시각이 같은데 내용이 다르면** 어느 쪽도 고르지 않습니다. 앞서 유효하던 판으로 집계를 두고, 수집 로그 「확인 필요」에 올립니다. 사람이 보고 판단해야 합니다(판 규칙 5 · 시험 `test/e2e/versions.test.mjs` 「V5 · V6」 · T-20 · T-35)
3. **목록에서 조용히 사라진 건**(모의몰 O처럼 취소된 정산을 목록에서 빼기만 하는 곳)은 사라졌다는 신호가 없습니다. 앞서 받은 판이 지금 판 · 집계에 남습니다([예외 처리 기준 「보장하지 않는 범위」 4](docs/spec/exceptions.md) · [D-019](docs/decisions.md))
4. **다시 받는 범위(지난 7일)보다 늦게 바뀐 금액**은 예약으로는 받지 못합니다(`lib/collect/config.mjs:39` · [R-103](docs/repro-log.md)). 「기간 다시 수집」으로 그 기간을 받아야 합니다

시험한 것: 늦게 온 옛 판은 원본에만 남고 집계를 바꾸지 않음(T-16) · 며칠 뒤 바뀐 정산은 여섯 곳 모두 새 판이 이김(T-17) · 같은 원본을 다시 받아도 그대로(T-18) · 판이 거꾸로 와도 큰 판이 남음(T-19)(`test/e2e/versions.test.mjs` 「V1」 · 「V2」 · `test/db/versions.test.mjs`).

### 겹쳐 받는 범위 밖의 누락 가능성과 복구

페이지를 넘기는 도중 목록이 바뀌면 경계에서 건이 빠지거나 두 번 나올 수 있습니다. 이 데모는 일부를 겹쳐 받아 막습니다([D-019](docs/decisions.md) · [API 계약 「곳마다 재개 · 반영 기준」](docs/spec/api.md)).

- 모의몰 O(오프셋 페이지): 한 장 100건 가운데 20건을 겹쳐 받습니다. 다음 오프셋은 `offset + 100 − 20`입니다(`lib/collect/config.mjs:42` · `lib/collect/sources.mjs:574`)
- 모의몰 O: 첫 응답과 끝 응답의 `total`이 20보다 많이 줄면 「빠졌을 수 있음」(`possible_gap`)을 남기고 수집 로그 「확인 필요」에 올립니다(`lib/collect/sources.mjs:581`)
- 모의몰 P(쪽 번호): 끊겼다가 다시 가져가면 앞 쪽 하나(k−1쪽)부터 받습니다([API 계약](docs/spec/api.md))
- 모의몰 L(수정 시각 증분): 마지막 반영 시각보다 5분 앞부터 받습니다(`lib/collect/config.mjs:40`)
- 예약 · 「지금 수집」은 오늘 포함 지난 7일을 매번 다시 받습니다(`lib/collect/config.mjs:39`)

**시험에서 통과한 범위**

| 경우                                                   | 결과                                                                               | 시험                                                        |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 모의몰 O에서 받는 동안 첫 페이지의 5건이 목록에서 빠짐 | 빠짐 0 · 같은 기간을 다시 받아도 새로 들어간 건 0                                  | `test/e2e/versions.test.mjs` 「V9 · V10」 5건 · T-21        |
| 모의몰 O에서 20건이 빠짐(겹침과 같은 수)               | 빠짐 0 · 「빠졌을 수 있음」 없음 · 같은 기간을 다시 받아도 새로 들어간 건 0        | `test/e2e/versions.test.mjs` 「V9 · V10」 20건(edge) · T-21 |
| 모의몰 O에서 21건이 빠짐(겹침보다 1건 많음)            | 1건이 빠짐 · 「빠졌을 수 있음」(첫/끝 `total` 차이 21) · 다시 받기가 그 1건을 받음 | `test/e2e/versions.test.mjs` 「V9 · V10」 21건(over) · T-21 |
| 모의몰 O에서 30건이 빠짐(겹침 20건보다 많음)           | 「빠졌을 수 있음」 사건 한 줄(기간 · 첫/끝 `total` 차이 30)                        | `test/e2e/versions.test.mjs` 「V9 · V10」 30건 · T-21       |
| 모의몰 P에 받는 도중 새 주문 5건이 앞에 끼어듦         | 밀려 다시 온 5건은 넣지 않음 · 끼어든 5건은 다시 받기가 받음                       | `test/e2e/versions.test.mjs` 「V11」                        |
| 모의몰 P를 k쪽에서 끊고 그 사이 새 주문이 끼어듦       | 다시 가져간 첫 요청이 k−1쪽 · 옛 건 빠짐 0 · 중복 반영 0                           | `test/e2e/versions.test.mjs` 「V12」 · T-48                 |
| 응답이 요청한 기간 일부만 덮음                         | 받은 것은 넣고 남은 구간을 이어 받음                                               | `test/e2e/collect.test.mjs` 「C19」 · T-32                  |
| 같은 기간을 처음부터 다시 받음                         | 원본 · 지금 판 · 집계 차이 0                                                       | `test/e2e/versions.test.mjs` 「V13」 · T-22                 |

재현: 겹쳐 받기를 걷어낸 옛 꼴에서는 5건 사고에 5건이 빠지고, 30건 사고에 알리지 않은 채 30건이 빠졌습니다. 지금 코드에서는 빠짐 0 · 알리지 않은 빠짐 0이었습니다(2026-12-20 `pnpm repro:missing` · [R-102](docs/repro-log.md)).

**보장하지 않는 범위**

아래 경우에는 빠진 건이 남을 수 있습니다. 「누락이 없다」는 위 표의 경우에만 말할 수 있습니다([예외 처리 기준 「보장하지 않는 범위」](docs/spec/exceptions.md)).

1. **겹침 범위보다 많은 건이 앞에서 빠지거나 끼어듦**: 모의몰 O는 `total`이 20보다 많이 줄면 알리지만, 빠진 건을 되찾지는 못합니다. 빠진 수와 끼어든 수가 같으면 `total`이 그대로라 알아채지 못합니다
2. **겹침 범위 밖의 건이 고쳐지거나 빠짐**: 이미 지나간 페이지의 건이 바뀌면 그 실행은 알아채지 못합니다. 다음 7일 다시 받기에서 잡히는지는 그 건이 7일 안에 있는지에 달려 있습니다
3. **정렬 기준이 바뀜**: 곳이 정렬 순서를 바꾸면 겹침이 가정한 자리가 맞지 않습니다. 이 경우는 시험하지 않았습니다
4. **모의몰 P의 「끊긴 사이 앞 쪽 건이 빠짐」**: P의 약속(취소는 0원 줄로 남고 목록에서 빠지지 않음)에 그런 사고가 없어, 누락을 일으켜 보일 수 없었습니다. P의 겹침은 「겹친 건이 한 번만 남음」과 「다시 가져간 첫 요청이 k−1쪽」으로만 확인했습니다(결정 6-1 ① · [D-019](docs/decisions.md))
5. **시험하지 않은 건수**: 시험한 건수는 5 · 20 · 21 · 30건입니다(경계 20 · 21 — [R-071](docs/repro-log.md)). 6–19건 · 22–29건은 시험하지 않았습니다
6. **신호 없이 조용히 덜 준 응답**: 응답이 덮은 끝을 거짓으로 주면 알아채지 못합니다
7. **다시 받는 범위(지난 7일)보다 늦게 바뀐 금액**: 위 「판을 가르지 못하는 한계」 4와 같습니다

**복구**: 수집 로그(`/collect`)의 「기간 다시 수집」으로 의심되는 기간(31일까지)을 정해 처음부터 다시 받습니다. 다시 받아도 원본 고유 제약과 판 규칙 덕분에 중복 · 되돌림이 없습니다(T-22). 「빠졌을 수 있음」 줄은 기간 · 첫/끝 `total`을 함께 보여 주므로 그 기간을 그대로 넣으면 됩니다([예외 처리 기준 F10](docs/spec/exceptions.md)). 곳 하나 전체가 의심되면 「처음부터 다시 받기」(60일)를 씁니다.

### 간이 손익은 손익계산서가 아닙니다

통합 매출 화면의 「간이 손익」은 **매출 − 광고비**입니다(`lib/sales/read.ts:229`). 원가 · 채널 수수료 · 배송비 · 인건비를 넣지 않았습니다. 화면의 간이 손익 칸 아래에 「원가 · 채널 수수료 · 배송비 · 인건비는 넣지 않았습니다. 손익계산서가 아닙니다.」를 늘 보입니다(`app/copy.ts:316-317` · `app/(app)/sales-view.tsx:307`).

- 「광고 대비 매출」(매출 ÷ 광고비)은 간이 손익과 다른 칸입니다(`lib/sales/read.ts:228`)
- 관리자가 비용 · 목표 화면(`/settings/costs`)에 원가율 · 판매 수수료율 · 주문당 배송비를 넣으면, 따로 「공헌이익」(매출 − 원가 − 수수료 − 배송비)과 「순이익」(공헌이익 − 광고비) 칸이 보입니다(`lib/sales/read.ts:224` · `:230-231` · 시험 T-50)
- 공헌이익 · 순이익에도 인건비 · 고정비는 넣지 않았습니다. 화면의 지표 정의에 그대로 적었습니다(`app/copy.ts:480`). 넣지 않은 비용 항목이 있으면 칸 아래에 「넣지 않은 비용: …」을 보입니다(`app/(app)/sales-view.tsx:308-312`)
- 비용을 하나도 넣지 않았으면 공헌이익 · 순이익 칸 대신 비용 화면으로 가는 안내를 보입니다(`lib/sales/read.ts:230-231` · [데이터 모델 「통합 매출의 숫자」](docs/spec/data-model.md))
- 금액은 부가세 포함이 기본입니다. 「부가세 제외」를 고르면 금액 칸마다 따로 ÷ 1.1을 원 단위로 반올림하므로, 간이 손익(제외)이 매출(제외) − 광고비(제외)와 1원 다를 수 있습니다([데이터 모델 「통합 매출의 숫자」](docs/spec/data-model.md))
- 취소 주문은 0원으로 반영하고, 취소 건수와 취소 전 금액을 따로 보입니다(T-58)

## Supabase가 멈췄을 때 되살리는 절차

운영 DB는 고객사마다 Supabase 프로젝트 하나입니다([D-010](docs/decisions.md)). Supabase 무료 프로젝트는 일주일 동안 DB 활동이 적으면 일시 정지됩니다. 멈춘 프로젝트는 대시보드에서 되살립니다. 되살릴 수 있는 기한은 공식 문서마다 90일 · 1년으로 달라, 그때 대시보드에서 확인합니다([Project Pausing](https://supabase.com/docs/guides/platform/free-project-pausing) · [90일 공지](https://supabase.com/changelog/27497-paused-free-plan-projects-are-restorable-for-90-days)). 배포한 앱은 예약이 하루 두 번 DB를 쓰므로, 예약이 도는 동안에는 멈추지 않을 것으로 봅니다(추정).

알아채는 법

- 예약 응답의 그 고객사 줄이 `ok: false · error: "db_unavailable"`이 됩니다. 다른 고객사는 그대로 수집합니다([API 계약 「예약 실행 주소」](docs/spec/api.md#예약-실행-주소) · [예외 처리 기준 E05 · E10](docs/spec/exceptions.md) · T-10)
- 그 고객사로 로그인한 화면은 읽지 못하고 오류 상태를 보입니다(E10)

되살리기(사람 · 레포 루트에서)

연결 정보는 레포 밖 비밀 파일에 있고, 아래 명령은 그 파일을 `node --env-file`로만 넘깁니다. 결과 파일에는 고객사 · 판정 · 오류 코드만 남습니다([D-007](docs/decisions.md) · `scripts/supabase-run.sh`).

1. Supabase 대시보드의 그 프로젝트에서 되살리기(restore)를 누릅니다 — 걸리는 시간은 확인 필요
2. `pnpm check:supabase` — 연결 구성(트랜잭션 풀러 6543 · 세션 풀러 5432) · 마이그레이션 · 고객사 표지 · 격리 · 잠금 끊기 · DB 쪽 트랜잭션 한도를 판정합니다. 결과는 `.test-tmp/supabase-check.txt`입니다([D-009](docs/decisions.md) · `scripts/db/supabase.mjs:6-19`)
3. 마이그레이션 판정이 빠졌으면 `pnpm db:migrate:supabase` — 고객사 DB마다 따로 마이그레이션하고 시드를 넣습니다. 시드는 몇 번 돌려도 같은 결과입니다(`scripts/db/supabase.mjs:554-578` · `lib/db/seed.mjs:3`)
4. 멈춘 동안의 수집을 메웁니다
   - 멈춘 기간이 7일 안이면 다음 예약이나 「지금 수집」이 지난 7일을 다시 받습니다(`lib/collect/config.mjs:39`)
   - 7일보다 길면 수집 로그의 「기간 다시 수집」으로 빈 기간을 받습니다(31일까지 — `lib/ops/runs.ts:20`)
5. 수집 데이터가 사라졌거나 판 · 집계가 의심되면 `pnpm supabase:recollect-all` — 두 프로젝트의 수집 데이터만 비우고(연결 정보 · 계정 · 설정은 남김) 모의 데이터 60일을 처음부터 다시 받습니다. 판정은 남은 작업 0 · 끝내 실패 0 · 충돌 0 · 집계 견줌 차이 0줄입니다. 모의 서버는 이 기계에서 빌드한 앱을 띄워 씁니다(`scripts/db/supabase.mjs:14-17` · `:486-551` · `lib/db/tables.mjs:27-29`)
   - 2026-12-20에 이 명령을 실제로 돌려 두 프로젝트 모두 통과했습니다(고객사 a 원본 47,205줄 · b 47,060줄 · 견줌 차이 0줄 — [협업 요청 H-2](docs/협업-요청.md))

프로젝트를 되살리지 못하면

- 새 프로젝트를 만든 뒤 `pnpm supabase:setup`으로 비밀 파일 채우기 → 마이그레이션 → 확인을 한 번에 돌리고([D-008](docs/decisions.md)), 5의 `pnpm supabase:recollect-all`로 데이터를 다시 받습니다
- 배포된 앱의 연결 값은 `pnpm deploy:env`로 새 값을 넣고 다시 배포하면 바뀝니다. 새 값은 다음 배포부터 걸립니다([D-041](docs/decisions.md) · `scripts/deploy/env.mjs`)
- 체험 계정 · 연결 정보는 시드가 다시 만들지만, 사람이 넣은 비용 · 목표 · 멤버 · 알림 설정은 되살아나지 않습니다. 이 데모에는 백업 절차가 없습니다

## 지원 공고 항목 대조표

① 담당업무 · 자격요건 · 우대에 직접 대응 · ② 회사 제품을 이해하려고 더한 확장(공개된 제품 소개 근거) · ③ 지원자가 스스로 더한 실험. 공고에 없는 기능을 업무 대응이라고 쓰지 않습니다. 회사의 실제 구조는 공개된 정보만 알고, 그 밖은 이 데모의 설계 선택입니다.

### ① 공고 항목에 직접 대응

| 공고 항목                                                                                              | 이 레포에서                                                                                                                                   | 근거                                                                   |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 요구사항을 화면 동작 · API 계약 · 데이터 모델 · 예외 처리 기준으로 구체화하고 프런트엔드와 서버를 구현 | 요구 ID · 시험 목록 · 추적표와 네 문서, 그 기준대로 만든 화면 · Server Actions · 수집기                                                       | [요구 구체화](docs/spec/README.md) · [결정 기록](docs/decisions.md)    |
| 판매 채널 · 광고 매체 API 연동 — 인증 만료 · 호출 제한 · 페이지 단위 수집 · 일부 구간 실패             | 모의 채널 4 · 매체 2를 HTTP로 부르는 수집 큐(토큰 갱신 · 429 기다림 · 커서 · 페이지 중간 실패 재시도)                                         | 「운영에서 보장하는 것과 한계」 · [재현 기록](docs/repro-log.md) R-104 |
| 끊긴 뒤 어디부터 다시 받을지 · 다시 받아도 누락 · 중복 반영이 없는지 검증                              | 재개 지점 · 겹쳐 받기 · 판 규칙 · 기간 다시 수집                                                                                              | 「겹쳐 받는 범위 밖의 누락 가능성과 복구」 · R-101 – R-103             |
| 운영 문의를 로그 · 데이터 · 화면 동작으로 재현 · 정상 · 예외를 시험 · 배포 결과 확인                   | 사고 넷의 옛 꼴 재현(`pnpm repro:all`) · 게이트 · 배포 뒤 공개 주소 확인                                                                      | [재현 기록](docs/repro-log.md) · 「배포와 배포 뒤 확인」               |
| 자격: TypeScript 웹 서비스 · SQL 설계와 쿼리 확인 · 오류 재현과 시험 검증                              | 위 전부 · 지표 SQL과 실행 계획                                                                                                                | 「지표 SQL과 실행 계획」                                               |
| 우대: 외부 API · 배치 연동의 재시도 · 중복 방지 · 누락 복구                                            | 큐의 재시도 · 멱등 반영 · 기간 다시 수집 · 예산 바꾸기의 같은 요청 키                                                                         | 「큐가 보장하는 것」 · T-83                                            |
| 우대: 주문 · 정산 · 고객 데이터가 연결되는 서비스                                                      | 주문 · 광고비 · 비용 · 목표를 엮은 통합 매출 · 간이 손익                                                                                      | 「간이 손익은 손익계산서가 아닙니다」                                  |
| 우대: 운영 로그 · 지표로 장애 원인 · 성능 저하 분석                                                    | 수집 로그 화면(실행 · 작업 · 사건 줄) · 지표 SQL 실행 계획. 수집 실패율 · 소요 시간 지표 화면과 30만 건 p50 · p95 전후 수치는 원문 뒤 순서 14 | [명세 SC-3 · SC-4](docs/spec/screens.md)                               |
| 상담 인박스 · 채팅 위젯                                                                                | 이 레포가 아니라 다른 데모(상담 쪽)의 몫                                                                                                      | —                                                                      |

### ② 회사 제품을 이해하려고 더한 확장

| 확장                                                                                                          | 이 레포에서                                                                                                  | 근거                                                                                    |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| 도구를 호출하는 AI 에이전트(공개된 제품 소개의 AI 줄 — 「Claude · Anthropic SDK — 도구를 호출하는 에이전트」) | 승인형 에이전트 — 광고비 급증 → 예산 조정 제안 → 권한 확인 → 사람 승인 → 실행 → 기록 · 공개 배포는 모의 응답 | 「AI 질문과 승인형 에이전트」 · [D-044](docs/decisions.md) · [D-046](docs/decisions.md) |
| 통장 거래와 정산서 대조(공개된 제품 소개)                                                                     | 원문 뒤 순서 13 — 모의 통장 거래 내역과 채널 정산서를 맞춰 안 맞는 건 표시                                   | —                                                                                       |

### ③ 지원자가 스스로 더한 실험

지금까지 없습니다. 이 레포의 기능은 모두 ① · ②에서 나왔습니다.

## 기록과 명세

- [요구 구체화](docs/spec/README.md) — 요구 ID · 시험 목록(T-01–T-89) · 요구사항-검증 추적표 · 정한 값
  - [화면 동작](docs/spec/screens.md) · [API 계약](docs/spec/api.md) · [데이터 모델](docs/spec/data-model.md) · [예외 처리 기준](docs/spec/exceptions.md)
- [결정 기록](docs/decisions.md) — D-001–D-046. 고른 것 · 견준 안 · 대가 · 확인 방법
- [재현 기록](docs/repro-log.md) — 원문이 정한 네 사고 R-101–R-104(옛 꼴에서 사고가 나고 지금 코드에서 막히는 것 · 화면 캡처 `docs/repro/`) · 만들며 난 결함 R-001–R-089 · 배포 뒤 확인 R-201–R-204
- [협업 요청](docs/협업-요청.md) — 사람 단계 · 판정 · 다른 레포 요청

<!-- sql:start — pnpm sql:plans가 다시 씀 · 손으로 고치지 않음 -->

## 지표 SQL과 실행 계획

화면의 숫자는 ORM 집계가 아니라 직접 쓴 SQL로 읽습니다. 아래 SQL은 손으로 옮겨 적은 것이 아니라, 앱의 읽기 함수를 그대로 불러 **DB로 실제로 보낸 글**을 붙잡아 실은 것입니다(`test/sql-catalog.mjs`). 코드의 SQL이 바뀌었는데 이 절을 다시 만들지 않으면 게이트가 빨강입니다(`test/db/sql-doc.test.mjs`).

실행 계획은 모의 채널 · 매체에서 실제로 받은 데이터에 `EXPLAIN (ANALYZE, BUFFERS)`로 떴습니다. 같은 쿼리를 한 번 돌려 예열한 뒤 뜬 값입니다. 어느 표를 어떤 길로 읽었는지는 아래 「표 읽기」에 계획에서 센 그대로 적었습니다(표 크기는 「표마다 줄 수」). 주문 30만 건에서 p50 · p95를 재고 인덱스 · 집계 방식을 견주는 일은 뒤 순서(운영 지표와 성능 기록)에서 합니다.

다시 만들기: 레포 루트에서 `pnpm sql:plans`(로컬 Docker DB · 몇 분 — 데이터를 새로 받아 뜨고 이 절을 다시 씀).

### 잰 환경

- 잰 때: 2026-12-20 21:43 (한국 시각)
- DB: PostgreSQL 17.7 (Debian 17.7-3.pgdg13+1) · 로컬 Docker 컨테이너
- 기계: x64 · 논리 코어 8 · 메모리 8GiB · Linux(WSL2)
- 데이터: 모의 채널 · 매체 열두 계정을 5주 받음(원본 28,472줄) · 관리자 액션으로 비용 7줄 · 목표 2줄 · 파일 곳 손 입력 2줄(pnpm demo:sales와 같은 준비) · 기간 2026-12-13 – 2026-12-19
- 표마다 줄 수: `source_account` 13 · `collect_job` 13 · `job_event` 481 · `trigger_log` 2 · `raw_record` 28,474 · `current_version` 28,474 · `daily_total` 434 · `daily_group_total` 2,964 · `cost_rate` 7 · `sales_target` 2
- 표 읽기(계획의 노드 수): 순차 읽기(Seq Scan) 38 · 인덱스로 찾기(Index · Index Only · Bitmap) 93
  - 순차 읽기: `daily_total` 12 · `source_account` 9 · `collect_job` 8 · `daily_group_total` 4 · `source` 2 · `trigger_log` 2 · `cost_rate` 1
  - 인덱스로 찾기: `cost_rate` 36 · `source` 16 · `source_account` 16 · `daily_group_total` 10 · `brand` 4 · `daily_total` 4 · `operator` 4 · `operator_action` 2 · `sales_target` 1

### 목록

| 화면 | 무엇                                                                                           | 경우              | 쿼리 | 실행 시간 합(ms) |
| ---- | ---------------------------------------------------------------------------------------------- | ----------------- | ---- | ---------------- |
| SC-2 | 데이터 유무(빈 화면 판정)                                                                      | `has-data`        | 1    | 0.05             |
| SC-2 | 거르기 목록(브랜드 · 기간 안 상품 · 캠페인)                                                    | `filters`         | 2    | 1.58             |
| SC-2 | 지표 칸 · 비교 기간(바로 앞 같은 길이) · 비용 · 손익                                           | `summary`         | 2    | 1.21             |
| SC-2 | 목표 진도(달 1일 – 기간 끝)                                                                    | `targets`         | 3    | 5.06             |
| SC-2 | 추이 그래프(일별 · 비교 기간 겹쳐 그리기)                                                      | `trend`           | 1    | 1.39             |
| SC-2 | 채널별 표(곳마다 매출 · 주문 · 반영 기준 날짜)                                                 | `channels`        | 2    | 0.46             |
| SC-2 | 매체별 표(광고비 · 노출 · 클릭 · 매체 보고 전환 매출)                                          | `ads`             | 2    | 0.49             |
| SC-2 | 상품별 표                                                                                      | `products`        | 1    | 1.38             |
| SC-2 | 수집 상태 칸(마지막 성공 · 도는 중 · 재시도 · 끝내 실패)                                       | `collect-state`   | 1    | 0.26             |
| SC-2 | 기간 합 — 브랜드 하나                                                                          | `totals-brand`    | 1    | 0.90             |
| SC-2 | 기간 합 — 상품 거르기(묶음 집계 표)                                                            | `totals-product`  | 1    | 2.01             |
| SC-2 | 기간 합 — 캠페인 거르기(묶음 집계 표)                                                          | `totals-campaign` | 1    | 1.50             |
| SC-2 | 기간 합 — 주문 상태 「정상」                                                                   | `totals-status`   | 1    | 0.86             |
| SC-3 | 실행 목록(실행마다 가져온 건수 · 새로 들어감 · 중복 · 옛 판 · 재시도 · 상태) — 전체 수 + 한 쪽 | `runs`            | 2    | 1.69             |
| SC-3 | 오늘 실행 막대(두 시간 칸마다 작업 수 · 가장 나쁜 결과)                                        | `today-hours`     | 1    | 0.14             |

### SC-2 · 데이터 유무(빈 화면 판정) (`has-data`)

쿼리 1/1 · 실행 0.05ms

```sql
SELECT EXISTS (SELECT 1 FROM daily_total) AS any
```

<details><summary>실행 계획</summary>

```text
Result  (cost=0.03..0.04 rows=1 width=1) (actual time=0.016..0.016 rows=1 loops=1)
  Buffers: shared hit=2
  InitPlan 1
    ->  Seq Scan on daily_total  (cost=0.00..9.06 rows=306 width=0) (actual time=0.013..0.013 rows=1 loops=1)
          Buffers: shared hit=2
Planning Time: 0.070 ms
Execution Time: 0.051 ms
```

</details>

### SC-2 · 거르기 목록(브랜드 · 기간 안 상품 · 캠페인) (`filters`)

쿼리 1/2 · 실행 0.03ms

```sql
SELECT id, name FROM brand ORDER BY id
```

<details><summary>실행 계획</summary>

```text
Index Scan using brand_pkey on brand  (cost=0.15..61.35 rows=880 width=64) (actual time=0.015..0.017 rows=2 loops=1)
  Buffers: shared hit=2
Planning Time: 0.067 ms
Execution Time: 0.029 ms
```

</details>

쿼리 2/2 · 실행 1.55ms

```sql
SELECT g.group_kind::text AS kind, g.group_key AS key, max(g.group_name) AS name
FROM daily_group_total g JOIN source_account a ON a.id = g.account_id
WHERE g.group_kind IN ('product', 'campaign')
  AND g.business_day BETWEEN $1::date AND $2::date AND TRUE
GROUP BY 1, 2 ORDER BY 1, 2
```

값: `$1` = `'2026-12-19'` · `$2` = `'2026-12-19'`

<details><summary>실행 계획</summary>

```text
Sort  (cost=166.34..166.40 rows=24 width=69) (actual time=1.460..1.464 rows=44 loops=1)
  Sort Key: ((g.group_kind)::text), g.group_key
  Sort Method: quicksort  Memory: 27kB
  Buffers: shared hit=101
  ->  HashAggregate  (cost=165.43..165.79 rows=24 width=69) (actual time=1.403..1.410 rows=44 loops=1)
        Group Key: (g.group_kind)::text, g.group_key
        Batches: 1  Memory Usage: 24kB
        Buffers: shared hit=101
        ->  Nested Loop  (cost=0.16..164.96 rows=62 width=56) (actual time=0.248..1.359 rows=83 loops=1)
              Buffers: shared hit=101
              ->  Seq Scan on daily_group_total g  (cost=0.00..159.40 rows=62 width=44) (actual time=0.209..1.246 rows=83 loops=1)
                    Filter: ((group_kind = ANY ('{product,campaign}'::group_kind[])) AND (business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                    Rows Removed by Filter: 2881
                    Buffers: shared hit=83
              ->  Memoize  (cost=0.16..0.95 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=83)
                    Cache Key: g.account_id
                    Cache Mode: logical
                    Hits: 75  Misses: 8  Evictions: 0  Overflows: 0  Memory Usage: 1kB
                    Buffers: shared hit=16
                    ->  Index Only Scan using source_account_pkey on source_account a  (cost=0.15..0.94 rows=1 width=16) (actual time=0.004..0.004 rows=1 loops=8)
                          Index Cond: (id = g.account_id)
                          Heap Fetches: 8
                          Buffers: shared hit=16
Planning Time: 0.242 ms
Execution Time: 1.547 ms
```

</details>

### SC-2 · 지표 칸 · 비교 기간(바로 앞 같은 길이) · 비용 · 손익 (`summary`)

쿼리 1/2 · 한 화면에서 2번(기간 · 비교 기간 등 값만 다름) · 실행 1.17ms

```sql
WITH s AS (
  SELECT t.business_day AS d, a.brand_id, a.source_code,
    t.amount_won AS amt,
    t.item_count::bigint AS orders,
    t.cancelled_count::bigint AS cancelled,
    coalesce((SELECT sum(g.orig_amount_won) FROM daily_group_total g
            WHERE g.account_id = t.account_id AND g.business_day = t.business_day AND g.status = 'cancelled'), 0)::bigint AS cancelled_orig
  FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
  WHERE s.kind = 'sales' AND t.business_day BETWEEN $1::date AND $2::date AND TRUE), a AS (
  SELECT t.business_day AS d, a.brand_id, a.source_code, t.amount_won AS amt,
    t.impressions, t.clicks,
    coalesce((SELECT sum(g.reported_value_won) FROM daily_group_total g
      WHERE g.account_id = t.account_id AND g.business_day = t.business_day), 0)::bigint AS reported,
    t.provisional
  FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
  WHERE s.kind = 'ad' AND t.business_day BETWEEN $3::date AND $4::date AND TRUE),
  sc AS (
    SELECT x.*,
(SELECT c.value FROM cost_rate c WHERE c.kind = $5::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS cogs_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $6::cost_kind AND c.target = x.source_code
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS fee_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $7::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS ship_won
    FROM s x
  ),
  st AS (
    SELECT count(*)::int AS sales_rows, sum(amt)::bigint AS sales, sum(orders)::bigint AS orders,
      sum(cancelled)::bigint AS cancelled, sum(cancelled_orig)::bigint AS cancelled_orig,
      round(sum(amt * coalesce(cogs_rate, 0) / 100))::bigint AS cogs,
      round(sum(amt * coalesce(fee_rate, 0) / 100))::bigint AS fee,
      round(sum((orders - cancelled) * coalesce(ship_won, 0)))::bigint AS shipping,
      bool_or(cogs_rate IS NULL) AS cogs_missing, bool_or(fee_rate IS NULL) AS fee_missing,
      bool_or(ship_won IS NULL) AS ship_missing
    FROM sc
  ),
  at AS (
    SELECT count(*)::int AS ad_rows, sum(amt)::bigint AS ad, sum(impressions)::bigint AS impressions,
      sum(clicks)::bigint AS clicks, sum(reported)::bigint AS reported
    FROM a
  )
  SELECT * FROM st CROSS JOIN at
```

값: `$1` = `'2026-12-19'` · `$2` = `'2026-12-19'` · `$3` = `'2026-12-19'` · `$4` = `'2026-12-19'` · `$5` = `'cogs_rate'` · `$6` = `'fee_rate'` · `$7` = `'shipping_won'`

<details><summary>실행 계획</summary>

```text
Nested Loop  (cost=182.64..182.71 rows=1 width=99) (actual time=0.851..0.858 rows=1 loops=1)
  Buffers: shared hit=231
  ->  Aggregate  (cost=89.34..89.37 rows=1 width=63) (actual time=0.574..0.579 rows=1 loops=1)
        Buffers: shared hit=165
        ->  Nested Loop  (cost=0.31..32.59 rows=1 width=100) (actual time=0.077..0.275 rows=8 loops=1)
              Buffers: shared hit=54
              ->  Nested Loop  (cost=0.16..30.71 rows=6 width=100) (actual time=0.061..0.235 rows=12 loops=1)
                    Buffers: shared hit=30
                    ->  Seq Scan on daily_total t  (cost=0.00..13.65 rows=6 width=36) (actual time=0.033..0.173 rows=12 loops=1)
                          Filter: ((business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                          Rows Removed by Filter: 422
                          Buffers: shared hit=6
                    ->  Memoize  (cost=0.16..4.84 rows=1 width=80) (actual time=0.004..0.004 rows=1 loops=12)
                          Cache Key: t.account_id
                          Cache Mode: logical
                          Hits: 0  Misses: 12  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                          Buffers: shared hit=24
                          ->  Index Scan using source_account_pkey on source_account a  (cost=0.15..4.83 rows=1 width=80) (actual time=0.003..0.003 rows=1 loops=12)
                                Index Cond: (id = t.account_id)
                                Buffers: shared hit=24
              ->  Index Scan using source_pkey on source s  (cost=0.15..0.30 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=12)
                    Index Cond: (code = a.source_code)
                    Filter: (kind = 'sales'::source_kind)
                    Rows Removed by Filter: 0
                    Buffers: shared hit=24
        SubPlan 1
          ->  Aggregate  (cost=7.59..7.60 rows=1 width=32) (actual time=0.010..0.010 rows=1 loops=8)
                Buffers: shared hit=23
                ->  Index Scan using daily_group_total_pkey on daily_group_total g  (cost=0.28..7.59 rows=1 width=8) (actual time=0.006..0.007 rows=2 loops=8)
                      Index Cond: ((account_id = t.account_id) AND (business_day = t.business_day) AND (status = 'cancelled'::order_status))
                      Buffers: shared hit=23
        SubPlan 2
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=0 loops=8)
                Buffers: shared hit=12
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.003 rows=0 loops=8)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=12
        SubPlan 3
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.004 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_1  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=1 loops=8)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
        SubPlan 4
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_2  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=8)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
        SubPlan 5
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=0 loops=8)
                Buffers: shared hit=12
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_3  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=0 loops=8)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=12
        SubPlan 6
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_4  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=1 loops=8)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
        SubPlan 7
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_5  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=8)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
  ->  Aggregate  (cost=93.30..93.33 rows=1 width=36) (actual time=0.273..0.274 rows=1 loops=1)
        Buffers: shared hit=66
        ->  Nested Loop  (cost=0.31..32.59 rows=1 width=44) (actual time=0.129..0.222 rows=4 loops=1)
              Buffers: shared hit=54
              ->  Nested Loop  (cost=0.16..30.71 rows=6 width=76) (actual time=0.055..0.187 rows=12 loops=1)
                    Buffers: shared hit=30
                    ->  Seq Scan on daily_total t_1  (cost=0.00..13.65 rows=6 width=44) (actual time=0.022..0.132 rows=12 loops=1)
                          Filter: ((business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                          Rows Removed by Filter: 422
                          Buffers: shared hit=6
                    ->  Memoize  (cost=0.16..4.84 rows=1 width=48) (actual time=0.004..0.004 rows=1 loops=12)
                          Cache Key: t_1.account_id
                          Cache Mode: logical
                          Hits: 0  Misses: 12  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                          Buffers: shared hit=24
                          ->  Index Scan using source_account_pkey on source_account a_1  (cost=0.15..4.83 rows=1 width=48) (actual time=0.004..0.004 rows=1 loops=12)
                                Index Cond: (id = t_1.account_id)
                                Buffers: shared hit=24
              ->  Index Scan using source_pkey on source s_1  (cost=0.15..0.30 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=12)
                    Index Cond: (code = a_1.source_code)
                    Filter: (kind = 'ad'::source_kind)
                    Rows Removed by Filter: 1
                    Buffers: shared hit=24
        SubPlan 8
          ->  Aggregate  (cost=60.68..60.69 rows=1 width=32) (actual time=0.011..0.011 rows=1 loops=4)
                Buffers: shared hit=12
                ->  Bitmap Heap Scan on daily_group_total g_1  (cost=4.55..60.61 rows=26 width=8) (actual time=0.008..0.008 rows=5 loops=4)
                      Recheck Cond: ((account_id = t_1.account_id) AND (business_day = t_1.business_day))
                      Heap Blocks: exact=4
                      Buffers: shared hit=12
                      ->  Bitmap Index Scan on daily_group_total_pkey  (cost=0.00..4.54 rows=26 width=0) (actual time=0.004..0.004 rows=5 loops=4)
                            Index Cond: ((account_id = t_1.account_id) AND (business_day = t_1.business_day))
                            Buffers: shared hit=8
Planning Time: 1.598 ms
Execution Time: 1.171 ms
```

</details>

쿼리 2/2 · 실행 0.04ms

```sql
SELECT count(*)::int AS n FROM cost_rate
```

<details><summary>실행 계획</summary>

```text
Aggregate  (cost=17.25..17.26 rows=1 width=4) (actual time=0.017..0.017 rows=1 loops=1)
  Buffers: shared hit=1
  ->  Seq Scan on cost_rate  (cost=0.00..15.80 rows=580 width=0) (actual time=0.010..0.012 rows=7 loops=1)
        Buffers: shared hit=1
Planning Time: 0.080 ms
Execution Time: 0.042 ms
```

</details>

### SC-2 · 목표 진도(달 1일 – 기간 끝) (`targets`)

쿼리 1/3 · 실행 0.06ms

```sql
SELECT id FROM brand ORDER BY id
```

<details><summary>실행 계획</summary>

```text
Index Only Scan using brand_pkey on brand  (cost=0.15..61.35 rows=880 width=32) (actual time=0.041..0.043 rows=2 loops=1)
  Heap Fetches: 2
  Buffers: shared hit=2
Planning Time: 0.062 ms
Execution Time: 0.058 ms
```

</details>

쿼리 2/3 · 실행 0.05ms

```sql
SELECT brand_id AS brand, metric::text AS metric, value::text AS value
FROM sales_target WHERE month = $1::date AND brand_id = ANY($2)
```

값: `$1` = `'2026-12-01'` · `$2` = `{b1,b2}`

<details><summary>실행 계획</summary>

```text
Index Scan using sales_target_pkey on sales_target  (cost=0.15..8.18 rows=1 width=96) (actual time=0.038..0.040 rows=2 loops=1)
  Index Cond: ((brand_id = ANY ('{b1,b2}'::text[])) AND (month = ('2026-12-01'::cstring)::date))
  Buffers: shared hit=4
Planning:
  Buffers: shared hit=37
Planning Time: 0.262 ms
Execution Time: 0.054 ms
```

</details>

쿼리 3/3 · 실행 4.95ms

```sql
WITH s AS (
  SELECT t.business_day AS d, a.brand_id, a.source_code,
    t.amount_won AS amt,
    t.item_count::bigint AS orders,
    t.cancelled_count::bigint AS cancelled,
    coalesce((SELECT sum(g.orig_amount_won) FROM daily_group_total g
            WHERE g.account_id = t.account_id AND g.business_day = t.business_day AND g.status = 'cancelled'), 0)::bigint AS cancelled_orig
  FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
  WHERE s.kind = 'sales' AND t.business_day BETWEEN $1::date AND $2::date AND TRUE), a AS (
  SELECT t.business_day AS d, a.brand_id, a.source_code, t.amount_won AS amt,
    t.impressions, t.clicks,
    coalesce((SELECT sum(g.reported_value_won) FROM daily_group_total g
      WHERE g.account_id = t.account_id AND g.business_day = t.business_day), 0)::bigint AS reported,
    t.provisional
  FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
  WHERE s.kind = 'ad' AND t.business_day BETWEEN $3::date AND $4::date AND TRUE),
  sc AS (
    SELECT x.*,
(SELECT c.value FROM cost_rate c WHERE c.kind = $5::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS cogs_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $6::cost_kind AND c.target = x.source_code
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS fee_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $7::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS ship_won
    FROM s x
  ),
  st AS (
    SELECT count(*)::int AS sales_rows, sum(amt)::bigint AS sales, sum(orders)::bigint AS orders,
      sum(cancelled)::bigint AS cancelled, sum(cancelled_orig)::bigint AS cancelled_orig,
      round(sum(amt * coalesce(cogs_rate, 0) / 100))::bigint AS cogs,
      round(sum(amt * coalesce(fee_rate, 0) / 100))::bigint AS fee,
      round(sum((orders - cancelled) * coalesce(ship_won, 0)))::bigint AS shipping,
      bool_or(cogs_rate IS NULL) AS cogs_missing, bool_or(fee_rate IS NULL) AS fee_missing,
      bool_or(ship_won IS NULL) AS ship_missing
    FROM sc
  ),
  at AS (
    SELECT count(*)::int AS ad_rows, sum(amt)::bigint AS ad, sum(impressions)::bigint AS impressions,
      sum(clicks)::bigint AS clicks, sum(reported)::bigint AS reported
    FROM a
  )
  SELECT * FROM st CROSS JOIN at
```

값: `$1` = `'2026-12-01'` · `$2` = `'2026-12-19'` · `$3` = `'2026-12-01'` · `$4` = `'2026-12-19'` · `$5` = `'cogs_rate'` · `$6` = `'fee_rate'` · `$7` = `'shipping_won'`

<details><summary>실행 계획</summary>

```text
Nested Loop  (cost=194.53..194.60 rows=1 width=99) (actual time=4.024..4.034 rows=1 loops=1)
  Buffers: shared hit=2312
  ->  Aggregate  (cost=95.28..95.32 rows=1 width=63) (actual time=3.365..3.373 rows=1 loops=1)
        Buffers: shared hit=2045
        ->  Nested Loop  (cost=20.08..38.53 rows=1 width=100) (actual time=0.119..0.303 rows=154 loops=1)
              Buffers: shared hit=29
              ->  Hash Join  (cost=19.80..34.34 rows=2 width=80) (actual time=0.073..0.101 rows=9 loops=1)
                    Hash Cond: (a.source_code = s.code)
                    Buffers: shared hit=2
                    ->  Seq Scan on source_account a  (cost=0.00..13.60 rows=360 width=80) (actual time=0.030..0.042 rows=13 loops=1)
                          Buffers: shared hit=1
                    ->  Hash  (cost=19.75..19.75 rows=4 width=32) (actual time=0.022..0.022 rows=5 loops=1)
                          Buckets: 1024  Batches: 1  Memory Usage: 9kB
                          Buffers: shared hit=1
                          ->  Seq Scan on source s  (cost=0.00..19.75 rows=4 width=32) (actual time=0.008..0.010 rows=5 loops=1)
                                Filter: (kind = 'sales'::source_kind)
                                Rows Removed by Filter: 3
                                Buffers: shared hit=1
              ->  Index Scan using daily_total_pkey on daily_total t  (cost=0.28..1.57 rows=52 width=36) (actual time=0.009..0.014 rows=17 loops=9)
                    Index Cond: ((account_id = a.id) AND (business_day >= ('2026-12-01'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                    Buffers: shared hit=27
        SubPlan 1
          ->  Aggregate  (cost=7.59..7.60 rows=1 width=32) (actual time=0.005..0.005 rows=1 loops=154)
                Buffers: shared hit=384
                ->  Index Scan using daily_group_total_pkey on daily_group_total g  (cost=0.28..7.59 rows=1 width=8) (actual time=0.003..0.004 rows=1 loops=154)
                      Index Cond: ((account_id = t.account_id) AND (business_day = t.business_day) AND (status = 'cancelled'::order_status))
                      Buffers: shared hit=384
        SubPlan 2
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=154)
                Buffers: shared hit=232
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c  (cost=0.15..8.18 rows=1 width=20) (actual time=0.001..0.001 rows=1 loops=154)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=232
        SubPlan 3
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=154)
                Buffers: shared hit=276
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_1  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=154)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= t.business_day))
                      Buffers: shared hit=276
        SubPlan 4
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=154)
                Buffers: shared hit=308
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_2  (cost=0.15..8.18 rows=1 width=20) (actual time=0.001..0.001 rows=1 loops=154)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=308
        SubPlan 5
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.001..0.001 rows=1 loops=154)
                Buffers: shared hit=232
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_3  (cost=0.15..8.18 rows=1 width=20) (actual time=0.001..0.001 rows=1 loops=154)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=232
        SubPlan 6
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=154)
                Buffers: shared hit=276
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_4  (cost=0.15..8.18 rows=1 width=20) (actual time=0.001..0.001 rows=1 loops=154)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= t.business_day))
                      Buffers: shared hit=276
        SubPlan 7
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=154)
                Buffers: shared hit=308
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_5  (cost=0.15..8.18 rows=1 width=20) (actual time=0.001..0.001 rows=1 loops=154)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=308
  ->  Aggregate  (cost=99.25..99.27 rows=1 width=36) (actual time=0.656..0.657 rows=1 loops=1)
        Buffers: shared hit=267
        ->  Nested Loop  (cost=20.08..38.53 rows=1 width=44) (actual time=0.104..0.156 rows=76 loops=1)
              Buffers: shared hit=14
              ->  Hash Join  (cost=19.80..34.34 rows=2 width=16) (actual time=0.088..0.094 rows=4 loops=1)
                    Hash Cond: (a_1.source_code = s_1.code)
                    Buffers: shared hit=2
                    ->  Seq Scan on source_account a_1  (cost=0.00..13.60 rows=360 width=48) (actual time=0.027..0.030 rows=13 loops=1)
                          Buffers: shared hit=1
                    ->  Hash  (cost=19.75..19.75 rows=4 width=32) (actual time=0.029..0.030 rows=3 loops=1)
                          Buckets: 1024  Batches: 1  Memory Usage: 9kB
                          Buffers: shared hit=1
                          ->  Seq Scan on source s_1  (cost=0.00..19.75 rows=4 width=32) (actual time=0.022..0.023 rows=3 loops=1)
                                Filter: (kind = 'ad'::source_kind)
                                Rows Removed by Filter: 5
                                Buffers: shared hit=1
              ->  Index Scan using daily_total_pkey on daily_total t_1  (cost=0.28..1.57 rows=52 width=44) (actual time=0.006..0.011 rows=19 loops=4)
                    Index Cond: ((account_id = a_1.id) AND (business_day >= ('2026-12-01'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                    Buffers: shared hit=12
        SubPlan 8
          ->  Aggregate  (cost=60.68..60.69 rows=1 width=32) (actual time=0.006..0.006 rows=1 loops=76)
                Buffers: shared hit=253
                ->  Bitmap Heap Scan on daily_group_total g_1  (cost=4.55..60.61 rows=26 width=8) (actual time=0.003..0.004 rows=5 loops=76)
                      Recheck Cond: ((account_id = t_1.account_id) AND (business_day = t_1.business_day))
                      Heap Blocks: exact=101
                      Buffers: shared hit=253
                      ->  Bitmap Index Scan on daily_group_total_pkey  (cost=0.00..4.54 rows=26 width=0) (actual time=0.002..0.002 rows=5 loops=76)
                            Index Cond: ((account_id = t_1.account_id) AND (business_day = t_1.business_day))
                            Buffers: shared hit=152
Planning Time: 1.577 ms
Execution Time: 4.945 ms
```

</details>

### SC-2 · 추이 그래프(일별 · 비교 기간 겹쳐 그리기) (`trend`)

쿼리 1/1 · 한 화면에서 2번(기간 · 비교 기간 등 값만 다름) · 실행 1.39ms

```sql
WITH days AS (SELECT generate_series($1::date, $2::date, interval '1 day')::date AS d),
  s AS (SELECT d, sum(amt)::bigint AS sales FROM (
SELECT t.business_day AS d, a.brand_id, a.source_code,
  t.amount_won AS amt,
  t.item_count::bigint AS orders,
  t.cancelled_count::bigint AS cancelled,
  coalesce((SELECT sum(g.orig_amount_won) FROM daily_group_total g
          WHERE g.account_id = t.account_id AND g.business_day = t.business_day AND g.status = 'cancelled'), 0)::bigint AS cancelled_orig
FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
WHERE s.kind = 'sales' AND t.business_day BETWEEN $3::date AND $4::date AND TRUE) x GROUP BY d),
  a AS (SELECT d, sum(amt)::bigint AS ad, bool_or(provisional) AS provisional
        FROM (
SELECT t.business_day AS d, a.brand_id, a.source_code, t.amount_won AS amt,
  t.impressions, t.clicks,
  coalesce((SELECT sum(g.reported_value_won) FROM daily_group_total g
    WHERE g.account_id = t.account_id AND g.business_day = t.business_day), 0)::bigint AS reported,
  t.provisional
FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
WHERE s.kind = 'ad' AND t.business_day BETWEEN $5::date AND $6::date AND TRUE) y GROUP BY d)
  SELECT d::text AS bucket, min(d)::text AS "from", max(d)::text AS "to",
    coalesce(sum(s.sales), 0)::bigint AS sales, coalesce(sum(a.ad), 0)::bigint AS ad,
    coalesce(bool_or(a.provisional), false) OR max(d) >= $7::date AS provisional
  FROM days LEFT JOIN s USING (d) LEFT JOIN a USING (d)
  GROUP BY 1 ORDER BY 1
```

값: `$1` = `'2026-12-13'` · `$2` = `'2026-12-19'` · `$3` = `'2026-12-13'` · `$4` = `'2026-12-19'` · `$5` = `'2026-12-13'` · `$6` = `'2026-12-19'` · `$7` = `'2026-12-20'`

<details><summary>실행 계획</summary>

```text
Sort  (cost=144.76..145.26 rows=200 width=113) (actual time=1.231..1.237 rows=7 loops=1)
  Sort Key: (((((generate_series((('2026-12-13'::cstring)::date)::timestamp with time zone, (('2026-12-19'::cstring)::date)::timestamp with time zone, '1 day'::interval)))::date))::text)
  Sort Method: quicksort  Memory: 25kB
  Buffers: shared hit=408
  ->  HashAggregate  (cost=128.62..137.12 rows=200 width=113) (actual time=1.209..1.220 rows=7 loops=1)
        Group Key: ((((generate_series((('2026-12-13'::cstring)::date)::timestamp with time zone, (('2026-12-19'::cstring)::date)::timestamp with time zone, '1 day'::interval)))::date))::text
        Batches: 1  Memory Usage: 40kB
        Buffers: shared hit=408
        ->  Hash Left Join  (cost=68.22..113.62 rows=1000 width=53) (actual time=1.182..1.202 rows=7 loops=1)
              Hash Cond: ((((generate_series((('2026-12-13'::cstring)::date)::timestamp with time zone, (('2026-12-19'::cstring)::date)::timestamp with time zone, '1 day'::interval)))::date) = a.d)
              Buffers: shared hit=408
              ->  Hash Left Join  (cost=34.11..71.82 rows=1000 width=12) (actual time=0.706..0.722 rows=7 loops=1)
                    Hash Cond: ((((generate_series((('2026-12-13'::cstring)::date)::timestamp with time zone, (('2026-12-19'::cstring)::date)::timestamp with time zone, '1 day'::interval)))::date) = s.d)
                    Buffers: shared hit=204
                    ->  Result  (cost=0.00..35.03 rows=1000 width=4) (actual time=0.017..0.027 rows=7 loops=1)
                          ->  ProjectSet  (cost=0.00..5.03 rows=1000 width=8) (actual time=0.016..0.024 rows=7 loops=1)
                                ->  Result  (cost=0.00..0.01 rows=1 width=0) (actual time=0.001..0.002 rows=1 loops=1)
                    ->  Hash  (cost=34.10..34.10 rows=1 width=12) (actual time=0.679..0.681 rows=7 loops=1)
                          Buckets: 1024  Batches: 1  Memory Usage: 9kB
                          Buffers: shared hit=204
                          ->  Subquery Scan on s  (cost=34.06..34.10 rows=1 width=12) (actual time=0.654..0.671 rows=7 loops=1)
                                Buffers: shared hit=204
                                ->  GroupAggregate  (cost=34.06..34.09 rows=1 width=12) (actual time=0.653..0.668 rows=7 loops=1)
                                      Group Key: t.business_day
                                      Buffers: shared hit=204
                                      ->  Sort  (cost=34.06..34.07 rows=1 width=12) (actual time=0.638..0.644 rows=58 loops=1)
                                            Sort Key: t.business_day
                                            Sort Method: quicksort  Memory: 26kB
                                            Buffers: shared hit=204
                                            ->  Nested Loop  (cost=0.31..34.05 rows=1 width=12) (actual time=0.077..0.619 rows=58 loops=1)
                                                  Buffers: shared hit=204
                                                  ->  Nested Loop  (cost=0.16..19.43 rows=48 width=44) (actual time=0.065..0.380 rows=86 loops=1)
                                                        Buffers: shared hit=32
                                                        ->  Seq Scan on daily_total t  (cost=0.00..13.65 rows=48 width=28) (actual time=0.038..0.242 rows=86 loops=1)
                                                              Filter: ((business_day >= ('2026-12-13'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                                                              Rows Removed by Filter: 348
                                                              Buffers: shared hit=6
                                                        ->  Memoize  (cost=0.16..1.18 rows=1 width=48) (actual time=0.001..0.001 rows=1 loops=86)
                                                              Cache Key: t.account_id
                                                              Cache Mode: logical
                                                              Hits: 73  Misses: 13  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                                                              Buffers: shared hit=26
                                                              ->  Index Scan using source_account_pkey on source_account a_1  (cost=0.15..1.17 rows=1 width=48) (actual time=0.003..0.003 rows=1 loops=13)
                                                                    Index Cond: (id = t.account_id)
                                                                    Buffers: shared hit=26
                                                  ->  Index Scan using source_pkey on source s_1  (cost=0.15..0.30 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=86)
                                                        Index Cond: (code = a_1.source_code)
                                                        Filter: (kind = 'sales'::source_kind)
                                                        Rows Removed by Filter: 0
                                                        Buffers: shared hit=172
              ->  Hash  (cost=34.10..34.10 rows=1 width=13) (actual time=0.458..0.459 rows=7 loops=1)
                    Buckets: 1024  Batches: 1  Memory Usage: 9kB
                    Buffers: shared hit=204
                    ->  Subquery Scan on a  (cost=34.06..34.10 rows=1 width=13) (actual time=0.446..0.454 rows=7 loops=1)
                          Buffers: shared hit=204
                          ->  GroupAggregate  (cost=34.06..34.09 rows=1 width=13) (actual time=0.444..0.452 rows=7 loops=1)
                                Group Key: t_1.business_day
                                Buffers: shared hit=204
                                ->  Sort  (cost=34.06..34.07 rows=1 width=13) (actual time=0.436..0.438 rows=28 loops=1)
                                      Sort Key: t_1.business_day
                                      Sort Method: quicksort  Memory: 26kB
                                      Buffers: shared hit=204
                                      ->  Nested Loop  (cost=0.31..34.05 rows=1 width=13) (actual time=0.210..0.423 rows=28 loops=1)
                                            Buffers: shared hit=204
                                            ->  Nested Loop  (cost=0.16..19.43 rows=48 width=45) (actual time=0.046..0.274 rows=86 loops=1)
                                                  Buffers: shared hit=32
                                                  ->  Seq Scan on daily_total t_1  (cost=0.00..13.65 rows=48 width=29) (actual time=0.031..0.198 rows=86 loops=1)
                                                        Filter: ((business_day >= ('2026-12-13'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                                                        Rows Removed by Filter: 348
                                                        Buffers: shared hit=6
                                                  ->  Memoize  (cost=0.16..1.18 rows=1 width=48) (actual time=0.001..0.001 rows=1 loops=86)
                                                        Cache Key: t_1.account_id
                                                        Cache Mode: logical
                                                        Hits: 73  Misses: 13  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                                                        Buffers: shared hit=26
                                                        ->  Index Scan using source_account_pkey on source_account a_2  (cost=0.15..1.17 rows=1 width=48) (actual time=0.002..0.002 rows=1 loops=13)
                                                              Index Cond: (id = t_1.account_id)
                                                              Buffers: shared hit=26
                                            ->  Index Scan using source_pkey on source s_2  (cost=0.15..0.30 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=86)
                                                  Index Cond: (code = a_2.source_code)
                                                  Filter: (kind = 'ad'::source_kind)
                                                  Rows Removed by Filter: 1
                                                  Buffers: shared hit=172
Planning Time: 0.775 ms
Execution Time: 1.387 ms
```

</details>

### SC-2 · 채널별 표(곳마다 매출 · 주문 · 반영 기준 날짜) (`channels`)

쿼리 1/2 · 실행 0.33ms

```sql
SELECT s.code AS source, s.display_name AS name, coalesce(sum(x.amt), 0)::bigint AS sales,
    coalesce(sum(x.orders), 0)::bigint AS orders, coalesce(sum(x.cancelled), 0)::bigint AS cancelled
  FROM source s LEFT JOIN (
SELECT t.business_day AS d, a.brand_id, a.source_code,
  t.amount_won AS amt,
  t.item_count::bigint AS orders,
  t.cancelled_count::bigint AS cancelled,
  coalesce((SELECT sum(g.orig_amount_won) FROM daily_group_total g
          WHERE g.account_id = t.account_id AND g.business_day = t.business_day AND g.status = 'cancelled'), 0)::bigint AS cancelled_orig
FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
WHERE s.kind = 'sales' AND t.business_day BETWEEN $1::date AND $2::date AND TRUE) x ON x.source_code = s.code
  WHERE s.kind = 'sales' AND (s.transport = 'api' OR EXISTS (SELECT 1 FROM source_account a WHERE a.source_code = s.code AND TRUE)) GROUP BY s.code, s.display_name ORDER BY s.code
```

값: `$1` = `'2026-12-19'` · `$2` = `'2026-12-19'`

<details><summary>실행 계획</summary>

```text
GroupAggregate  (cost=0.46..5751.45 rows=2 width=88) (actual time=0.253..0.268 rows=5 loops=1)
  Group Key: s.code
  Buffers: shared hit=57
  ->  Nested Loop Left Join  (cost=0.46..5751.37 rows=2 width=80) (actual time=0.243..0.252 rows=9 loops=1)
        Join Filter: (a.source_code = s.code)
        Rows Removed by Join Filter: 32
        Buffers: shared hit=57
        ->  Index Scan using source_pkey on source s  (cost=0.15..5718.75 rows=2 width=64) (actual time=0.035..0.038 rows=5 loops=1)
              Filter: ((kind = 'sales'::source_kind) AND ((transport = 'api'::source_transport) OR (ANY (code = (hashed SubPlan 2).col1))))
              Rows Removed by Filter: 3
              Buffers: shared hit=3
              SubPlan 2
                ->  Seq Scan on source_account a_1  (cost=0.00..13.60 rows=360 width=32) (actual time=0.010..0.012 rows=13 loops=1)
                      Buffers: shared hit=1
        ->  Materialize  (cost=0.31..32.59 rows=1 width=48) (actual time=0.009..0.041 rows=8 loops=5)
              Buffers: shared hit=54
              ->  Nested Loop  (cost=0.31..32.59 rows=1 width=48) (actual time=0.044..0.201 rows=8 loops=1)
                    Buffers: shared hit=54
                    ->  Nested Loop  (cost=0.16..30.71 rows=6 width=48) (actual time=0.037..0.177 rows=12 loops=1)
                          Buffers: shared hit=30
                          ->  Seq Scan on daily_total t  (cost=0.00..13.65 rows=6 width=32) (actual time=0.027..0.146 rows=12 loops=1)
                                Filter: ((business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                                Rows Removed by Filter: 422
                                Buffers: shared hit=6
                          ->  Memoize  (cost=0.16..4.84 rows=1 width=48) (actual time=0.002..0.002 rows=1 loops=12)
                                Cache Key: t.account_id
                                Cache Mode: logical
                                Hits: 0  Misses: 12  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                                Buffers: shared hit=24
                                ->  Index Scan using source_account_pkey on source_account a  (cost=0.15..4.83 rows=1 width=48) (actual time=0.001..0.001 rows=1 loops=12)
                                      Index Cond: (id = t.account_id)
                                      Buffers: shared hit=24
                    ->  Index Scan using source_pkey on source s_1  (cost=0.15..0.30 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=12)
                          Index Cond: (code = a.source_code)
                          Filter: (kind = 'sales'::source_kind)
                          Rows Removed by Filter: 0
                          Buffers: shared hit=24
Planning:
  Buffers: shared hit=3
Planning Time: 0.456 ms
Execution Time: 0.330 ms
```

</details>

쿼리 2/2 · 실행 0.13ms

```sql
SELECT a.source_code, a.watermark,
  (j.status IN ('queued', 'running'))::int AS running,
  (j.status = 'retry_wait')::int AS retry,
  (j.status = 'failed_final')::int AS failed
FROM source_account a LEFT JOIN LATERAL (
  SELECT status FROM collect_job WHERE account_id = a.id ORDER BY created_at DESC, id DESC LIMIT 1
) j ON TRUE
WHERE TRUE
```

<details><summary>실행 계획</summary>

```text
Nested Loop Left Join  (cost=12.19..4414.60 rows=360 width=76) (actual time=0.047..0.116 rows=13 loops=1)
  Buffers: shared hit=157
  ->  Seq Scan on source_account a  (cost=0.00..13.60 rows=360 width=80) (actual time=0.009..0.011 rows=13 loops=1)
        Buffers: shared hit=1
  ->  Limit  (cost=12.19..12.19 rows=1 width=28) (actual time=0.007..0.007 rows=1 loops=13)
        Buffers: shared hit=156
        ->  Sort  (cost=12.19..12.19 rows=1 width=28) (actual time=0.007..0.007 rows=1 loops=13)
              Sort Key: collect_job.created_at DESC, collect_job.id DESC
              Sort Method: quicksort  Memory: 25kB
              Buffers: shared hit=156
              ->  Seq Scan on collect_job  (cost=0.00..12.18 rows=1 width=28) (actual time=0.003..0.005 rows=1 loops=13)
                    Filter: (account_id = a.id)
                    Rows Removed by Filter: 12
                    Buffers: shared hit=156
Planning:
  Buffers: shared hit=1
Planning Time: 0.153 ms
Execution Time: 0.134 ms
```

</details>

### SC-2 · 매체별 표(광고비 · 노출 · 클릭 · 매체 보고 전환 매출) (`ads`)

쿼리 1/2 · 실행 0.36ms

```sql
SELECT s.code AS source, s.display_name AS name, coalesce(sum(x.amt), 0)::bigint AS ad,
    coalesce(sum(x.impressions), 0)::bigint AS impressions, coalesce(sum(x.clicks), 0)::bigint AS clicks,
    coalesce(sum(x.reported), 0)::bigint AS reported,
    coalesce(bool_or(x.provisional), false) OR $1::date >= $2::date AS provisional
  FROM source s LEFT JOIN (
SELECT t.business_day AS d, a.brand_id, a.source_code, t.amount_won AS amt,
  t.impressions, t.clicks,
  coalesce((SELECT sum(g.reported_value_won) FROM daily_group_total g
    WHERE g.account_id = t.account_id AND g.business_day = t.business_day), 0)::bigint AS reported,
  t.provisional
FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
WHERE s.kind = 'ad' AND t.business_day BETWEEN $3::date AND $4::date AND TRUE) x ON x.source_code = s.code
  WHERE s.kind = 'ad' AND (s.transport = 'api' OR EXISTS (SELECT 1 FROM source_account a WHERE a.source_code = s.code AND TRUE)) GROUP BY s.code, s.display_name ORDER BY s.code
```

값: `$1` = `'2026-12-19'` · `$2` = `'2026-12-20'` · `$3` = `'2026-12-19'` · `$4` = `'2026-12-19'`

<details><summary>실행 계획</summary>

```text
GroupAggregate  (cost=7.44..5988.28 rows=2 width=97) (actual time=0.174..0.231 rows=2 loops=1)
  Group Key: s.code
  Buffers: shared hit=35
  ->  Nested Loop Left Join  (cost=7.44..5988.17 rows=2 width=97) (actual time=0.123..0.218 rows=4 loops=1)
        Buffers: shared hit=35
        ->  Index Scan using source_pkey on source s  (cost=0.15..5718.75 rows=2 width=64) (actual time=0.021..0.043 rows=2 loops=1)
              Filter: ((kind = 'ad'::source_kind) AND ((transport = 'api'::source_transport) OR (ANY (code = (hashed SubPlan 3).col1))))
              Rows Removed by Filter: 6
              Buffers: shared hit=3
              SubPlan 3
                ->  Seq Scan on source_account a_1  (cost=0.00..13.60 rows=360 width=32) (actual time=0.006..0.007 rows=13 loops=1)
                      Buffers: shared hit=1
        ->  Nested Loop  (cost=7.29..134.70 rows=1 width=65) (actual time=0.061..0.086 rows=2 loops=2)
              Buffers: shared hit=32
              ->  Nested Loop  (cost=7.01..12.84 rows=1 width=48) (actual time=0.027..0.030 rows=2 loops=2)
                    Buffers: shared hit=8
                    ->  Bitmap Heap Scan on source_account a  (cost=6.85..12.19 rows=2 width=48) (actual time=0.016..0.017 rows=2 loops=2)
                          Recheck Cond: (source_code = s.code)
                          Heap Blocks: exact=2
                          Buffers: shared hit=4
                          ->  Bitmap Index Scan on source_account_brand_id_source_code_key  (cost=0.00..6.85 rows=2 width=0) (actual time=0.005..0.005 rows=2 loops=2)
                                Index Cond: (source_code = s.code)
                                Buffers: shared hit=2
                    ->  Memoize  (cost=0.16..0.31 rows=1 width=32) (actual time=0.005..0.006 rows=1 loops=4)
                          Cache Key: a.source_code
                          Cache Mode: logical
                          Hits: 2  Misses: 2  Evictions: 0  Overflows: 0  Memory Usage: 1kB
                          Buffers: shared hit=4
                          ->  Index Scan using source_pkey on source s_1  (cost=0.15..0.30 rows=1 width=32) (actual time=0.007..0.007 rows=1 loops=2)
                                Index Cond: (code = a.source_code)
                                Filter: (kind = 'ad'::source_kind)
                                Buffers: shared hit=4
              ->  Index Scan using daily_total_pkey on daily_total t  (cost=0.28..121.84 rows=2 width=49) (actual time=0.024..0.025 rows=1 loops=4)
                    Index Cond: ((account_id = a.id) AND (business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                    Buffers: shared hit=24
                    SubPlan 1
                      ->  Aggregate  (cost=60.68..60.69 rows=1 width=32) (actual time=0.014..0.015 rows=1 loops=4)
                            Buffers: shared hit=12
                            ->  Bitmap Heap Scan on daily_group_total g  (cost=4.55..60.61 rows=26 width=8) (actual time=0.010..0.010 rows=5 loops=4)
                                  Recheck Cond: ((account_id = t.account_id) AND (business_day = t.business_day))
                                  Heap Blocks: exact=4
                                  Buffers: shared hit=12
                                  ->  Bitmap Index Scan on daily_group_total_pkey  (cost=0.00..4.54 rows=26 width=0) (actual time=0.006..0.006 rows=5 loops=4)
                                        Index Cond: ((account_id = t.account_id) AND (business_day = t.business_day))
                                        Buffers: shared hit=8
Planning:
  Buffers: shared hit=3
Planning Time: 0.742 ms
Execution Time: 0.356 ms
```

</details>

쿼리 2/2 · 실행 0.14ms

```sql
SELECT a.source_code, a.watermark,
  (j.status IN ('queued', 'running'))::int AS running,
  (j.status = 'retry_wait')::int AS retry,
  (j.status = 'failed_final')::int AS failed
FROM source_account a LEFT JOIN LATERAL (
  SELECT status FROM collect_job WHERE account_id = a.id ORDER BY created_at DESC, id DESC LIMIT 1
) j ON TRUE
WHERE TRUE
```

<details><summary>실행 계획</summary>

```text
Nested Loop Left Join  (cost=12.19..4414.60 rows=360 width=76) (actual time=0.049..0.119 rows=13 loops=1)
  Buffers: shared hit=157
  ->  Seq Scan on source_account a  (cost=0.00..13.60 rows=360 width=80) (actual time=0.011..0.013 rows=13 loops=1)
        Buffers: shared hit=1
  ->  Limit  (cost=12.19..12.19 rows=1 width=28) (actual time=0.007..0.007 rows=1 loops=13)
        Buffers: shared hit=156
        ->  Sort  (cost=12.19..12.19 rows=1 width=28) (actual time=0.007..0.007 rows=1 loops=13)
              Sort Key: collect_job.created_at DESC, collect_job.id DESC
              Sort Method: quicksort  Memory: 25kB
              Buffers: shared hit=156
              ->  Seq Scan on collect_job  (cost=0.00..12.18 rows=1 width=28) (actual time=0.003..0.005 rows=1 loops=13)
                    Filter: (account_id = a.id)
                    Rows Removed by Filter: 12
                    Buffers: shared hit=156
Planning:
  Buffers: shared hit=1
Planning Time: 0.174 ms
Execution Time: 0.139 ms
```

</details>

### SC-2 · 상품별 표 (`products`)

쿼리 1/1 · 실행 1.38ms

```sql
SELECT g.group_kind::text AS kind, g.group_key AS key, max(g.group_name) AS name,
  sum(g.amount_won)::bigint AS sales, sum(g.item_count)::bigint AS orders, sum(g.quantity)::bigint AS qty,
  coalesce(sum(g.item_count) FILTER (WHERE g.status = 'cancelled'), 0)::bigint AS cancelled
FROM daily_group_total g JOIN source_account a ON a.id = g.account_id
WHERE g.group_kind IN ('product', 'none')
  AND g.business_day BETWEEN $1::date AND $2::date AND TRUE
GROUP BY g.group_kind, g.group_key
ORDER BY (g.group_kind = 'none'), sum(g.amount_won) DESC, g.group_key
```

값: `$1` = `'2026-12-19'` · `$2` = `'2026-12-19'`

<details><summary>실행 계획</summary>

```text
Sort  (cost=167.10..167.16 rows=24 width=138) (actual time=1.326..1.329 rows=25 loops=1)
  Sort Key: ((g.group_kind = 'none'::group_kind)), (sum(g.amount_won)) DESC, g.group_key
  Sort Method: quicksort  Memory: 27kB
  Buffers: shared hit=99
  ->  HashAggregate  (cost=165.89..166.55 rows=24 width=138) (actual time=1.282..1.297 rows=25 loops=1)
        Group Key: g.group_kind, g.group_key
        Batches: 1  Memory Usage: 32kB
        Buffers: shared hit=99
        ->  Nested Loop  (cost=0.16..164.63 rows=63 width=52) (actual time=0.030..1.164 rows=67 loops=1)
              Buffers: shared hit=99
              ->  Seq Scan on daily_group_total g  (cost=0.00..159.40 rows=63 width=68) (actual time=0.016..1.096 rows=67 loops=1)
                    Filter: ((group_kind = ANY ('{product,none}'::group_kind[])) AND (business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                    Rows Removed by Filter: 2897
                    Buffers: shared hit=83
              ->  Memoize  (cost=0.16..0.94 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=67)
                    Cache Key: g.account_id
                    Cache Mode: logical
                    Hits: 59  Misses: 8  Evictions: 0  Overflows: 0  Memory Usage: 1kB
                    Buffers: shared hit=16
                    ->  Index Only Scan using source_account_pkey on source_account a  (cost=0.15..0.93 rows=1 width=16) (actual time=0.003..0.003 rows=1 loops=8)
                          Index Cond: (id = g.account_id)
                          Heap Fetches: 8
                          Buffers: shared hit=16
Planning:
  Buffers: shared hit=3
Planning Time: 0.273 ms
Execution Time: 1.382 ms
```

</details>

### SC-2 · 수집 상태 칸(마지막 성공 · 도는 중 · 재시도 · 끝내 실패) (`collect-state`)

쿼리 1/1 · 실행 0.26ms

```sql
SELECT max(a.watermark->>'last_success_at') AS last,
  count(*) FILTER (WHERE j.status IN ('queued', 'running'))::int AS running,
  count(*) FILTER (WHERE j.status = 'retry_wait')::int AS retry,
  count(*) FILTER (WHERE j.status = 'failed_final')::int AS failed
FROM source_account a LEFT JOIN LATERAL (
  SELECT status FROM collect_job WHERE account_id = a.id ORDER BY created_at DESC, id DESC LIMIT 1
) j ON TRUE
```

<details><summary>실행 계획</summary>

```text
Aggregate  (cost=4416.40..4416.42 rows=1 width=44) (actual time=0.213..0.214 rows=1 loops=1)
  Buffers: shared hit=157
  ->  Nested Loop Left Join  (cost=12.19..4409.20 rows=360 width=36) (actual time=0.058..0.191 rows=13 loops=1)
        Buffers: shared hit=157
        ->  Seq Scan on source_account a  (cost=0.00..13.60 rows=360 width=48) (actual time=0.014..0.016 rows=13 loops=1)
              Buffers: shared hit=1
        ->  Limit  (cost=12.19..12.19 rows=1 width=28) (actual time=0.013..0.013 rows=1 loops=13)
              Buffers: shared hit=156
              ->  Sort  (cost=12.19..12.19 rows=1 width=28) (actual time=0.012..0.012 rows=1 loops=13)
                    Sort Key: collect_job.created_at DESC, collect_job.id DESC
                    Sort Method: quicksort  Memory: 25kB
                    Buffers: shared hit=156
                    ->  Seq Scan on collect_job  (cost=0.00..12.18 rows=1 width=28) (actual time=0.007..0.010 rows=1 loops=13)
                          Filter: (account_id = a.id)
                          Rows Removed by Filter: 12
                          Buffers: shared hit=156
Planning:
  Buffers: shared hit=1
Planning Time: 0.207 ms
Execution Time: 0.261 ms
```

</details>

### SC-2 · 기간 합 — 브랜드 하나 (`totals-brand`)

쿼리 1/1 · 실행 0.90ms

```sql
WITH s AS (
  SELECT t.business_day AS d, a.brand_id, a.source_code,
    t.amount_won AS amt,
    t.item_count::bigint AS orders,
    t.cancelled_count::bigint AS cancelled,
    coalesce((SELECT sum(g.orig_amount_won) FROM daily_group_total g
            WHERE g.account_id = t.account_id AND g.business_day = t.business_day AND g.status = 'cancelled'), 0)::bigint AS cancelled_orig
  FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
  WHERE s.kind = 'sales' AND t.business_day BETWEEN $1::date AND $2::date AND a.brand_id = $3), a AS (
  SELECT t.business_day AS d, a.brand_id, a.source_code, t.amount_won AS amt,
    t.impressions, t.clicks,
    coalesce((SELECT sum(g.reported_value_won) FROM daily_group_total g
      WHERE g.account_id = t.account_id AND g.business_day = t.business_day), 0)::bigint AS reported,
    t.provisional
  FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
  WHERE s.kind = 'ad' AND t.business_day BETWEEN $4::date AND $5::date AND a.brand_id = $6),
  sc AS (
    SELECT x.*,
(SELECT c.value FROM cost_rate c WHERE c.kind = $7::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS cogs_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $8::cost_kind AND c.target = x.source_code
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS fee_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $9::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS ship_won
    FROM s x
  ),
  st AS (
    SELECT count(*)::int AS sales_rows, sum(amt)::bigint AS sales, sum(orders)::bigint AS orders,
      sum(cancelled)::bigint AS cancelled, sum(cancelled_orig)::bigint AS cancelled_orig,
      round(sum(amt * coalesce(cogs_rate, 0) / 100))::bigint AS cogs,
      round(sum(amt * coalesce(fee_rate, 0) / 100))::bigint AS fee,
      round(sum((orders - cancelled) * coalesce(ship_won, 0)))::bigint AS shipping,
      bool_or(cogs_rate IS NULL) AS cogs_missing, bool_or(fee_rate IS NULL) AS fee_missing,
      bool_or(ship_won IS NULL) AS ship_missing
    FROM sc
  ),
  at AS (
    SELECT count(*)::int AS ad_rows, sum(amt)::bigint AS ad, sum(impressions)::bigint AS impressions,
      sum(clicks)::bigint AS clicks, sum(reported)::bigint AS reported
    FROM a
  )
  SELECT * FROM st CROSS JOIN at
```

값: `$1` = `'2026-12-19'` · `$2` = `'2026-12-19'` · `$3` = `'b1'` · `$4` = `'2026-12-19'` · `$5` = `'2026-12-19'` · `$6` = `'b1'` · `$7` = `'cogs_rate'` · `$8` = `'fee_rate'` · `$9` = `'shipping_won'`

<details><summary>실행 계획</summary>

```text
Nested Loop  (cost=186.90..186.97 rows=1 width=99) (actual time=0.634..0.638 rows=1 loops=1)
  Buffers: shared hit=105
  ->  Aggregate  (cost=91.47..91.50 rows=1 width=63) (actual time=0.454..0.457 rows=1 loops=1)
        Buffers: shared hit=79
        ->  Nested Loop  (cost=4.31..34.72 rows=1 width=100) (actual time=0.065..0.240 rows=4 loops=1)
              Buffers: shared hit=20
              ->  Nested Loop  (cost=4.16..23.34 rows=1 width=100) (actual time=0.051..0.212 rows=6 loops=1)
                    Join Filter: (t.account_id = a.id)
                    Rows Removed by Join Filter: 57
                    Buffers: shared hit=8
                    ->  Seq Scan on daily_total t  (cost=0.00..13.65 rows=6 width=36) (actual time=0.027..0.174 rows=12 loops=1)
                          Filter: ((business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                          Rows Removed by Filter: 422
                          Buffers: shared hit=6
                    ->  Materialize  (cost=4.16..9.51 rows=2 width=80) (actual time=0.002..0.002 rows=5 loops=12)
                          Buffers: shared hit=2
                          ->  Bitmap Heap Scan on source_account a  (cost=4.16..9.50 rows=2 width=80) (actual time=0.019..0.020 rows=7 loops=1)
                                Recheck Cond: (brand_id = 'b1'::text)
                                Heap Blocks: exact=1
                                Buffers: shared hit=2
                                ->  Bitmap Index Scan on source_account_brand_id_source_code_key  (cost=0.00..4.16 rows=2 width=0) (actual time=0.012..0.012 rows=7 loops=1)
                                      Index Cond: (brand_id = 'b1'::text)
                                      Buffers: shared hit=1
              ->  Index Scan using source_pkey on source s  (cost=0.15..8.17 rows=1 width=32) (actual time=0.004..0.004 rows=1 loops=6)
                    Index Cond: (code = a.source_code)
                    Filter: (kind = 'sales'::source_kind)
                    Rows Removed by Filter: 0
                    Buffers: shared hit=12
        SubPlan 1
          ->  Aggregate  (cost=7.59..7.60 rows=1 width=32) (actual time=0.009..0.010 rows=1 loops=4)
                Buffers: shared hit=11
                ->  Index Scan using daily_group_total_pkey on daily_group_total g  (cost=0.28..7.59 rows=1 width=8) (actual time=0.007..0.008 rows=2 loops=4)
                      Index Cond: ((account_id = t.account_id) AND (business_day = t.business_day) AND (status = 'cancelled'::order_status))
                      Buffers: shared hit=11
        SubPlan 2
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.009..0.009 rows=1 loops=4)
                Buffers: shared hit=8
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c  (cost=0.15..8.18 rows=1 width=20) (actual time=0.008..0.008 rows=1 loops=4)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=8
        SubPlan 3
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.013..0.013 rows=1 loops=4)
                Buffers: shared hit=8
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_1  (cost=0.15..8.18 rows=1 width=20) (actual time=0.012..0.012 rows=1 loops=4)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= t.business_day))
                      Buffers: shared hit=8
        SubPlan 4
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.004..0.004 rows=1 loops=4)
                Buffers: shared hit=8
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_2  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=1 loops=4)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=8
        SubPlan 5
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=1 loops=4)
                Buffers: shared hit=8
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_3  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=4)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=8
        SubPlan 6
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=1 loops=4)
                Buffers: shared hit=8
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_4  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=1 loops=4)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= t.business_day))
                      Buffers: shared hit=8
        SubPlan 7
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.004..0.004 rows=1 loops=4)
                Buffers: shared hit=8
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_5  (cost=0.15..8.18 rows=1 width=20) (actual time=0.004..0.004 rows=1 loops=4)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=8
  ->  Aggregate  (cost=95.43..95.46 rows=1 width=36) (actual time=0.178..0.179 rows=1 loops=1)
        Buffers: shared hit=26
        ->  Nested Loop  (cost=4.31..34.72 rows=1 width=44) (actual time=0.091..0.158 rows=2 loops=1)
              Buffers: shared hit=20
              ->  Nested Loop  (cost=4.16..23.34 rows=1 width=76) (actual time=0.029..0.143 rows=6 loops=1)
                    Join Filter: (t_1.account_id = a_1.id)
                    Rows Removed by Join Filter: 57
                    Buffers: shared hit=8
                    ->  Seq Scan on daily_total t_1  (cost=0.00..13.65 rows=6 width=44) (actual time=0.014..0.118 rows=12 loops=1)
                          Filter: ((business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                          Rows Removed by Filter: 422
                          Buffers: shared hit=6
                    ->  Materialize  (cost=4.16..9.51 rows=2 width=48) (actual time=0.001..0.002 rows=5 loops=12)
                          Buffers: shared hit=2
                          ->  Bitmap Heap Scan on source_account a_1  (cost=4.16..9.50 rows=2 width=48) (actual time=0.007..0.008 rows=7 loops=1)
                                Recheck Cond: (brand_id = 'b1'::text)
                                Heap Blocks: exact=1
                                Buffers: shared hit=2
                                ->  Bitmap Index Scan on source_account_brand_id_source_code_key  (cost=0.00..4.16 rows=2 width=0) (actual time=0.002..0.002 rows=7 loops=1)
                                      Index Cond: (brand_id = 'b1'::text)
                                      Buffers: shared hit=1
              ->  Index Scan using source_pkey on source s_1  (cost=0.15..8.17 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=6)
                    Index Cond: (code = a_1.source_code)
                    Filter: (kind = 'ad'::source_kind)
                    Rows Removed by Filter: 1
                    Buffers: shared hit=12
        SubPlan 8
          ->  Aggregate  (cost=60.68..60.69 rows=1 width=32) (actual time=0.008..0.008 rows=1 loops=2)
                Buffers: shared hit=6
                ->  Bitmap Heap Scan on daily_group_total g_1  (cost=4.55..60.61 rows=26 width=8) (actual time=0.006..0.006 rows=5 loops=2)
                      Recheck Cond: ((account_id = t_1.account_id) AND (business_day = t_1.business_day))
                      Heap Blocks: exact=2
                      Buffers: shared hit=6
                      ->  Bitmap Index Scan on daily_group_total_pkey  (cost=0.00..4.54 rows=26 width=0) (actual time=0.003..0.003 rows=5 loops=2)
                            Index Cond: ((account_id = t_1.account_id) AND (business_day = t_1.business_day))
                            Buffers: shared hit=4
Planning Time: 1.214 ms
Execution Time: 0.900 ms
```

</details>

### SC-2 · 기간 합 — 상품 거르기(묶음 집계 표) (`totals-product`)

쿼리 1/1 · 실행 2.01ms

```sql
WITH s AS (
    SELECT g.business_day AS d, a.brand_id, a.source_code,
      sum(g.amount_won)::bigint AS amt, sum(g.item_count)::bigint AS orders,
      coalesce(sum(g.item_count) FILTER (WHERE g.status = 'cancelled'), 0)::bigint AS cancelled,
      coalesce(sum(g.orig_amount_won) FILTER (WHERE g.status = 'cancelled'), 0)::bigint AS cancelled_orig
    FROM daily_group_total g JOIN source_account a ON a.id = g.account_id
    WHERE g.group_kind = $1::group_kind AND g.group_key = $2
      AND g.business_day BETWEEN $3::date AND $4::date AND TRUE
    GROUP BY 1, 2, 3), a AS (
  SELECT t.business_day AS d, a.brand_id, a.source_code, t.amount_won AS amt,
    t.impressions, t.clicks,
    coalesce((SELECT sum(g.reported_value_won) FROM daily_group_total g
      WHERE g.account_id = t.account_id AND g.business_day = t.business_day), 0)::bigint AS reported,
    t.provisional
  FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
  WHERE s.kind = 'ad' AND t.business_day BETWEEN $5::date AND $6::date AND TRUE),
  sc AS (
    SELECT x.*,
(SELECT c.value FROM cost_rate c WHERE c.kind = $7::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS cogs_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $8::cost_kind AND c.target = x.source_code
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS fee_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $9::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS ship_won
    FROM s x
  ),
  st AS (
    SELECT count(*)::int AS sales_rows, sum(amt)::bigint AS sales, sum(orders)::bigint AS orders,
      sum(cancelled)::bigint AS cancelled, sum(cancelled_orig)::bigint AS cancelled_orig,
      round(sum(amt * coalesce(cogs_rate, 0) / 100))::bigint AS cogs,
      round(sum(amt * coalesce(fee_rate, 0) / 100))::bigint AS fee,
      round(sum((orders - cancelled) * coalesce(ship_won, 0)))::bigint AS shipping,
      bool_or(cogs_rate IS NULL) AS cogs_missing, bool_or(fee_rate IS NULL) AS fee_missing,
      bool_or(ship_won IS NULL) AS ship_missing
    FROM sc
  ),
  at AS (
    SELECT count(*)::int AS ad_rows, sum(amt)::bigint AS ad, sum(impressions)::bigint AS impressions,
      sum(clicks)::bigint AS clicks, sum(reported)::bigint AS reported
    FROM a
  )
  SELECT * FROM st CROSS JOIN at
```

값: `$1` = `'product'` · `$2` = `'A1-12'` · `$3` = `'2026-12-19'` · `$4` = `'2026-12-19'` · `$5` = `'2026-12-19'` · `$6` = `'2026-12-19'` · `$7` = `'cogs_rate'` · `$8` = `'fee_rate'` · `$9` = `'shipping_won'`

<details><summary>실행 계획</summary>

```text
Nested Loop  (cost=485.78..485.85 rows=1 width=99) (actual time=1.782..1.794 rows=1 loops=1)
  Buffers: shared hit=177
  ->  Aggregate  (cost=392.47..392.51 rows=1 width=63) (actual time=1.351..1.362 rows=1 loops=1)
        Buffers: shared hit=111
        ->  GroupAggregate  (cost=195.78..195.96 rows=4 width=100) (actual time=1.039..1.050 rows=2 loops=1)
              Group Key: g.business_day, a.brand_id, a.source_code
              Buffers: shared hit=87
              ->  Sort  (cost=195.78..195.79 rows=4 width=92) (actual time=1.025..1.029 rows=3 loops=1)
                    Sort Key: g.business_day, a.brand_id, a.source_code
                    Sort Method: quicksort  Memory: 25kB
                    Buffers: shared hit=87
                    ->  Nested Loop  (cost=0.16..195.74 rows=4 width=92) (actual time=0.274..0.888 rows=3 loops=1)
                          Buffers: shared hit=87
                          ->  Seq Scan on daily_group_total g  (cost=0.00..180.23 rows=4 width=44) (actual time=0.210..0.784 rows=3 loops=1)
                                Filter: ((group_key = 'A1-12'::text) AND (business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date) AND (group_kind = ('product'::cstring)::group_kind))
                                Rows Removed by Filter: 2961
                                Buffers: shared hit=83
                          ->  Memoize  (cost=0.16..6.17 rows=1 width=80) (actual time=0.029..0.029 rows=1 loops=3)
                                Cache Key: g.account_id
                                Cache Mode: logical
                                Hits: 1  Misses: 2  Evictions: 0  Overflows: 0  Memory Usage: 1kB
                                Buffers: shared hit=4
                                ->  Index Scan using source_account_pkey on source_account a  (cost=0.15..6.17 rows=1 width=80) (actual time=0.033..0.033 rows=1 loops=2)
                                      Index Cond: (id = g.account_id)
                                      Buffers: shared hit=4
        SubPlan 1
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.064..0.065 rows=1 loops=2)
                Buffers: shared hit=4
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c  (cost=0.15..8.18 rows=1 width=20) (actual time=0.061..0.061 rows=1 loops=2)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= g.business_day))
                      Buffers: shared hit=4
        SubPlan 2
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.011..0.011 rows=1 loops=2)
                Buffers: shared hit=4
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_1  (cost=0.15..8.18 rows=1 width=20) (actual time=0.009..0.009 rows=1 loops=2)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= g.business_day))
                      Buffers: shared hit=4
        SubPlan 3
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.011..0.011 rows=1 loops=2)
                Buffers: shared hit=4
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_2  (cost=0.15..8.18 rows=1 width=20) (actual time=0.009..0.010 rows=1 loops=2)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= g.business_day))
                      Buffers: shared hit=4
        SubPlan 4
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.021..0.022 rows=1 loops=2)
                Buffers: shared hit=4
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_3  (cost=0.15..8.18 rows=1 width=20) (actual time=0.020..0.020 rows=1 loops=2)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= g.business_day))
                      Buffers: shared hit=4
        SubPlan 5
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.005..0.006 rows=1 loops=2)
                Buffers: shared hit=4
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_4  (cost=0.15..8.18 rows=1 width=20) (actual time=0.004..0.004 rows=1 loops=2)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= g.business_day))
                      Buffers: shared hit=4
        SubPlan 6
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.020..0.021 rows=1 loops=2)
                Buffers: shared hit=4
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_5  (cost=0.15..8.18 rows=1 width=20) (actual time=0.019..0.020 rows=1 loops=2)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= g.business_day))
                      Buffers: shared hit=4
  ->  Aggregate  (cost=93.30..93.33 rows=1 width=36) (actual time=0.426..0.427 rows=1 loops=1)
        Buffers: shared hit=66
        ->  Nested Loop  (cost=0.31..32.59 rows=1 width=44) (actual time=0.125..0.256 rows=4 loops=1)
              Buffers: shared hit=54
              ->  Nested Loop  (cost=0.16..30.71 rows=6 width=76) (actual time=0.058..0.227 rows=12 loops=1)
                    Buffers: shared hit=30
                    ->  Seq Scan on daily_total t  (cost=0.00..13.65 rows=6 width=44) (actual time=0.040..0.166 rows=12 loops=1)
                          Filter: ((business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                          Rows Removed by Filter: 422
                          Buffers: shared hit=6
                    ->  Memoize  (cost=0.16..4.84 rows=1 width=48) (actual time=0.004..0.004 rows=1 loops=12)
                          Cache Key: t.account_id
                          Cache Mode: logical
                          Hits: 0  Misses: 12  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                          Buffers: shared hit=24
                          ->  Index Scan using source_account_pkey on source_account a_1  (cost=0.15..4.83 rows=1 width=48) (actual time=0.002..0.002 rows=1 loops=12)
                                Index Cond: (id = t.account_id)
                                Buffers: shared hit=24
              ->  Index Scan using source_pkey on source s  (cost=0.15..0.30 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=12)
                    Index Cond: (code = a_1.source_code)
                    Filter: (kind = 'ad'::source_kind)
                    Rows Removed by Filter: 1
                    Buffers: shared hit=24
        SubPlan 7
          ->  Aggregate  (cost=60.68..60.69 rows=1 width=32) (actual time=0.040..0.040 rows=1 loops=4)
                Buffers: shared hit=12
                ->  Bitmap Heap Scan on daily_group_total g_1  (cost=4.55..60.61 rows=26 width=8) (actual time=0.035..0.036 rows=5 loops=4)
                      Recheck Cond: ((account_id = t.account_id) AND (business_day = t.business_day))
                      Heap Blocks: exact=4
                      Buffers: shared hit=12
                      ->  Bitmap Index Scan on daily_group_total_pkey  (cost=0.00..4.54 rows=26 width=0) (actual time=0.007..0.007 rows=5 loops=4)
                            Index Cond: ((account_id = t.account_id) AND (business_day = t.business_day))
                            Buffers: shared hit=8
Planning:
  Buffers: shared hit=4
Planning Time: 1.213 ms
Execution Time: 2.014 ms
```

</details>

### SC-2 · 기간 합 — 캠페인 거르기(묶음 집계 표) (`totals-campaign`)

쿼리 1/1 · 실행 1.50ms

```sql
WITH s AS (
  SELECT t.business_day AS d, a.brand_id, a.source_code,
    t.amount_won AS amt,
    t.item_count::bigint AS orders,
    t.cancelled_count::bigint AS cancelled,
    coalesce((SELECT sum(g.orig_amount_won) FROM daily_group_total g
            WHERE g.account_id = t.account_id AND g.business_day = t.business_day AND g.status = 'cancelled'), 0)::bigint AS cancelled_orig
  FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
  WHERE s.kind = 'sales' AND t.business_day BETWEEN $1::date AND $2::date AND TRUE), a AS (
    SELECT g.business_day AS d, a.brand_id, a.source_code, sum(g.amount_won)::bigint AS amt,
      sum(g.impressions)::bigint AS impressions, sum(g.clicks)::bigint AS clicks,
      sum(g.reported_value_won)::bigint AS reported, bool_or(t.provisional) AS provisional
    FROM daily_group_total g JOIN source_account a ON a.id = g.account_id
      JOIN daily_total t ON t.account_id = g.account_id AND t.business_day = g.business_day
    WHERE g.group_kind = 'campaign' AND g.group_key = $3
      AND g.business_day BETWEEN $4::date AND $5::date AND TRUE
    GROUP BY 1, 2, 3),
  sc AS (
    SELECT x.*,
(SELECT c.value FROM cost_rate c WHERE c.kind = $6::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS cogs_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $7::cost_kind AND c.target = x.source_code
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS fee_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $8::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS ship_won
    FROM s x
  ),
  st AS (
    SELECT count(*)::int AS sales_rows, sum(amt)::bigint AS sales, sum(orders)::bigint AS orders,
      sum(cancelled)::bigint AS cancelled, sum(cancelled_orig)::bigint AS cancelled_orig,
      round(sum(amt * coalesce(cogs_rate, 0) / 100))::bigint AS cogs,
      round(sum(amt * coalesce(fee_rate, 0) / 100))::bigint AS fee,
      round(sum((orders - cancelled) * coalesce(ship_won, 0)))::bigint AS shipping,
      bool_or(cogs_rate IS NULL) AS cogs_missing, bool_or(fee_rate IS NULL) AS fee_missing,
      bool_or(ship_won IS NULL) AS ship_missing
    FROM sc
  ),
  at AS (
    SELECT count(*)::int AS ad_rows, sum(amt)::bigint AS ad, sum(impressions)::bigint AS impressions,
      sum(clicks)::bigint AS clicks, sum(reported)::bigint AS reported
    FROM a
  )
  SELECT * FROM st CROSS JOIN at
```

값: `$1` = `'2026-12-19'` · `$2` = `'2026-12-19'` · `$3` = `'G1-01'` · `$4` = `'2026-12-19'` · `$5` = `'2026-12-19'` · `$6` = `'cogs_rate'` · `$7` = `'fee_rate'` · `$8` = `'shipping_won'`

<details><summary>실행 계획</summary>

```text
Nested Loop  (cost=265.12..265.19 rows=1 width=99) (actual time=1.234..1.238 rows=1 loops=1)
  Buffers: shared hit=253
  ->  Aggregate  (cost=89.34..89.37 rows=1 width=63) (actual time=0.636..0.639 rows=1 loops=1)
        Buffers: shared hit=165
        ->  Nested Loop  (cost=0.31..32.59 rows=1 width=100) (actual time=0.074..0.240 rows=8 loops=1)
              Buffers: shared hit=54
              ->  Nested Loop  (cost=0.16..30.71 rows=6 width=100) (actual time=0.064..0.211 rows=12 loops=1)
                    Buffers: shared hit=30
                    ->  Seq Scan on daily_total t  (cost=0.00..13.65 rows=6 width=36) (actual time=0.048..0.169 rows=12 loops=1)
                          Filter: ((business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                          Rows Removed by Filter: 422
                          Buffers: shared hit=6
                    ->  Memoize  (cost=0.16..4.84 rows=1 width=80) (actual time=0.003..0.003 rows=1 loops=12)
                          Cache Key: t.account_id
                          Cache Mode: logical
                          Hits: 0  Misses: 12  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                          Buffers: shared hit=24
                          ->  Index Scan using source_account_pkey on source_account a  (cost=0.15..4.83 rows=1 width=80) (actual time=0.002..0.002 rows=1 loops=12)
                                Index Cond: (id = t.account_id)
                                Buffers: shared hit=24
              ->  Index Scan using source_pkey on source s  (cost=0.15..0.30 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=12)
                    Index Cond: (code = a.source_code)
                    Filter: (kind = 'sales'::source_kind)
                    Rows Removed by Filter: 0
                    Buffers: shared hit=24
        SubPlan 1
          ->  Aggregate  (cost=7.59..7.60 rows=1 width=32) (actual time=0.008..0.008 rows=1 loops=8)
                Buffers: shared hit=23
                ->  Index Scan using daily_group_total_pkey on daily_group_total g_1  (cost=0.28..7.59 rows=1 width=8) (actual time=0.006..0.007 rows=2 loops=8)
                      Index Cond: ((account_id = t.account_id) AND (business_day = t.business_day) AND (status = 'cancelled'::order_status))
                      Buffers: shared hit=23
        SubPlan 2
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=0 loops=8)
                Buffers: shared hit=12
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=0 loops=8)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=12
        SubPlan 3
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.006..0.006 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_1  (cost=0.15..8.18 rows=1 width=20) (actual time=0.006..0.006 rows=1 loops=8)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
        SubPlan 4
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.006..0.006 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_2  (cost=0.15..8.18 rows=1 width=20) (actual time=0.006..0.006 rows=1 loops=8)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
        SubPlan 5
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.008..0.008 rows=0 loops=8)
                Buffers: shared hit=12
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_3  (cost=0.15..8.18 rows=1 width=20) (actual time=0.007..0.007 rows=0 loops=8)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=12
        SubPlan 6
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.006..0.006 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_4  (cost=0.15..8.18 rows=1 width=20) (actual time=0.006..0.006 rows=1 loops=8)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
        SubPlan 7
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.006..0.006 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_5  (cost=0.15..8.18 rows=1 width=20) (actual time=0.006..0.006 rows=1 loops=8)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
  ->  Aggregate  (cost=175.78..175.81 rows=1 width=36) (actual time=0.596..0.597 rows=1 loops=1)
        Buffers: shared hit=88
        ->  GroupAggregate  (cost=175.70..175.75 rows=1 width=101) (actual time=0.593..0.594 rows=1 loops=1)
              Group Key: g.business_day, a_1.brand_id, a_1.source_code
              Buffers: shared hit=88
              ->  Sort  (cost=175.70..175.70 rows=1 width=100) (actual time=0.588..0.589 rows=1 loops=1)
                    Sort Key: g.business_day, a_1.brand_id, a_1.source_code
                    Sort Method: quicksort  Memory: 25kB
                    Buffers: shared hit=88
                    ->  Nested Loop  (cost=0.42..175.69 rows=1 width=100) (actual time=0.184..0.548 rows=1 loops=1)
                          Join Filter: (g.account_id = a_1.id)
                          Buffers: shared hit=88
                          ->  Nested Loop  (cost=0.27..174.68 rows=3 width=68) (actual time=0.167..0.531 rows=1 loops=1)
                                Buffers: shared hit=86
                                ->  Seq Scan on daily_group_total g  (cost=0.00..166.34 rows=1 width=52) (actual time=0.149..0.513 rows=1 loops=1)
                                      Filter: ((group_kind = 'campaign'::group_kind) AND (group_key = 'G1-01'::text) AND (business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                                      Rows Removed by Filter: 2963
                                      Buffers: shared hit=83
                                ->  Index Only Scan using daily_total_pkey on daily_total t_1  (cost=0.27..8.29 rows=1 width=20) (actual time=0.016..0.016 rows=1 loops=1)
                                      Index Cond: ((account_id = g.account_id) AND (business_day = g.business_day))
                                      Heap Fetches: 1
                                      Buffers: shared hit=3
                          ->  Index Scan using source_account_pkey on source_account a_1  (cost=0.15..0.32 rows=1 width=80) (actual time=0.016..0.016 rows=1 loops=1)
                                Index Cond: (id = t_1.account_id)
                                Buffers: shared hit=2
Planning:
  Buffers: shared hit=4
Planning Time: 1.207 ms
Execution Time: 1.501 ms
```

</details>

### SC-2 · 기간 합 — 주문 상태 「정상」 (`totals-status`)

쿼리 1/1 · 실행 0.86ms

```sql
WITH s AS (
  SELECT t.business_day AS d, a.brand_id, a.source_code,
    t.amount_won AS amt,
    (t.item_count - t.cancelled_count)::bigint AS orders,
    0::bigint AS cancelled,
    0::bigint AS cancelled_orig
  FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
  WHERE s.kind = 'sales' AND t.business_day BETWEEN $1::date AND $2::date AND TRUE), a AS (
  SELECT t.business_day AS d, a.brand_id, a.source_code, t.amount_won AS amt,
    t.impressions, t.clicks,
    coalesce((SELECT sum(g.reported_value_won) FROM daily_group_total g
      WHERE g.account_id = t.account_id AND g.business_day = t.business_day), 0)::bigint AS reported,
    t.provisional
  FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
  WHERE s.kind = 'ad' AND t.business_day BETWEEN $3::date AND $4::date AND TRUE),
  sc AS (
    SELECT x.*,
(SELECT c.value FROM cost_rate c WHERE c.kind = $5::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS cogs_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $6::cost_kind AND c.target = x.source_code
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS fee_rate,

(SELECT c.value FROM cost_rate c WHERE c.kind = $7::cost_kind AND c.target = x.brand_id
   AND c.effective_from <= x.d ORDER BY c.effective_from DESC LIMIT 1) AS ship_won
    FROM s x
  ),
  st AS (
    SELECT count(*)::int AS sales_rows, sum(amt)::bigint AS sales, sum(orders)::bigint AS orders,
      sum(cancelled)::bigint AS cancelled, sum(cancelled_orig)::bigint AS cancelled_orig,
      round(sum(amt * coalesce(cogs_rate, 0) / 100))::bigint AS cogs,
      round(sum(amt * coalesce(fee_rate, 0) / 100))::bigint AS fee,
      round(sum((orders - cancelled) * coalesce(ship_won, 0)))::bigint AS shipping,
      bool_or(cogs_rate IS NULL) AS cogs_missing, bool_or(fee_rate IS NULL) AS fee_missing,
      bool_or(ship_won IS NULL) AS ship_missing
    FROM sc
  ),
  at AS (
    SELECT count(*)::int AS ad_rows, sum(amt)::bigint AS ad, sum(impressions)::bigint AS impressions,
      sum(clicks)::bigint AS clicks, sum(reported)::bigint AS reported
    FROM a
  )
  SELECT * FROM st CROSS JOIN at
```

값: `$1` = `'2026-12-19'` · `$2` = `'2026-12-19'` · `$3` = `'2026-12-19'` · `$4` = `'2026-12-19'` · `$5` = `'cogs_rate'` · `$6` = `'fee_rate'` · `$7` = `'shipping_won'`

<details><summary>실행 계획</summary>

```text
Nested Loop  (cost=175.03..175.10 rows=1 width=99) (actual time=0.704..0.708 rows=1 loops=1)
  Buffers: shared hit=208
  ->  Aggregate  (cost=81.72..81.76 rows=1 width=63) (actual time=0.378..0.381 rows=1 loops=1)
        Buffers: shared hit=142
        ->  Nested Loop  (cost=0.31..32.59 rows=1 width=84) (actual time=0.065..0.228 rows=8 loops=1)
              Buffers: shared hit=54
              ->  Nested Loop  (cost=0.16..30.71 rows=6 width=84) (actual time=0.052..0.195 rows=12 loops=1)
                    Buffers: shared hit=30
                    ->  Seq Scan on daily_total t  (cost=0.00..13.65 rows=6 width=36) (actual time=0.028..0.148 rows=12 loops=1)
                          Filter: ((business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                          Rows Removed by Filter: 422
                          Buffers: shared hit=6
                    ->  Memoize  (cost=0.16..4.84 rows=1 width=80) (actual time=0.004..0.004 rows=1 loops=12)
                          Cache Key: t.account_id
                          Cache Mode: logical
                          Hits: 0  Misses: 12  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                          Buffers: shared hit=24
                          ->  Index Scan using source_account_pkey on source_account a  (cost=0.15..4.83 rows=1 width=80) (actual time=0.003..0.003 rows=1 loops=12)
                                Index Cond: (id = t.account_id)
                                Buffers: shared hit=24
              ->  Index Scan using source_pkey on source s  (cost=0.15..0.30 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=12)
                    Index Cond: (code = a.source_code)
                    Filter: (kind = 'sales'::source_kind)
                    Rows Removed by Filter: 0
                    Buffers: shared hit=24
        SubPlan 1
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=0 loops=8)
                Buffers: shared hit=12
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=0 loops=8)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=12
        SubPlan 2
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_1  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=8)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
        SubPlan 3
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_2  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=8)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
        SubPlan 4
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=0 loops=8)
                Buffers: shared hit=12
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_3  (cost=0.15..8.18 rows=1 width=20) (actual time=0.001..0.001 rows=0 loops=8)
                      Index Cond: ((kind = ('cogs_rate'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=12
        SubPlan 5
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.003..0.003 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_4  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=8)
                      Index Cond: ((kind = ('fee_rate'::cstring)::cost_kind) AND (target = a.source_code) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
        SubPlan 6
          ->  Limit  (cost=0.15..8.18 rows=1 width=20) (actual time=0.002..0.002 rows=1 loops=8)
                Buffers: shared hit=16
                ->  Index Scan Backward using cost_rate_kind_target_effective_from_key on cost_rate c_5  (cost=0.15..8.18 rows=1 width=20) (actual time=0.001..0.001 rows=1 loops=8)
                      Index Cond: ((kind = ('shipping_won'::cstring)::cost_kind) AND (target = a.brand_id) AND (effective_from <= t.business_day))
                      Buffers: shared hit=16
  ->  Aggregate  (cost=93.30..93.33 rows=1 width=36) (actual time=0.324..0.324 rows=1 loops=1)
        Buffers: shared hit=66
        ->  Nested Loop  (cost=0.31..32.59 rows=1 width=44) (actual time=0.069..0.188 rows=4 loops=1)
              Buffers: shared hit=54
              ->  Nested Loop  (cost=0.16..30.71 rows=6 width=76) (actual time=0.015..0.166 rows=12 loops=1)
                    Buffers: shared hit=30
                    ->  Seq Scan on daily_total t_1  (cost=0.00..13.65 rows=6 width=44) (actual time=0.012..0.139 rows=12 loops=1)
                          Filter: ((business_day >= ('2026-12-19'::cstring)::date) AND (business_day <= ('2026-12-19'::cstring)::date))
                          Rows Removed by Filter: 422
                          Buffers: shared hit=6
                    ->  Memoize  (cost=0.16..4.84 rows=1 width=48) (actual time=0.002..0.002 rows=1 loops=12)
                          Cache Key: t_1.account_id
                          Cache Mode: logical
                          Hits: 0  Misses: 12  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                          Buffers: shared hit=24
                          ->  Index Scan using source_account_pkey on source_account a_1  (cost=0.15..4.83 rows=1 width=48) (actual time=0.001..0.001 rows=1 loops=12)
                                Index Cond: (id = t_1.account_id)
                                Buffers: shared hit=24
              ->  Index Scan using source_pkey on source s_1  (cost=0.15..0.30 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=12)
                    Index Cond: (code = a_1.source_code)
                    Filter: (kind = 'ad'::source_kind)
                    Rows Removed by Filter: 1
                    Buffers: shared hit=24
        SubPlan 7
          ->  Aggregate  (cost=60.68..60.69 rows=1 width=32) (actual time=0.032..0.032 rows=1 loops=4)
                Buffers: shared hit=12
                ->  Bitmap Heap Scan on daily_group_total g  (cost=4.55..60.61 rows=26 width=8) (actual time=0.029..0.029 rows=5 loops=4)
                      Recheck Cond: ((account_id = t_1.account_id) AND (business_day = t_1.business_day))
                      Heap Blocks: exact=4
                      Buffers: shared hit=12
                      ->  Bitmap Index Scan on daily_group_total_pkey  (cost=0.00..4.54 rows=26 width=0) (actual time=0.025..0.025 rows=5 loops=4)
                            Index Cond: ((account_id = t_1.account_id) AND (business_day = t_1.business_day))
                            Buffers: shared hit=8
Planning Time: 1.156 ms
Execution Time: 0.860 ms
```

</details>

### SC-3 · 실행 목록(실행마다 가져온 건수 · 새로 들어감 · 중복 · 옛 판 · 재시도 · 상태) — 전체 수 + 한 쪽 (`runs`)

쿼리 1/2 · 실행 1.19ms

```sql
SELECT count(*)::int AS n FROM (
WITH runs AS (
  SELECT t.id::text AS id, t.request_id, t.received_at AS at, t.kind::text AS trigger, o.display_name AS who,
    count(j.id)::int AS jobs,
    coalesce(sum(j.fetched), 0)::int AS fetched, coalesce(sum(j.inserted), 0)::int AS inserted,
    coalesce(sum(j.deduped), 0)::int AS deduped, coalesce(sum(j.stale), 0)::int AS stale,
    coalesce(sum(j.attempts), 0)::int AS retries,
    count(*) FILTER (WHERE j.status = 'running' OR (j.status = 'queued' AND j.started_at IS NULL
      AND t.received_at > clock_timestamp() - make_interval(secs => 600::float8)))::int AS active,
    count(*) FILTER (WHERE j.status = 'queued' AND NOT (j.started_at IS NULL
      AND t.received_at > clock_timestamp() - make_interval(secs => 600::float8)))::int AS later,
    count(*) FILTER (WHERE j.status = 'retry_wait')::int AS waiting,
    count(*) FILTER (WHERE j.status = 'done')::int AS done,
    count(*) FILTER (WHERE j.status = 'failed_final')::int AS failed,
    count(*) FILTER (WHERE j.status = 'cancelled')::int AS cancelled,
    max(j.finished_at) AS finished_at,
    (array_agg(j.id::text ORDER BY CASE j.status WHEN 'failed_final' THEN 0 WHEN 'retry_wait' THEN 1
      WHEN 'running' THEN 2 WHEN 'queued' THEN 3 WHEN 'cancelled' THEN 4 ELSE 5 END, j.id))[1] AS job_id
  FROM trigger_log t
  LEFT JOIN collect_job j ON j.trigger_id = t.id
  LEFT JOIN operator o ON o.id = t.operator_id
  -- 다시 돌리기의 기록은 제 작업이 없고(원래 실행의 작업을 되살림) 사람 행동 줄로 보인다
  WHERE t.kind <> 'rerun' AND t.received_at >= coalesce($5::timestamptz, '-infinity') AND t.received_at < coalesce($6::timestamptz, 'infinity')
  GROUP BY t.id, o.display_name
),
x AS (
  SELECT 'run' AS type, id, request_id, at, trigger, who, jobs, fetched, inserted, deduped, stale, retries,
    (extract(epoch FROM (CASE WHEN active > 0 THEN clock_timestamp() ELSE coalesce(finished_at, at) END) - at) * 1000)::bigint AS took_ms,
    CASE
  WHEN jobs = 0 THEN 'none'
  WHEN active > 0 THEN 'running'
  WHEN waiting > 0 THEN 'wait'
  WHEN later > 0 THEN 'later'
  WHEN failed = 0 AND cancelled = 0 THEN 'ok'
  WHEN done = 0 AND cancelled = 0 THEN 'fail'
  WHEN failed = 0 THEN 'cancelled'
  ELSE 'partial' END AS state, active + waiting + later AS open, job_id,
    NULL::text AS kind, NULL::text AS target, NULL::jsonb AS detail
  FROM runs
  UNION ALL
  SELECT 'action', a.id::text, a.request_id, a.occurred_at, 'action', o.display_name, 0, 0, 0, 0, 0, 0, 0::bigint, NULL, 0,
    NULL, a.kind, s.display_name || coalesce(' · ' || b.name, ''), a.detail
  FROM operator_action a
  JOIN operator o ON o.id = a.operator_id
  LEFT JOIN collect_job j ON j.id::text = a.detail->>'jobId'
  LEFT JOIN source_account sa ON sa.id::text = coalesce(a.detail->>'accountId', j.account_id::text)
  LEFT JOIN source s ON s.code = coalesce(sa.source_code, a.detail->>'source')
  LEFT JOIN brand b ON b.id = sa.brand_id
  WHERE a.kind = ANY($1::text[])
    AND a.occurred_at >= coalesce($5::timestamptz, '-infinity') AND a.occurred_at < coalesce($6::timestamptz, 'infinity')
)
SELECT * FROM x
WHERE ($2 = 'all' OR trigger = $2)
  AND ($3 = 'all' OR state = $3)
  AND ($4 = '' OR (type = 'run' AND (id LIKE lower($4) || '%' OR request_id = $4)))) y
```

값: `$1` = `{job.rerun,job.ack,check.ack,run.cancel,source.pause,source.resume,source.threshold,source.reconnect,source.connect,source.auto_paused,source.secret,file.upload,file.rows,fault.set,fault.clear}` · `$2` = `'all'` · `$3` = `'all'` · `$4` = `''` · `$5` = `NULL` · `$6` = `NULL`

<details><summary>실행 계획</summary>

```text
Aggregate  (cost=110.21..110.22 rows=1 width=4) (actual time=0.678..0.720 rows=1 loops=1)
  Buffers: shared hit=54
  ->  CTE Scan on x  (cost=110.08..110.16 rows=4 width=364) (actual time=0.228..0.711 rows=4 loops=1)
        Buffers: shared hit=54
        CTE runs
          ->  GroupAggregate  (cost=37.03..45.54 rows=2 width=240) (actual time=0.212..0.222 rows=2 loops=1)
                Group Key: t.id, o.display_name
                Buffers: shared hit=15
                ->  Incremental Sort  (cost=37.03..45.26 rows=2 width=148) (actual time=0.186..0.193 rows=13 loops=1)
                      Sort Key: t.id, o.display_name, (CASE j.status WHEN 'failed_final'::job_status THEN 0 WHEN 'retry_wait'::job_status THEN 1 WHEN 'running'::job_status THEN 2 WHEN 'queued'::job_status THEN 3 WHEN 'cancelled'::job_status THEN 4 ELSE 5 END), j.id
                      Presorted Key: t.id
                      Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 26kB  Peak Memory: 26kB
                      Buffers: shared hit=15
                      ->  Nested Loop Left Join  (cost=28.87..45.17 rows=2 width=148) (actual time=0.120..0.150 rows=13 loops=1)
                            Buffers: shared hit=15
                            ->  Merge Left Join  (cost=28.72..28.81 rows=2 width=148) (actual time=0.094..0.102 rows=13 loops=1)
                                  Merge Cond: (t.id = j.trigger_id)
                                  Buffers: shared hit=13
                                  ->  Sort  (cost=16.31..16.32 rows=2 width=92) (actual time=0.038..0.040 rows=2 loops=1)
                                        Sort Key: t.id
                                        Sort Method: quicksort  Memory: 25kB
                                        Buffers: shared hit=1
                                        ->  Seq Scan on trigger_log t  (cost=0.00..16.30 rows=2 width=92) (actual time=0.026..0.028 rows=2 loops=1)
                                              Filter: ((kind <> 'rerun'::trigger_kind) AND (received_at >= '-infinity'::timestamp with time zone) AND (received_at < 'infinity'::timestamp with time zone))
                                              Buffers: shared hit=1
                                  ->  Sort  (cost=12.41..12.44 rows=14 width=72) (actual time=0.052..0.054 rows=13 loops=1)
                                        Sort Key: j.trigger_id
                                        Sort Method: quicksort  Memory: 26kB
                                        Buffers: shared hit=12
                                        ->  Seq Scan on collect_job j  (cost=0.00..12.14 rows=14 width=72) (actual time=0.010..0.039 rows=13 loops=1)
                                              Buffers: shared hit=12
                            ->  Index Scan using operator_pkey on operator o  (cost=0.15..8.17 rows=1 width=64) (actual time=0.003..0.003 rows=0 loops=13)
                                  Index Cond: (id = t.operator_id)
                                  Buffers: shared hit=2
        CTE x
          ->  Append  (cost=0.00..64.53 rows=4 width=364) (actual time=0.225..0.690 rows=4 loops=1)
                Buffers: shared hit=54
                ->  CTE Scan on runs  (cost=0.00..0.12 rows=2 width=364) (actual time=0.224..0.230 rows=2 loops=1)
                      Buffers: shared hit=15
                ->  Nested Loop Left Join  (cost=30.49..64.39 rows=2 width=364) (actual time=0.376..0.456 rows=2 loops=1)
                      Buffers: shared hit=39
                      ->  Nested Loop Left Join  (cost=30.34..63.77 rows=2 width=208) (actual time=0.273..0.346 rows=2 loops=1)
                            Buffers: shared hit=35
                            ->  Hash Right Join  (cost=30.19..47.41 rows=2 width=208) (actual time=0.201..0.248 rows=2 loops=1)
                                  Hash Cond: ((sa.id)::text = COALESCE((a.detail ->> 'accountId'::text), (j_1.account_id)::text))
                                  Buffers: shared hit=31
                                  ->  Seq Scan on source_account sa  (cost=0.00..13.60 rows=360 width=80) (actual time=0.008..0.012 rows=13 loops=1)
                                        Buffers: shared hit=1
                                  ->  Hash  (cost=30.17..30.17 rows=1 width=160) (actual time=0.129..0.133 rows=2 loops=1)
                                        Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                        Buffers: shared hit=30
                                        ->  Nested Loop Left Join  (cost=4.36..30.17 rows=1 width=160) (actual time=0.060..0.093 rows=2 loops=1)
                                              Join Filter: ((j_1.id)::text = (a.detail ->> 'jobId'::text))
                                              Rows Removed by Join Filter: 26
                                              Buffers: shared hit=30
                                              ->  Nested Loop  (cost=4.36..17.75 rows=1 width=144) (actual time=0.037..0.052 rows=2 loops=1)
                                                    Buffers: shared hit=6
                                                    ->  Bitmap Heap Scan on operator_action a  (cost=4.21..9.56 rows=1 width=144) (actual time=0.025..0.029 rows=2 loops=1)
                                                          Recheck Cond: ((occurred_at >= '-infinity'::timestamp with time zone) AND (occurred_at < 'infinity'::timestamp with time zone))
                                                          Filter: (kind = ANY ('{job.rerun,job.ack,check.ack,run.cancel,source.pause,source.resume,source.threshold,source.reconnect,source.connect,source.auto_paused,source.secret,file.upload,file.rows,fault.set,fault.clear}'::text[]))
                                                          Rows Removed by Filter: 9
                                                          Heap Blocks: exact=1
                                                          Buffers: shared hit=2
                                                          ->  Bitmap Index Scan on operator_action_occurred_at_idx  (cost=0.00..4.17 rows=2 width=0) (actual time=0.010..0.010 rows=11 loops=1)
                                                                Index Cond: ((occurred_at >= '-infinity'::timestamp with time zone) AND (occurred_at < 'infinity'::timestamp with time zone))
                                                                Buffers: shared hit=1
                                                    ->  Index Scan using operator_pkey on operator o_1  (cost=0.15..8.17 rows=1 width=64) (actual time=0.008..0.008 rows=1 loops=2)
                                                          Index Cond: (id = a.operator_id)
                                                          Buffers: shared hit=4
                                              ->  Seq Scan on collect_job j_1  (cost=0.00..12.14 rows=14 width=32) (actual time=0.007..0.013 rows=13 loops=2)
                                                    Buffers: shared hit=24
                            ->  Index Scan using source_pkey on source s  (cost=0.15..8.17 rows=1 width=64) (actual time=0.038..0.038 rows=1 loops=2)
                                  Index Cond: (code = COALESCE(sa.source_code, (a.detail ->> 'source'::text)))
                                  Buffers: shared hit=4
                      ->  Index Scan using brand_pkey on brand b  (cost=0.15..0.30 rows=1 width=64) (actual time=0.009..0.009 rows=1 loops=2)
                            Index Cond: (id = sa.brand_id)
                            Buffers: shared hit=4
Planning:
  Buffers: shared hit=2
Planning Time: 1.199 ms
Execution Time: 1.186 ms
```

</details>

쿼리 2/2 · 실행 0.51ms

```sql
WITH runs AS (
  SELECT t.id::text AS id, t.request_id, t.received_at AS at, t.kind::text AS trigger, o.display_name AS who,
    count(j.id)::int AS jobs,
    coalesce(sum(j.fetched), 0)::int AS fetched, coalesce(sum(j.inserted), 0)::int AS inserted,
    coalesce(sum(j.deduped), 0)::int AS deduped, coalesce(sum(j.stale), 0)::int AS stale,
    coalesce(sum(j.attempts), 0)::int AS retries,
    count(*) FILTER (WHERE j.status = 'running' OR (j.status = 'queued' AND j.started_at IS NULL
      AND t.received_at > clock_timestamp() - make_interval(secs => 600::float8)))::int AS active,
    count(*) FILTER (WHERE j.status = 'queued' AND NOT (j.started_at IS NULL
      AND t.received_at > clock_timestamp() - make_interval(secs => 600::float8)))::int AS later,
    count(*) FILTER (WHERE j.status = 'retry_wait')::int AS waiting,
    count(*) FILTER (WHERE j.status = 'done')::int AS done,
    count(*) FILTER (WHERE j.status = 'failed_final')::int AS failed,
    count(*) FILTER (WHERE j.status = 'cancelled')::int AS cancelled,
    max(j.finished_at) AS finished_at,
    (array_agg(j.id::text ORDER BY CASE j.status WHEN 'failed_final' THEN 0 WHEN 'retry_wait' THEN 1
      WHEN 'running' THEN 2 WHEN 'queued' THEN 3 WHEN 'cancelled' THEN 4 ELSE 5 END, j.id))[1] AS job_id
  FROM trigger_log t
  LEFT JOIN collect_job j ON j.trigger_id = t.id
  LEFT JOIN operator o ON o.id = t.operator_id
  -- 다시 돌리기의 기록은 제 작업이 없고(원래 실행의 작업을 되살림) 사람 행동 줄로 보인다
  WHERE t.kind <> 'rerun' AND t.received_at >= coalesce($5::timestamptz, '-infinity') AND t.received_at < coalesce($6::timestamptz, 'infinity')
  GROUP BY t.id, o.display_name
),
x AS (
  SELECT 'run' AS type, id, request_id, at, trigger, who, jobs, fetched, inserted, deduped, stale, retries,
    (extract(epoch FROM (CASE WHEN active > 0 THEN clock_timestamp() ELSE coalesce(finished_at, at) END) - at) * 1000)::bigint AS took_ms,
    CASE
  WHEN jobs = 0 THEN 'none'
  WHEN active > 0 THEN 'running'
  WHEN waiting > 0 THEN 'wait'
  WHEN later > 0 THEN 'later'
  WHEN failed = 0 AND cancelled = 0 THEN 'ok'
  WHEN done = 0 AND cancelled = 0 THEN 'fail'
  WHEN failed = 0 THEN 'cancelled'
  ELSE 'partial' END AS state, active + waiting + later AS open, job_id,
    NULL::text AS kind, NULL::text AS target, NULL::jsonb AS detail
  FROM runs
  UNION ALL
  SELECT 'action', a.id::text, a.request_id, a.occurred_at, 'action', o.display_name, 0, 0, 0, 0, 0, 0, 0::bigint, NULL, 0,
    NULL, a.kind, s.display_name || coalesce(' · ' || b.name, ''), a.detail
  FROM operator_action a
  JOIN operator o ON o.id = a.operator_id
  LEFT JOIN collect_job j ON j.id::text = a.detail->>'jobId'
  LEFT JOIN source_account sa ON sa.id::text = coalesce(a.detail->>'accountId', j.account_id::text)
  LEFT JOIN source s ON s.code = coalesce(sa.source_code, a.detail->>'source')
  LEFT JOIN brand b ON b.id = sa.brand_id
  WHERE a.kind = ANY($1::text[])
    AND a.occurred_at >= coalesce($5::timestamptz, '-infinity') AND a.occurred_at < coalesce($6::timestamptz, 'infinity')
)
SELECT * FROM x
WHERE ($2 = 'all' OR trigger = $2)
  AND ($3 = 'all' OR state = $3)
  AND ($4 = '' OR (type = 'run' AND (id LIKE lower($4) || '%' OR request_id = $4))) ORDER BY at DESC, type DESC, id DESC LIMIT 20 OFFSET $7
```

값: `$1` = `{job.rerun,job.ack,check.ack,run.cancel,source.pause,source.resume,source.threshold,source.reconnect,source.connect,source.auto_paused,source.secret,file.upload,file.rows,fault.set,fault.clear}` · `$2` = `'all'` · `$3` = `'all'` · `$4` = `''` · `$5` = `NULL` · `$6` = `NULL` · `$7` = `0`

<details><summary>실행 계획</summary>

```text
Limit  (cost=110.20..110.21 rows=4 width=364) (actual time=0.268..0.272 rows=4 loops=1)
  Buffers: shared hit=54
  CTE runs
    ->  GroupAggregate  (cost=37.03..45.54 rows=2 width=240) (actual time=0.144..0.148 rows=2 loops=1)
          Group Key: t.id, o.display_name
          Buffers: shared hit=15
          ->  Incremental Sort  (cost=37.03..45.26 rows=2 width=148) (actual time=0.125..0.127 rows=13 loops=1)
                Sort Key: t.id, o.display_name, (CASE j.status WHEN 'failed_final'::job_status THEN 0 WHEN 'retry_wait'::job_status THEN 1 WHEN 'running'::job_status THEN 2 WHEN 'queued'::job_status THEN 3 WHEN 'cancelled'::job_status THEN 4 ELSE 5 END), j.id
                Presorted Key: t.id
                Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 26kB  Peak Memory: 26kB
                Buffers: shared hit=15
                ->  Nested Loop Left Join  (cost=28.87..45.17 rows=2 width=148) (actual time=0.079..0.100 rows=13 loops=1)
                      Buffers: shared hit=15
                      ->  Merge Left Join  (cost=28.72..28.81 rows=2 width=148) (actual time=0.068..0.073 rows=13 loops=1)
                            Merge Cond: (t.id = j.trigger_id)
                            Buffers: shared hit=13
                            ->  Sort  (cost=16.31..16.32 rows=2 width=92) (actual time=0.025..0.026 rows=2 loops=1)
                                  Sort Key: t.id
                                  Sort Method: quicksort  Memory: 25kB
                                  Buffers: shared hit=1
                                  ->  Seq Scan on trigger_log t  (cost=0.00..16.30 rows=2 width=92) (actual time=0.012..0.013 rows=2 loops=1)
                                        Filter: ((kind <> 'rerun'::trigger_kind) AND (received_at >= '-infinity'::timestamp with time zone) AND (received_at < 'infinity'::timestamp with time zone))
                                        Buffers: shared hit=1
                            ->  Sort  (cost=12.41..12.44 rows=14 width=72) (actual time=0.040..0.041 rows=13 loops=1)
                                  Sort Key: j.trigger_id
                                  Sort Method: quicksort  Memory: 26kB
                                  Buffers: shared hit=12
                                  ->  Seq Scan on collect_job j  (cost=0.00..12.14 rows=14 width=72) (actual time=0.007..0.032 rows=13 loops=1)
                                        Buffers: shared hit=12
                      ->  Index Scan using operator_pkey on operator o  (cost=0.15..8.17 rows=1 width=64) (actual time=0.002..0.002 rows=0 loops=13)
                            Index Cond: (id = t.operator_id)
                            Buffers: shared hit=2
  CTE x
    ->  Append  (cost=0.00..64.53 rows=4 width=364) (actual time=0.155..0.253 rows=4 loops=1)
          Buffers: shared hit=54
          ->  CTE Scan on runs  (cost=0.00..0.12 rows=2 width=364) (actual time=0.154..0.159 rows=2 loops=1)
                Buffers: shared hit=15
          ->  Nested Loop Left Join  (cost=30.49..64.39 rows=2 width=364) (actual time=0.084..0.093 rows=2 loops=1)
                Buffers: shared hit=39
                ->  Nested Loop Left Join  (cost=30.34..63.77 rows=2 width=208) (actual time=0.074..0.081 rows=2 loops=1)
                      Buffers: shared hit=35
                      ->  Hash Right Join  (cost=30.19..47.41 rows=2 width=208) (actual time=0.064..0.069 rows=2 loops=1)
                            Hash Cond: ((sa.id)::text = COALESCE((a.detail ->> 'accountId'::text), (j_1.account_id)::text))
                            Buffers: shared hit=31
                            ->  Seq Scan on source_account sa  (cost=0.00..13.60 rows=360 width=80) (actual time=0.003..0.004 rows=13 loops=1)
                                  Buffers: shared hit=1
                            ->  Hash  (cost=30.17..30.17 rows=1 width=160) (actual time=0.047..0.048 rows=2 loops=1)
                                  Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                  Buffers: shared hit=30
                                  ->  Nested Loop Left Join  (cost=4.36..30.17 rows=1 width=160) (actual time=0.033..0.043 rows=2 loops=1)
                                        Join Filter: ((j_1.id)::text = (a.detail ->> 'jobId'::text))
                                        Rows Removed by Join Filter: 26
                                        Buffers: shared hit=30
                                        ->  Nested Loop  (cost=4.36..17.75 rows=1 width=144) (actual time=0.024..0.027 rows=2 loops=1)
                                              Buffers: shared hit=6
                                              ->  Bitmap Heap Scan on operator_action a  (cost=4.21..9.56 rows=1 width=144) (actual time=0.016..0.017 rows=2 loops=1)
                                                    Recheck Cond: ((occurred_at >= '-infinity'::timestamp with time zone) AND (occurred_at < 'infinity'::timestamp with time zone))
                                                    Filter: (kind = ANY ('{job.rerun,job.ack,check.ack,run.cancel,source.pause,source.resume,source.threshold,source.reconnect,source.connect,source.auto_paused,source.secret,file.upload,file.rows,fault.set,fault.clear}'::text[]))
                                                    Rows Removed by Filter: 9
                                                    Heap Blocks: exact=1
                                                    Buffers: shared hit=2
                                                    ->  Bitmap Index Scan on operator_action_occurred_at_idx  (cost=0.00..4.17 rows=2 width=0) (actual time=0.004..0.004 rows=11 loops=1)
                                                          Index Cond: ((occurred_at >= '-infinity'::timestamp with time zone) AND (occurred_at < 'infinity'::timestamp with time zone))
                                                          Buffers: shared hit=1
                                              ->  Index Scan using operator_pkey on operator o_1  (cost=0.15..8.17 rows=1 width=64) (actual time=0.004..0.004 rows=1 loops=2)
                                                    Index Cond: (id = a.operator_id)
                                                    Buffers: shared hit=4
                                        ->  Seq Scan on collect_job j_1  (cost=0.00..12.14 rows=14 width=32) (actual time=0.001..0.004 rows=13 loops=2)
                                              Buffers: shared hit=24
                      ->  Index Scan using source_pkey on source s  (cost=0.15..8.17 rows=1 width=64) (actual time=0.005..0.005 rows=1 loops=2)
                            Index Cond: (code = COALESCE(sa.source_code, (a.detail ->> 'source'::text)))
                            Buffers: shared hit=4
                ->  Index Scan using brand_pkey on brand b  (cost=0.15..0.30 rows=1 width=64) (actual time=0.004..0.004 rows=1 loops=2)
                      Index Cond: (id = sa.brand_id)
                      Buffers: shared hit=4
  ->  Sort  (cost=0.12..0.13 rows=4 width=364) (actual time=0.267..0.268 rows=4 loops=1)
        Sort Key: x.at DESC, x.type DESC, x.id DESC
        Sort Method: quicksort  Memory: 26kB
        Buffers: shared hit=54
        ->  CTE Scan on x  (cost=0.00..0.08 rows=4 width=364) (actual time=0.157..0.259 rows=4 loops=1)
              Buffers: shared hit=54
Planning:
  Buffers: shared hit=2
Planning Time: 0.981 ms
Execution Time: 0.508 ms
```

</details>

### SC-3 · 오늘 실행 막대(두 시간 칸마다 작업 수 · 가장 나쁜 결과) (`today-hours`)

쿼리 1/1 · 실행 0.14ms

```sql
SELECT (extract(hour FROM created_at AT TIME ZONE 'Asia/Seoul')::int / 2) * 2 AS h, count(*)::int AS n,
  bool_or(status = 'failed_final') AS f, bool_or(status IN ('retry_wait', 'cancelled')) AS w,
  bool_or(status IN ('queued', 'running')) AS r
FROM collect_job WHERE created_at >= $1 GROUP BY 1
```

값: `$1` = `'2026-12-19T15:00:00.000Z'`

<details><summary>실행 계획</summary>

```text
HashAggregate  (cost=12.63..12.66 rows=1 width=11) (actual time=0.079..0.080 rows=1 loops=1)
  Group Key: (((EXTRACT(hour FROM (created_at AT TIME ZONE 'Asia/Seoul'::text)))::integer / 2) * 2)
  Batches: 1  Memory Usage: 24kB
  Buffers: shared hit=12
  ->  Seq Scan on collect_job  (cost=0.00..12.35 rows=14 width=8) (actual time=0.033..0.068 rows=13 loops=1)
        Filter: (created_at >= '2026-12-19 15:00:00+00'::timestamp with time zone)
        Buffers: shared hit=12
Planning:
  Buffers: shared hit=1
Planning Time: 0.195 ms
Execution Time: 0.139 ms
```

</details>

<!-- sql:end -->
