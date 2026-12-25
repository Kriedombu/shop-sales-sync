# API 계약

요구: [README](README.md#요구-id). 두 갈래입니다.

1. **우리 앱**: 로그인 · 로그아웃 · Server Actions · 예약 실행 주소
2. **모의 채널 · 매체**: 실제 판매 채널 · 광고 매체 대신 이 데모가 만든 서버. 곳마다 API 모양을 일부러 다르게 했습니다(REQ-03)

## 공통 규칙 — 우리 앱

- **고객사는 세션이 정합니다.** 요청 본문 · 주소 · 머리글에 든 고객사 값은 읽지 않습니다. 본문에 `tenant` 같은 칸이 있어도 무시합니다(REQ-12 · T-25)
- **상태를 바꾸는 요청**(로그인 · 로그아웃 · 모든 Server Action)은 아래를 모두 지나야 합니다(결정 7)
  1. 메서드가 POST
  2. `Origin` 머리글이 **있고** 앱 출처(`APP_ORIGIN`)와 같음. 없거나 다르면 403 `ORIGIN_REJECTED`(T-27). Next의 Server Actions 자체 검사는 Origin이 없으면 건너뛰므로 앱이 따로 막습니다
  3. 세션 쿠키가 유효함(로그인 요청은 빼고). 없거나 만료 · 로그아웃된 세션이면 401 `UNAUTHENTICATED`(T-24 · T-26)
  4. **역할**: 데이터 · 설정을 바꾸는 동작은 관리자만. 조회자 세션이면 403 `FORBIDDEN`(E26 · T-79). 조회자도 하는 것은 보기 · 거르기 · 내보내기 · 내 지표 칸 고르기 · AI 질문뿐입니다([역할](screens.md#역할req-47--가정-a1을-역할-둘로-고침)). 역할은 세션이 가리키는 담당자 행에서 매 요청 읽습니다
- 세션 쿠키 `__Host-sid`: `HttpOnly` · `Secure` · `SameSite=Lax` · `Path=/` · `Max-Age=43200`
- 거절은 데이터 · 작업을 하나도 바꾸지 않습니다
- 다른 고객사의 작업 ID처럼 **내 DB에 없는 것**은 「없음」(404 `NOT_FOUND`)으로 답합니다. 남의 것인지 알리지 않습니다(T-23)
- 응답과 서버 로그에 요청 ID(`x-request-id` — 없으면 서버가 만듦)를 답니다

## 로그인 · 로그아웃

`POST /api/session` — 데모 계정으로 로그인(REQ-12)

| 칸   | 값                                                                                                                                                                           |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 본문 | `application/x-www-form-urlencoded` · `account=` 체험 계정 넷 중 하나(`demo-a` · `demo-a-viewer` · `demo-b` · `demo-b-viewer`) · `next=/collect`(돌아올 주소 · 앱 안 경로만) |
| 처리 | 계정이 정하는 고객사의 DB에 세션 행을 만든다. 토큰은 암호용 난수 32바이트, DB에는 SHA-256 해시만 둔다. **로그인할 때마다 새 토큰**(세션 고정 공격 막기)                      |
| 성공 | 303 → `next`(없으면 `/`) · `Set-Cookie: __Host-sid=<고객사 표시>.<토큰>`                                                                                                     |
| 거절 | 없는 계정 400 `INVALID` · Origin 403 `ORIGIN_REJECTED`                                                                                                                       |

- **화면 폼에서 온 요청**(`Sec-Fetch-Mode: navigate`)의 거절(없는 계정) · 실패(DB에 닿지 못함)는 JSON 대신 303 → `/login?error=1&next=<돌아올 주소>` — 로그인 화면이 「로그인하지 못했습니다 · 다시 시도하십시오.」를 보입니다(상태 명세 SC-1 오류). 스크립트의 요청은 표대로 400 · 500. 누른 버튼은 「들어가는 중」이 되고 두 번 보내지 않습니다(SC-1 로딩)
- 쿠키의 고객사 표시는 **어느 DB를 볼지에만** 씁니다. 그 DB에 토큰 해시가 없으면 거절합니다 — 표시를 바꿔도 남의 DB에서 통과하지 못합니다
- 세션 수명은 로그인부터 12시간(쓸 때마다 늘리지 않음)
- 로그인하면 담당자의 `last_seen_at`을 고칩니다(SC-9 「마지막 접속」). 뺀 멤버(`removed_at`)는 로그인하지 못합니다

`POST /api/session/invite` — 초대 링크로 들어오기(REQ-47)

| 칸   | 값                                                                                                                                               |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 본문 | `application/x-www-form-urlencoded` · `token=<초대 토큰>`(초대 화면 `/invite/<토큰>`의 「들어가기」가 보냄)                                      |
| 처리 | 한 트랜잭션: 초대 행 잠금 → 만료 · 사용 확인 → 담당자(`kind = 'invited'` · 초대의 이름 · 역할)를 만들고 `used_at` · `operator_id` 적음 → 새 세션 |
| 성공 | 303 → `/` · `Set-Cookie: __Host-sid=…`                                                                                                           |
| 거절 | 없거나 만료 · 이미 쓴 토큰 400 `INVALID`(E27) · Origin 403                                                                                       |

- 화면 폼에서 온 요청(`Sec-Fetch-Mode: navigate`)의 거절은 JSON 대신 303 → `/invite/<토큰>` — 누르는 사이 만료 · 거둠 · 다른 탭에서 쓴 링크도 E27 글로 끝납니다. 누른 버튼은 「들어가는 중」 · 두 번 보내지 않음
- 초대 토큰의 고객사는 토큰 앞의 고객사 표시(`<고객사>.<토큰>`)로 DB를 고르고, 그 DB에 해시가 없으면 거절합니다(세션 쿠키와 같은 꼴)

`POST /api/session/logout` — 이 세션만 없앱니다(체험 계정은 여럿이 씀)

| 성공 | 303 → `/login` · 세션 행에 `revoked_at` · 쿠키 지움 |
| ---- | --------------------------------------------------- |
| 거절 | Origin 403 · 세션 없음이면 그냥 303(이미 나간 상태) |

## Server Actions

화면마다 `app/(app)/<화면>/actions.ts`. 모두 공용 문지기 `action()`을 지나고(공통 규칙 1-4) 입력에 고객사가 없습니다. 돌려주는 꼴:

```ts
type ActionResult<T> =
  | { ok: true; data: T; requestId: string }
  | {
      ok: false
      code:
        | "UNAUTHENTICATED"
        | "ORIGIN_REJECTED"
        | "INVALID"
        | "NOT_FOUND"
        | "CONFLICT"
        | "FORBIDDEN"
      message: string
      requestId: string
    }
```

| 액션                       | 입력                                                                                                                                                              | 성공 `data`                                                                                                                                                                                                                | 거절                                                                                                               | 요구 · 시험                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| `collectNow(input?)`       | 없음(모든 연결) · `{ account }`(연결 상세 — 그 API 계정 하나 · 파일 곳은 `INVALID` `file_source` · 없으면 `NOT_FOUND`)                                            | `{ triggerId, jobIds: string[], alreadyRunning: boolean }` — 돌고 있는 작업이 있으면 그 실행을 돌려주고 `alreadyRunning: true`                                                                                             | 공통                                                                                                               | REQ-02 · T-13 · T-39        |
| `recollectRange(input)`    | `{ from: "YYYY-MM-DD", to: "YYYY-MM-DD", sources: SourceCode[] \| "all", brand?: BrandId }`                                                                       | `{ triggerId, jobIds }`                                                                                                                                                                                                    | `INVALID`: from > to · 31일 초과 · 미래 날짜 · 모르는 곳                                                           | REQ-09 · T-40               |
| `rerunJob(input)`          | `{ jobId }`                                                                                                                                                       | `{ jobId }` — 실패 횟수 0 · 커서 그대로 · 상태 대기                                                                                                                                                                        | `NOT_FOUND`(내 DB에 없음) · `CONFLICT`(끝내 실패가 아님)                                                           | REQ-09 · T-42               |
| `setFault(input)`          | `{ source: SourceCode, fault: FaultCode, on: boolean }`                                                                                                           | `{ until: string \| null }` — 켜면 30분 뒤 시각                                                                                                                                                                            | `INVALID`(그 곳에 없는 사고)                                                                                       | REQ-10 · T-43               |
| `clearFaults()`            | 없음                                                                                                                                                              | `{ cleared: number }`                                                                                                                                                                                                      | 공통                                                                                                               | REQ-10                      |
| `setCosts(input)`          | `{ kind, via: "table" \| "file", rows: { target: 코드 \| 이름, value, effectiveFrom }[] }`(1-500줄)                                                               | `{ count }` — 한 트랜잭션 · 행동 기록 한 줄(SC-7 표의 저장 하나 · W7-2)                                                                                                                                                    | `INVALID` — 줄마다 `errors[].row`(0부터) · 같은 대상 · 적용 시작일 두 번은 `duplicate` · 하나라도 틀리면 0건       | REQ-18 · T-50               |
| `importCosts(form)`        | FormData `kind` · `file`(CSV UTF-8 · `.xlsx` 첫 시트 · 900KB · 머리 「대상 · 값 · 적용 시작일」)                                                                  | `setCosts`와 같음(via `file`)                                                                                                                                                                                              | `INVALID` + `sheet`(type · size · read · header · empty · rows) 또는 `errors` + `lines`(파일 줄 번호)              | REQ-18 · T-50 · D-022       |
| `setTargets(input)`        | `{ brand, month: "YYYY-MM", values: { sales?, ad_cost?, roas? } }` — 빈 칸(null)은 지움                                                                           | `{ ok: true }` — 세 지표 한 트랜잭션 · 기록 한 줄                                                                                                                                                                          | `INVALID`(field는 지표 이름)                                                                                       | REQ-31 · T-63               |
| `inviteMember(input)`      | `{ name: string(1-40자), role: "admin" \| "viewer" }`                                                                                                             | `{ url }` — 초대 링크(7일 · 한 번). 화면에 보이고 메일은 보내지 않음                                                                                                                                                       | `INVALID`                                                                                                          | REQ-47 · T-79               |
| `renewInvite(input)`       | `{ inviteId }`                                                                                                                                                    | `{ url, expiresAt }` — 같은 초대에 새 토큰 · 7일 다시 · 앞 링크는 못 씀                                                                                                                                                    | `NOT_FOUND`(쓴 · 거둔 · 없는 초대) · `INVALID`(꼴)                                                                 | REQ-47 · T-79 · D-023       |
| `revokeInvite(input)`      | `{ inviteId }`                                                                                                                                                    | `{ ok: true }` — `revoked_at` · 그 링크로 못 들어옴                                                                                                                                                                        | 같음                                                                                                               | REQ-47 · T-79 · D-023       |
| `setMemberRole(input)`     | `{ operatorId, role }`                                                                                                                                            | `{ ok: true }`                                                                                                                                                                                                             | `NOT_FOUND` · `CONFLICT`(마지막 관리자 E28 · 체험 계정 E29)                                                        | REQ-47 · T-79               |
| `removeMember(input)`      | `{ operatorId }`                                                                                                                                                  | `{ ok: true }` — `removed_at` · 그 담당자의 세션 모두 없앰                                                                                                                                                                 | 같음                                                                                                               | REQ-47 · T-79               |
| `saveTiles(input)`         | `{ tiles: { id: TileId, pinned: boolean }[] }`(고른 칸 · 순서)                                                                                                    | `{ ok: true }` — **조회자도 함**(내 설정 · 고객사 데이터를 바꾸지 않음)                                                                                                                                                    | `INVALID`(모르는 칸 · 같은 칸 두 번)                                                                               | REQ-24 · T-56               |
| `cancelRun(input)`         | `{ triggerId }`                                                                                                                                                   | `{ cancelled: number, requested: number }` — 대기 작업은 바로 취소 · 돌고 있는 작업은 「취소 요청됨」(다음 페이지에서 멈춤)                                                                                                | `NOT_FOUND` · `CONFLICT`(취소할 작업 없음 — 모두 끝남)                                                             | REQ-43 · T-75 · 8-2         |
| `resyncSources(input)`     | `{ sources: SourceCode[] \| "all", brand?: BrandId }`                                                                                                             | `{ triggerId, jobIds, skipped }` — 그 곳의 60일 전체를 처음부터(커서 비움 · 워터마크는 끝나면 고침)                                                                                                                        | `INVALID`(모르는 곳 · 파일 곳) · `CONFLICT`(그 곳에 돌고 있는 다시 받기 · 고른 곳이 모두 멈춤)                     | REQ-42 · T-74               |
| `ackJob(input)`            | `{ jobId }`                                                                                                                                                       | `{ ackedAt, ackedBy, already: boolean }` — 두 번째부터 `already: true` · 기록 0줄                                                                                                                                          | `NOT_FOUND` · `CONFLICT`(끝내 실패가 아님)                                                                         | REQ-46 · T-78 · 8-1         |
| `ackCheck(input)`          | `{ conflictId }`                                                                                                                                                  | 같음                                                                                                                                                                                                                       | `NOT_FOUND`                                                                                                        | REQ-46 · T-78 · 8-1         |
| `ackGap(input)`            | `{ eventId }`(「빠졌을 수 있음」 사건 번호) — 그 작업의 `acked_at` · `acked_by`에 씀(8-D)                                                                         | 같음                                                                                                                                                                                                                       | `NOT_FOUND`(빠짐 사건이 아님)                                                                                      | REQ-46 · 8-1                |
| `pauseSource(input)`       | `{ accountId }`                                                                                                                                                   | `{ pausedAt }` — 이미 멈췄으면 그 시각(기록 0줄)                                                                                                                                                                           | `NOT_FOUND`                                                                                                        | REQ-34 · T-66 · 8-3         |
| `resumeSource(input)`      | `{ accountId }`                                                                                                                                                   | `{ ok: true }` — 연속 실패 수 0 · 커서 그대로                                                                                                                                                                              | `NOT_FOUND`                                                                                                        | REQ-34 · T-66               |
| `setAutoPause(input)`      | `{ accountId, threshold: 1-10 }`                                                                                                                                  | `{ ok: true }`                                                                                                                                                                                                             | `INVALID` · `NOT_FOUND`                                                                                            | REQ-40 · T-72               |
| `testConnection(input)`    | `{ accountId?, source, brand, clientId, secret }`                                                                                                                 | `{ ok: boolean, error?: "auth" \| "unreachable" }` — 모의 서버 토큰 주소를 **트랜잭션 밖에서** 한 번 부름 · 저장 0                                                                                                         | `INVALID`(꼴 · 파일 곳)                                                                                            | REQ-37 · T-69               |
| `reconnectSource(input)`   | `{ accountId, clientId, secret }`                                                                                                                                 | `{ ok: true }` — 시험 연결이 맞을 때만 저장 · 토큰 비움 · 끝내 실패한 `auth_invalid` 작업은 다시 대기로(실패 횟수 0 · 커서 그대로) · 자동으로 멈춘 연결(`pause_reason = auto`)은 멈춤도 풂(사람이 멈춘 것은 그대로 · J-32) | `INVALID`(`auth` — 시험 연결 실패 · 저장 0) · `NOT_FOUND`                                                          | REQ-37 · T-69               |
| `addFileSource(input)`     | `{ brand, kind: "sales" \| "ad", name: string(1-30자) }`                                                                                                          | `{ accountId }` — 파일로 넣는 곳 한 줄(API 곳은 모두 연결돼 있어 연결 추가는 파일 곳 · 다시 연결로 감)                                                                                                                     | `INVALID` · `CONFLICT`(그 브랜드에 그 종류 파일 곳이 이미 있음)                                                    | REQ-27 · REQ-37             |
| `uploadSourceFile(form)`   | FormData `accountId` · `file`(CSV UTF-8 · `.xlsx` 첫 시트 · 900KB · 머리 「날짜 · 줄 키 · 금액」 + 매출은 「주문 수」 · 광고비는 「노출 · 클릭」 고름)            | `{ triggerId, rows, inserted, deduped }` — 같은 파일 다시면 `inserted: 0`                                                                                                                                                  | `INVALID` + `sheet` 또는 `errors` + `lines`(파일 줄 번호) — 하나라도 틀리면 0줄(E36) · `NOT_FOUND`(파일 곳이 아님) | REQ-27 · T-59               |
| `addManualRows(input)`     | `{ accountId, rows: { day, key?, amountWon, orders?, impressions?, clicks? }[] }`(1-200줄)                                                                        | 같음                                                                                                                                                                                                                       | 같음(`errors[].row` 0부터)                                                                                         | REQ-27 · T-59               |
| `previewSourceFile(form)`  | `uploadSourceFile`과 같음                                                                                                                                         | `{ head: { header, field }[], sheet, total, sample(첫 다섯 줄), errors }` — 넣지 않음(파일 올리기 미리 보기 · 머리 맞추기)                                                                                                 | `INVALID` + `sheet` · `NOT_FOUND`                                                                                  | REQ-27 · T-59               |
| `issueSecret(input)`       | `{ accountId }`                                                                                                                                                   | `{ clientId, secret }` — 모의 판매자 센터의 「비밀 다시 만들기」를 대신(모의 관리 주소 · 앞 비밀은 바로 못 씀 · 우리 자격 증명은 그대로 · 기록 `source.secret`에 비밀 없음)                                                | `INVALID`(파일 곳) · `NOT_FOUND` · 모의 서버에 닿지 못함 `CONFLICT` `mock_unreachable`                             | REQ-37 · 협업 J-26          |
| `setNotifyRule(input)`     | `{ kind, enabled, params? }` — 이상 감지 `{ metric: "sales" \| "ad_cost" \| "roas", pct: 5-500 }` · 정기 보고 `{ hour: 0-23 }`                                    | `{ ok: true }`                                                                                                                                                                                                             | `INVALID`                                                                                                          | REQ-23 · 28 · 33 · 40       |
| `setWebhook(input)`        | `{ url: string \| null }`                                                                                                                                         | `{ ok: true }` — null이면 끔                                                                                                                                                                                               | `INVALID`(모의 수신함 주소가 아님 — E35)                                                                           | REQ-33 · 8-4                |
| `readNotifications(input)` | `{ ids: string[] } \| { all: true }`                                                                                                                              | `{ read: number }` — **조회자도 함**(내 읽음 표시만 · 고객사 데이터를 바꾸지 않음)                                                                                                                                         | `INVALID`                                                                                                          | REQ-33                      |
| `saveNotify(input)`        | `{ failure, autoPaused, anomaly: { enabled, metric, pct }, daily: { enabled, hour }, weekly: { enabled, hour }, webhook: { enabled, url } }` — SC-8 「저장」 하나 | `{ changed }` — 바뀐 규칙 · 웹훅만 기록(`notify.rule` · `notify.webhook` · 값 비교는 jsonb 키 순서 무관)                                                                                                                   | `INVALID` + `errors[].field` 화면 칸 이름(`anomaly.pct` · `daily.hour` · `webhook.url` …) — 하나라도 틀리면 0건    | REQ-23 · 28 · 33 · 40 · E35 |
| `makeInbox()`              | —                                                                                                                                                                 | `{ url }` — 모의 서버 관리 주소로 키를 받아 그 주소로 웹훅을 켬(`notify.webhook`)                                                                                                                                          | 모의 서버에 닿지 못함 `CONFLICT` `mock_unreachable`                                                                | 8-4 · E35                   |
| `markRead(input)`          | `readNotifications`와 같음                                                                                                                                        | 같음 — 화면이 부르는 이름(알림함 줄 누름 · 「모두 읽음으로 표시」) · **조회자도 함**                                                                                                                                       | 같음                                                                                                               | REQ-33                      |

- `TileId`(SC-2 지표 칸 · `lib/settings/rules.ts` `TILE_IDS`): `sales` 매출 · `ad_cost` 광고비 · `roas` ROAS · `simple_profit` 간이 손익 · `net_profit` 순이익 · `contribution` 공헌이익 · `breakeven_roas` 손익분기 ROAS · `reported_roas` 매체 보고 ROAS. 고른 적 없으면 앞 여섯(원문 지표 넷 + 순이익 · 공헌이익)
- 거절(`INVALID`) 응답에는 칸마다 까닭 `errors: { field, code: "required" | "format" | "range" | "unknown" | "duplicate" }[]`이 붙습니다(화면이 칸 아래 문구를 고름 · E30)
- `saveTiles` · `readNotifications`(`markRead`) 말고는 모두 **관리자만**입니다(조회자는 403 `FORBIDDEN` · E26). 바꾸는 액션은 성공하면 사람 행동 기록(`operator_action`)에 한 줄 남깁니다(결정 7-4 · 수집 · 사고 · 확인 · 멈춤 · 연결 · 파일 · 알림 액션도 먼저 순서 8부터 — 종류는 [데이터 모델](data-model.md#사람--세션))
- 수집을 넣는 액션(`collectNow` · `recollectRange` · `resyncSources`)은 멈춘 계정을 건너뛰고 `skipped`로 돌려줍니다 — 고른 곳이 모두 멈췄으면 `CONFLICT`(E33)
- 조회자 화면에서 이 버튼들은 숨기지 않고 **비활성 + 「관리자만 할 수 있습니다」**입니다(화면 규칙 · 먼저 순서 8에서 「지금 수집」도 맞춤)
- 「지금 수집」 · 기간 다시 수집 · 다시 돌리기는 작업을 넣고 바로 응답한 뒤, 같은 함수 실행 안에서 `after()`로 처리합니다(README N2). 처리 규칙은 예약 실행과 같습니다
- 화면은 진행을 서버 컴포넌트로 다시 읽습니다(3초 간격). 조회도 매번 세션 확인을 거칩니다

## AI 에이전트(뒤 순서 12)

AI 질문(REQ-19)과 승인형 에이전트(REQ-48)는 같은 고리를 씁니다: 모델 ↔ 우리 서버의 도구. 모델은 데이터를 바꾸는 도구를 갖지 않습니다 — 제안을 만드는 도구까지만이고, 실행은 관리자가 승인한 뒤 서버가 합니다(결정 12-1 ① · README N7).

**모드**

- 모의(기본 · 공개 배포): 규칙으로 질문 꼴을 고르는 모의 모델이 **같은 도구 고리**를 탑니다(도구 · 기록 · 제안 · 승인 · 실행은 실제 모드와 같음). 모르는 꼴은 「모의 응답이라 이 질문에는 답하지 못합니다. 이런 질문을 해 보십시오: …」. 실제 모델 호출 0
- 실제: 서버 환경 변수 `AI_MODE=live`와 Claude API 키가 모두 있을 때만. 공개 배포에는 넣지 않습니다(배포 환경 값 검사가 `AI_MODE`를 거절). 키는 서버에만 있고 응답 · 화면 · 로그로 나가지 않습니다
- 실제 호출이 실패하면 그 실행은 실패로 끝납니다. 모의 응답으로 몰래 바꾸지 않습니다(원문 2장 5번)

**모델 호출(실제 모드)** — Anthropic SDK(`@anthropic-ai/sdk`) Messages API를 손 루프로 부릅니다

- 모델 `claude-opus-5-5` · `output_config.effort: "medium"`(명시) · 생각은 켠 채(이 모델은 끌 수 없음) · `max_tokens` 16,000 · 거절 대비 서버 쪽 대체 모델(`fallbacks: "default"` · 베타 머리글)
- 도구는 `strict: true` · `tool_choice`는 `auto`(이 모델은 강제 호출을 받지 않음) — 시스템 글에 도구를 쓰는 순서를 적음
- 매번 `stop_reason`부터 봅니다: `tool_use` → 도구를 돌려 결과를 한 사용자 메시지로 · `end_turn` → 답 · `refusal` → 실패(`refusal`) · `max_tokens` → 실패(`truncated`) · 그 밖 → 실패(`model_error`)
- 한 번의 한도: 모델 왕복 8번(넘으면 `too_many_steps`) · 60초(넘으면 `timeout` — SDK 요청 시간 한도와 따로 전체 시간을 잼). SDK 재시도는 기본(2번)
- 오류는 SDK 오류 종류로 나눕니다(인증 · 호출 제한 · 과부하 · 연결 · 그 밖) → 실행 오류 유형 `model_auth` · `model_rate_limited` · `model_unavailable` · `model_error`
- 사용량(입력 · 출력 · 캐시 토큰)은 왕복마다 `agent_step`에, 합은 `agent_run`에

**도구** — 모두 세션의 고객사 DB만 읽습니다. 입력에 고객사가 없습니다

| 도구                    | 입력                                                                                                                                             | 결과                                                                                                                                                                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `read_metrics`          | `{ from, to, brand?, metrics: ("sales" \| "ad_cost" \| "roas" \| "simple_profit")[], group?: "day" \| "channel" \| "campaign" }` — 기간 31일까지 | 통합 매출과 같은 함수(순서 7 · 10의 집계 SQL)의 숫자 · 기간 · 브랜드 · 쓴 지표 — 화면 근거 표가 이것을 그대로 씀                                                                                                                                                                           |
| `find_spikes`           | `{ day? }`(기본 어제 · 한국 날짜)                                                                                                                | 급증 기준에 걸린 캠페인 `{ source, brand, campaign, day, spendWon, avg7Won, ratio, from, to, budgetWon, proposalMinWon, proposalMaxWon }[]` — `budgetWon`은 매체에서 읽은 지금 일 예산(못 읽으면 null · 결정 D-044) · 제안 범위는 서버가 셈함(모델이 셈한 숫자는 근거에 없음 — 재현 R-089) |
| `propose_budget_change` | `{ source, campaign, proposedWon, reason }`                                                                                                      | `{ proposalId, currentWon, proposedWon, status }` — 서버가 급증 · 범위 · 대기 중 제안을 다시 봄(E43 · E44). 지금 예산은 매체에서 읽음(트랜잭션 밖)                                                                                                                                         |

**Server Actions**(`app/(app)/agent/actions.ts` · 공용 문지기 · 입력에 고객사 없음)

| 액션                     | 입력                                                                       | 성공 `data`                                                                                                     | 거절                                                                     |
| ------------------------ | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `askAgent(input)`        | `{ question: string(1-500자), conversationId?: string }` — **조회자도 함** | `{ runId, conversationId }` — 실행을 만들고 바로 응답 · 같은 함수 안 `after()`로 고리를 돎(README N2와 같은 꼴) | `INVALID`(길이) · `CONFLICT`(`too_many` — 1분에 5번)                     |
| `readAgentRun(input)`    | `{ runId }` — **조회자도 함**                                              | `{ status, steps, answer, evidence, proposals, mode }`                                                          | `NOT_FOUND`(다른 고객사 · 없음)                                          |
| `approveProposal(input)` | `{ proposalId }` — 관리자만                                                | `{ status: "executed" \| "failed" \| "unknown", before, after, mediaRequestId?, error? }`                       | `FORBIDDEN`(E45) · `NOT_FOUND` · `CONFLICT`(`already` · `expired` — E46) |
| `rejectProposal(input)`  | `{ proposalId, note?: string(1-200자) }` — 관리자만                        | `{ status: "rejected" }`                                                                                        | 같음                                                                     |
| `recheckProposal(input)` | `{ proposalId }` — 관리자만 · 결과 미확인(`approved`로 멈춤)만             | `approveProposal`과 같음 — 같은 멱등 키로 다시 보내 매체의 처음 답을 받음                                       | `CONFLICT`(결과를 이미 앎)                                               |

- 승인 순서: ① 한 트랜잭션에서 제안 행을 잠그고(`FOR UPDATE`) 상태 · 만료 · 역할(세션 담당자 행)을 봄 → `approved` · 결정한 사람 · 시각 · 행동 기록 `agent.approve` ② **트랜잭션 밖에서** 매체 예산 바꾸기(멱등 키 = 제안 ID · `expected` = 제안 때 예산) ③ 조건 쓰기(`WHERE status = 'approved'`)로 `executed` 또는 `failed` · 매체 응답(요청 ID · 전후)을 남김
- ②는 재시도하지 않습니다(사고 F14). 매체 답(409 `budget_changed` → `failed`(`budget_changed`) · 422 · 몸 있는 5xx → `failed`(`media_error`))은 그대로 판정합니다(결정 D-044)
- ②에서 시간 넘김 · 연결 끊김이면 `approved`로 둡니다(결과 미확인 · `error_type = media_unreachable`) — 화면이 「결과 확인」을 보이고 `recheckProposal`이 같은 키로 다시 보냅니다. 모의 매체는 같은 키에 처음 응답을 그대로 줍니다(T-82 · T-84)
- 거절 · 만료는 매체를 부르지 않습니다. 만료는 승인 · 읽기 때 `expires_at`으로 판정해 `expired`로 적습니다

## 입금 대조(뒤 순서 13)

은행 통장 입금과 판매 곳의 정산서를 맞춘 결과(`recon_case` — [data-model.md](data-model.md#입금-대조뒤-순서-13))를 읽고, 관리자가 불일치 건을 처리합니다(REQ-49 · 결정 D-047). 대조는 은행 · 정산서 · 판매 계정의 수집 작업이 끝날 때 서버가 다시 셉니다 — 화면에는 「다시 셈」 단추가 없습니다(「지금 수집」이 그 길).

| Server Action  | 입력                                                                                                                                                                          | 결과 · 거절                                                                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resolveRecon` | `{ caseId, reason, note }` — `reason` `fee_adjust` 수수료 조정 · `refund_deduct` 환불 차감 · `reserve_hold` 보류금 · `bank_fee` 은행 수수료 · `other` 기타 · `note` 1 – 200자 | 200 `{ status: 'resolved' }` · 조회자 403 `FORBIDDEN` · 맞음 · 늦은 입금 · 기다림 건 409 `CONFLICT`(`not_open`) · 이미 처리 409(`already`) · 없는 건 · 다른 고객사 404 `NOT_FOUND` · 꼴 400 `INVALID` |
| `reopenRecon`  | `{ caseId }`                                                                                                                                                                  | 처리를 되돌림 — 처리한 건만(아니면 409 `not_resolved`)                                                                                                                                                |
| `linkRecon`    | `{ txnId, statementIds[] }`(정산서 1 – 10건 · 같은 고객사)                                                                                                                    | 그 입금 · 정산서를 사람 짝으로 묶고 다시 셈 → 금액이 같으면 맞음(사람) · 다르면 금액 다름(사람) · 이미 다른 짝에 든 입금 · 정산서 409(`linked`) · 은행 입금이 아닌 거래(출금) 400                     |
| `unlinkRecon`  | `{ txnId }`                                                                                                                                                                   | 사람 짝을 떼고 다시 셈 — 사람 짝이 없으면 409 `not_linked`                                                                                                                                            |

- 모두 공용 문지기(세션 · 같은 출처 · 관리자 역할)를 지나고, 사람 행동 기록(`recon.resolve` · `recon.reopen` · `recon.link` · `recon.unlink` · `detail`에 건 열쇠)을 같은 트랜잭션에 남깁니다
- 처리 · 이어 붙이기는 건 행을 잠그고(`FOR UPDATE`) 상태를 본 뒤 한 번만 바꿉니다(겹쳐 누르면 하나만 — E55)
- 내보내기: `GET /api/export/recon?format=csv|xlsx&from=&to=&status=<탭>&source=&brand=&kind=` — 다른 표와 같은 내보내기 주소(아래 「내보내기 주소」 · 결정 D-048) · 화면 표와 같은 줄 · 같은 거르기(기간 90일까지 · 없거나 틀리면 400 · REQ-21과 같은 규칙 · 조회자도 됨)

## 운영 지표(뒤 순서 14)

운영 지표 쪽(SC-12 · REQ-50 · 결정 D-049)은 **읽기만** 합니다 — 새 Server Action · 새 API 주소가 없고, 서버 컴포넌트가 `lib/data/metrics.ts`의 읽기 함수를 부릅니다(지표 SQL은 [data-model.md](data-model.md#운영-지표뒤-순서-14)). 세션이 필요하고(없으면 로그인 화면) 고객사는 세션에서 정합니다 · 조회자도 봅니다.

| 주소 칸       | 값                                                                                   | 틀리면                                                        |
| ------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `range`       | `today` · `7d`(기본) · `30d`                                                         | 모르는 값은 `7d`                                              |
| `from` · `to` | 한국 날짜 `YYYY-MM-DD`(끝 포함 · `range`보다 먼저) · 90일까지 · 시작 ≤ 끝 · 오늘까지 | 최근 7일로 되돌리고 「기간은 90일까지 고를 수 있습니다」(E59) |

- **내보내기: 없음** — 지표는 화면에서 보는 숫자이고, 작업 줄은 수집 로그 실행 목록 내보내기(`runs` · `jobs=1`)가 같은 거르기로 냅니다
- 실패 링크가 여는 수집 로그 주소 `?source=&failed=1&from=&to=`(SC-3)는 아래 내보내기 `runs`에도 같은 칸으로 받습니다

## 내보내기 주소(REQ-21 · 먼저 순서 7)

견본 파일(먼저 순서 8-G): `GET /api/sample/<sales|ad>?format=csv|xlsx` — 세션 필요(없으면 401 · 조회자도 됨) · 머리는 그 종류의 칸 · 줄은 어제 · 그제(그대로 올려도 들어감). 화면은 링크가 아니라 단추에서 내려받습니다(Next 링크는 `/api/`를 미리 불러옴)

`GET /api/export/<표>?format=csv|xlsx&from=YYYY-MM-DD&to=YYYY-MM-DD&brand=all|b1|b2&group=day|week|month&vat=incl|excl&campaign=…&product=…&status=normal|cancelled`

| 칸   | 값                                                                                                                                                                                                                                                                         |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 표   | `channels` 채널별 · `ads` 매체별 · `daily` 일 · 주 · 월(`group`) · `products` 상품별 — 통합 매출 화면의 표와 같은 이름 · `costs` 비용(`kind=fee_rate\|cogs_rate\|shipping_won` · 기간 조건 없음 · 비용 넣기와 같은 꼴 — 머리 「대상 · 값 · 적용 시작일」 · 모든 줄 · SC-7) |
| 확인 | 세션(없으면 401) · 고객사는 세션에서. **조회자도 됨**. 읽기만 하는 요청이라 GET(세션 쿠키 `SameSite=Lax`)                                                                                                                                                                  |
| 처리 | 화면과 **같은 읽기 함수**로 숫자를 만들어 파일로 씀(파일 숫자 = 화면 숫자 · T-53). CSV는 UTF-8 BOM + 쉼표 · 엑셀은 `.xlsx` 시트 하나. 사람 행동 기록 `export` 한 줄                                                                                                        |
| 응답 | 200 · `Content-Disposition: attachment; filename="sales-<표>-<시작>-<끝>.<꼴>"`                                                                                                                                                                                            |
| 거절 | 400(E31) · 401                                                                                                                                                                                                                                                             |

- 파일 머리(칸 이름)는 `app/copy.ts`에서 — 화면에 같은 칸이 있으면 그 화면 칸 글, 없으면 `COPY.exports`(손으로 적은 머리는 화면 글을 고칠 때 따라가지 않음 · 실행 요약 「새로」가 화면 「신규」로 바뀐 뒤에도 남았음 · R-351 · 막는 검사 `test/unit/export-headers.test.mjs`). 수집 로그 실행 요약 파일에는 「실패 횟수」 다음에 「앞서 끝내 실패」 칸(R-350). 캠페인 · 상품으로 거른 일별 파일은 ROAS 칸을 비움(R-349)
- CSV 글 칸이 `=` `+` `-` `@` 탭 · CR로 시작하면 앞에 `'`를 붙인다(OWASP CSV Injection) — 비용 넣기는 이 `'`를 떼고 읽는다. 엑셀은 글 칸을 글 형식으로 써 그대로 둔다
- 파일 이름: `sales-<표>-<시작>-<끝>.<꼴>` · `costs-<종류>-<오늘>.<꼴>` · 기록 `export`의 detail은 표 · 꼴 · 기간(또는 종류) · 줄 수
- 화면 전체 PDF는 인쇄용 CSS + 브라우저 인쇄(「PDF로 저장」), 그림은 브라우저에서 화면을 PNG로 만듭니다(결정 7-2 ①) — 서버 주소가 없습니다
- 수집 로그 내려받기(먼저 순서 8 · 결정 8-5 ①): 표 `runs` 실행 목록(`from` · `to` — 92일까지 · 오늘까지 · `trigger=cron|manual|recollect|resync|file|action` · `status=running|wait|ok|partial|fail|cancelled` · `q` 실행 ID 앞부분 · 뒤 순서 14: `source=<곳>` 그 곳 작업이 든 실행 · `failed=1` (그 곳의) 끝내 실패 작업이 든 실행 — 화면 거르기 그대로 · `jobs=1`이면 작업마다 한 줄) · `events` 사건 줄(`job=<작업 ID>` 하나 · 추적 칸 아홉 그대로). 화면 표와 **같은 읽기 함수** · 조회자도 됨 · 기록 `export` 한 줄. 다른 고객사의 작업 ID는 404(E14) · 파일 이름 `collect-runs-<시작>-<끝>.<꼴>` · `collect-events-<작업 ID 앞 8자>.<꼴>`

## 예약 실행 주소

`GET` 또는 `POST /api/cron/collect`(README N6) — REQ-01 · REQ-13 · REQ-14

| 칸   | 값                                                                                                                                                                                                                                                                                  |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 확인 | `Authorization: Bearer <CRON_SECRET>`를 상수 시간 비교. 머리글이 없거나 다르면 401 · 서버에 `CRON_SECRET`이 없으면 500 `CONFIG`(둘 다 작업 0건 · T-12)                                                                                                                              |
| 처리 | `TENANTS` 목록의 고객사를 **동시에** 돌되 고객사마다 따로 실패를 받는다(한 곳의 DB 오류가 다른 곳을 멈추지 않음 · T-10). 고객사마다 ① 「예약이 깨웠다」 기록 ② 오늘 몫 작업(계정마다 하나 — 21개)을 넣음(같은 예약이 두 번 와도 한 벌 · T-01) ③ 시간 예산 안에서 작업을 가져가 처리 |
| 응답 | 200 `{ requestId, tenants: [{ tenant: "a", ok: true, enqueued: 12, done: 11, waiting: 1 }, { tenant: "b", ok: false, error: "db_unavailable" }] }`                                                                                                                                  |
| 예약 | 하루 두 번 · UTC `0 21 * * *` · `0 9 * * *`(한국 06시 · 18시). 무료 플랜은 그 시 안 아무 때나 불리고, 실패해도 다시 부르지 않으며, 두 번 오거나 빠질 수 있습니다                                                                                                                    |

- **예약이 불렸다는 것과 수집이 끝났다는 것은 다릅니다.** 예약은 큐를 깨우는 계기이고 결과는 큐 상태로 판정합니다
- **큐는 스스로 돌지 않습니다.** 재시도 대기 작업은 다음 예약이나 「지금 수집」이 와야 돕니다

## 모의 수신함(먼저 순서 8 · 결정 8-4 ①)

데모는 실제 메일 · 메신저로 보내지 않습니다. 웹훅은 모의 서버의 수신함에 쌓고 화면에서 봅니다(웹훅 시험 서비스와 같은 꼴 — 주소를 아는 사람만 봄).

- 받기: `POST /mock/inbox/<키>` · 머리글 `Idempotency-Key`(필수) · 본문 JSON `{ kind, title, body, subject, created_at }` → 201(처음) · 200(같은 키 — 다시 쌓지 않음) · 키가 없거나 모르면 404 · 본문이 꼴과 다르면 400. 앱 쪽 보내기는 5초 타임아웃
- 보기: `GET /mock/inbox/<키>` — 받은 것 최근 50개(받은 시각 · 종류 · 제목 · 키)와 하나를 고르면 머리글 · 본문. 쿠키 · 세션을 쓰지 않습니다(모의 서버는 앱 밖이라는 경계 — M15)
- 보는 화면: `/mock-inbox/<키>[?id=]`(SC-8 — 받는 주소와 나눔 · 화면은 위 JSON을 HTTP로 읽음). 받는 주소를 브라우저로 그냥 열면 JSON입니다(8-H — Next proxy는 화면 안 이동 요청의 머리글을 넘기지 않아 한 주소에 겹칠 수 없었음)
- 키: `<고객사>-<난수 22자>`. SC-8에서 「모의 수신함 만들기」를 누르면 모의 서버 관리 주소 `POST /mock/_admin/inbox { tenant }`(사고 손잡이와 같은 `MOCK_ADMIN_KEY`)로 만들고 그 주소를 `webhook_endpoint.url`에 둡니다
- 앱은 수신함을 HTTP로만 부릅니다(`lib/mock` · `mock.` 표를 읽지 않음 — M15)

## 모의 채널 · 매체 계약

모든 모의 서버는 `MOCK_BASE_URL` 아래 `/mock/<곳>/…`에 있습니다(README N1). 고객사마다 브랜드마다 곳마다 모의 계정이 하나씩 있고(은행은 고객사에 하나 — 고객사당 21개: 판매 · 광고 12 · 정산서 8 · 은행 1), 연결 정보는 고객사 DB의 `source_credential`에 있습니다. 모의 서버는 받은 연결 정보로 어느 고객사의 어느 계정인지 정합니다.

**자격 증명 꼴**(결정 4-1)

- 클라이언트 ID는 `<고객사>-<브랜드>-<곳>`입니다(예: `a-b1-mall-p`). 모의 서버는 앞머리로 **어느 고객사 DB를 볼지만** 고르고, 그 DB의 `mock.account`에 있는 비밀 해시(SHA-256)로 확인합니다. 앞머리만 바꾼 자격 · 토큰은 그 DB에 해시가 없어 401입니다(T-23과 같은 생각)
- 모의 서버가 주는 토큰은 `<클라이언트 ID>.<난수>`이고 DB에는 해시만 둡니다. 만료 시각은 DB에 있습니다(결정 4-2 — 시험은 SQL로 앞당기고, 운영 코드에 시험용 뒷문을 두지 않음)
- 곳마다 쓰는 법: P 본문 `client_id` · `client_secret` · C `X-Api-Key: <클라이언트 ID>.<비밀>` · O `X-Mo-Key: <클라이언트 ID>`와 비밀로 서명 · L `{ login: <클라이언트 ID>, password: <비밀> }` · G 시드가 `source_credential.refresh_token`에 넣어 둔 첫 갱신 토큰 · M `Basic <클라이언트 ID:비밀>`
- 데이터는 (고객사, 브랜드, 곳, 날짜)를 씨앗으로 만든 값입니다(결정 4-3). 같은 기간은 몇 번 받아도 · 앱을 다시 띄워도 같고, 고객사가 다르면 다릅니다. 오늘을 넣어 60일치가 있고 오늘은 지금 시각까지만 나옵니다

### 한눈에

| 곳                | 종류   | 페이지 넘김                                                          | 인증                                                   | 금액 단위                               | 날짜 기준                                             | 수정 정보                          | 정렬 순서                                      | 새 건이 들어가는 자리                                                                                 |
| ----------------- | ------ | -------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------- | ----------------------------------------------------- | ---------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 모의몰 P `mall-p` | 매출   | 쪽 번호 `page` · `size`(50)                                          | OAuth 클라이언트 자격(접근 토큰 10분)                  | 원 정수 · 부가세 포함                   | 주문 시각 한국 시각(`+09:00`) · 기간은 한국 주문일    | **수정 버전** `rev`                | 주문 시각 내림차순 · 같으면 주문 번호 내림차순 | **맨 앞**(1쪽 첫 줄) — 수집 도중 새 건이 오면 뒤 쪽이 밀려 앞 쪽 끝 건이 다음 쪽에 다시 나옴          |
| 모의몰 C `mall-c` | 매출   | 불투명 커서 `cursor` → `next_cursor` · `limit`(100) · 커서 수명 60분 | API 키 머리글 `X-Api-Key`(만료 없음)                   | 소수 문자열 `"12000.00"`(원)            | UTC(`Z`) · 기간은 `[since, until)` UTC 시각           | **수정 시각** `updated_at`(밀리초) | 단조 증가 `id` 오름차순                        | **맨 끝** — 밀림 없음                                                                                 |
| 모의몰 O `mall-o` | 매출   | 오프셋 `offset` · `limit`(100) · `total`                             | HMAC 서명(시각 ±300초)                                 | 공급가 `supply` + 부가세 `vat`(원 정수) | **정산일만**(한국 날짜) · 주문 시각 없음              | **없음**                           | 정산일 오름차순 · 같으면 정산 번호 오름차순    | **정산일 안의 정렬 자리**(가운데에도 들어감). 취소된 정산은 목록에서 **빠짐** → 뒤 건이 앞으로 당겨짐 |
| 모의몰 L `mall-l` | 매출   | `Link` 머리글 `rel="next"` · `per_page`(100)                         | 로그인 세션 토큰(30분)                                 | 원 정수 `total_price` − 할인 `discount` | Unix 밀리초(UTC) · 기간이 아니라 `updated_since` 증분 | **수정 시각** `updated_ms`         | 수정 시각 오름차순 · 같으면 `id`               | **맨 끝** — 고쳐진 건도 끝으로 옮겨 감(앞서 받은 건이 다시 나옴)                                      |
| 매체 G `ad-g`     | 광고비 | 없음 — 하루치를 한 번에(`date`)                                      | OAuth 갱신 토큰(접근 5분 · 갱신 토큰은 쓸 때마다 바뀜) | 마이크로(1원 = 1,000,000) · 부가세 별도 | **UTC 날짜**(시간 단위 없음)                          | **없음**                           | 캠페인 ID                                      | 해당 날짜 응답 안 — 오늘은 `status: "partial"`(집계 중)                                               |
| 매체 M `ad-m`     | 광고비 | 페이지 토큰 `page_token` → `next_page_token` · 한 페이지(50)         | 베어러 토큰(24시간 · 클라이언트 ID · 비밀로 다시 발급) | 원 정수 · 부가세 포함                   | 한국 날짜                                             | **수정 버전** `version`(행마다)    | (날짜, 광고 ID) 오름차순                       | 해당 날짜 자리                                                                                        |

수정 정보 셋(버전 · 시각 · 없음)이 모두 두 곳씩 있습니다. [판 규칙](data-model.md#판-규칙)은 이 칸을 따라 갈립니다.

**상품 · 전환 매출 칸**(먼저 순서 7 — 결정 D-014 C4 · C9 · C13): 모의몰 P는 주문마다 상품 줄 여럿(`lines`) · 모의몰 C는 건마다 상품 하나 · **모의몰 O · L은 상품 칸을 주지 않습니다**(정산 · 증분 API — 통합 매출의 「상품 정보 없음」). 매체 G · M은 캠페인과 매체가 보고한 전환 매출을 줍니다. 칸을 더하면서 같은 건의 내용 해시가 바뀌므로 이미 받은 원본은 처음부터 다시 받습니다(결정 7-1 ① · 사람 단계 `pnpm supabase:recollect-all`). 상품 이름 · 코드는 지어낸 값입니다(`A1-03` · 「브랜드 A1 상품 03」 — 고객사 글자 · 브랜드 번호 · 상품 번호)

### 곳마다 재개 · 반영 기준(먼저 순서 6)

| 곳       | 페이지 커서(재개 지점)                                   | 마지막 수집 시각 | 고유 식별자           | 중복을 가리는 키           | 다시 받는 범위                 | 최종 반영 기준         |
| -------- | -------------------------------------------------------- | ---------------- | --------------------- | -------------------------- | ------------------------------ | ---------------------- |
| 모의몰 P | (기간, 쪽 번호) · **다시 가져가 이어 받을 때 k−1쪽부터** | 계정 `watermark` | `order_no`            | (계정, 외부 ID, 내용 해시) | 지난 7일                       | 판 규칙 1 `rev`        |
| 모의몰 C | `next_cursor`(만료 시 그 기간 처음부터)                  | 〃               | `id`                  | 〃                         | 지난 7일                       | 판 규칙 2 `updated_at` |
| 모의몰 O | `offset` · **다음 요청은 `offset + limit − 20`**         | 〃               | `settle_no`           | 〃                         | 지난 7일                       | 판 규칙 3 받은 시각    |
| 모의몰 L | 다음 `Link` 주소                                         | 〃               | `id`                  | 〃                         | 마지막 반영 `updated_ms` − 5분 | 판 규칙 2 `updated_ms` |
| 매체 G   | 날짜                                                     | 〃               | (`campaign_id`, 날짜) | 〃                         | 지난 7일                       | 판 규칙 3 받은 시각    |
| 매체 M   | `next_page_token`                                        | 〃               | (`ad_id`, 날짜)       | 〃                         | 지난 7일                       | 판 규칙 1 `version`    |

- 같은 실행 안에서 다음 쪽으로 넘길 때는 겹치지 않습니다(P). 겹침은 작업이 끊겼다가 **다시 가져가질 때**의 첫 요청에만 겁니다 — 그 첫 요청은 앞서 넣은 페이지와 같은 내용이므로 같은 페이지 중복 응답(F06)으로 보지 않습니다

### 곳마다 요청 · 응답

**모의몰 P**

- 토큰: `POST /mock/mall-p/oauth/token` 본문 `grant_type=client_credentials&client_id=…&client_secret=…` → `{ access_token, expires_in: 600 }`
- 목록: `GET /mock/mall-p/v1/orders?from=2026-12-12&to=2026-12-18&page=1&size=50` · `Authorization: Bearer …`
- 응답: `{ page, size, total, range_end: "2026-12-18", items: [{ order_no, ordered_at, amount, status, rev, lines: [{ sku, name, qty, amount }] }] }` — `lines`의 금액 합은 `amount`(먼저 순서 7 · C4)
- 끝: `items.length < size` 또는 `page * size >= total`
- 재개 지점: (기간, 쪽 번호). **이어 받을 때 앞 페이지 하나를 겹쳐 받습니다**(k쪽에서 끊겼으면 k−1쪽부터 · T-48)
- 취소는 목록에서 빠지지 않고 `status: "cancelled"` + `rev` 올림으로 옵니다(취소 건의 매출은 0원으로 반영)

**모의몰 C**

- 목록: `GET /mock/mall-c/api/sales?since=2026-12-11T15:00:00Z&until=2026-12-18T15:00:00Z&limit=100&cursor=…` · `X-Api-Key: …`
- 응답: `{ data: [{ id, sold_at, amount: "12000.00", updated_at, product_code, product_name, quantity }], next_cursor: "…" | null, coverage_until: "…Z" }` — 한 건에 상품 하나(먼저 순서 7 · C4)
- 끝: `next_cursor: null`
- 재개 지점: `next_cursor`. 커서가 만료되면(60분) 400 `{ error: "cursor_expired" }` → 그 기간을 처음부터(T-36)
- 기간은 한국 날짜 경계를 UTC로 바꿔 보냅니다(한국 12-12 00:00 = UTC 12-11 15:00)

**모의몰 O**

- 서명: `X-Mo-Key: <키>` · `X-Mo-Timestamp: <epoch 초>` · `X-Mo-Signature: hex(HMAC-SHA256(비밀, "<시각>\n<메서드>\n<경로>\n<쿼리>"))`. 시각이 ±300초 밖이면 401 `stale_timestamp`, 서명이 틀리면 401 `bad_signature`
- 목록: `GET /mock/mall-o/settlements?date_from=…&date_to=…&offset=0&limit=100`
- 응답: `{ total, offset, range_end, rows: [{ settle_no, settle_date, supply, vat }] }`
- 재개 지점: `offset`. **다음 요청의 오프셋은 `offset + limit − 20`**(20건 겹침). 겹친 건은 고유 키로 한 번만 남습니다(T-21)
- 한 기간을 받는 동안 첫 응답과 끝 응답의 `total`이 20보다 많이 줄면 `possible_gap`으로 기록하고 「확인 필요」에 올립니다(겹침으로 막지 못한 누락일 수 있음)

**모의몰 L**

- 로그인: `POST /mock/mall-l/v2/session` 본문 `{ login, password }` → `{ token, expires_at }`(30분)
- 목록: `GET /mock/mall-l/v2/orders?updated_since=<epoch ms>&per_page=100` · `Authorization: Bearer …`
- 응답 본문: `[{ id, created_ms, updated_ms, total_price, discount }]` · 머리글 `Link: <…&page_key=…>; rel="next"`
- 끝: `Link`에 `rel="next"`가 없음
- 재개 지점: 다음 `Link` 주소. 기간 단위가 아니라 **마지막으로 반영한 `updated_ms` − 5분**부터 받습니다. 처음 받을 때는 7일 전 한국 00:00부터
- 기간 다시 수집: 시작일 한국 00:00을 `updated_since`로 보내고 지금까지 수정된 건을 모두 받습니다. 이 API는 끝일로 자를 수 없으므로 끝일 뒤의 건도 함께 들어옵니다(판 규칙 · 고유 제약으로 중복 · 되돌림은 없음)
- 토큰 만료: 401 · `WWW-Authenticate: Bearer error="invalid_token"`

**매체 G**

- 토큰: `POST /mock/ad-g/oauth/token` 본문 `grant_type=refresh_token&refresh_token=…` → `{ access_token, expires_in: 300, refresh_token }`. **새 갱신 토큰을 주고 옛 것은 바로 무효**(T-37)
- 토큰 조회(먼저 순서 8 · RFC 7662): `POST /mock/ad-g/oauth/introspect` 머리글 `Authorization: Basic <클라이언트 ID:비밀>` · 본문 `token=<갱신 토큰>` → `{ active: true, client_id, token_type: "refresh_token" }` 또는 `{ active: false }`. 클라이언트 인증이 틀리면 401 `invalid_client`. **회전하지 않습니다** — 시험 연결(`testConnection`)이 저장된 갱신 토큰을 죽이지 않게
- 목록: `GET /mock/ad-g/reports/daily?date=2026-12-17`
- 응답: `{ date, status: "final" | "partial", rows: [{ campaign_id, cost_micros, impressions, clicks, conversions_value_micros }] }` — `conversions_value_micros`는 매체가 보고한 전환 매출(마이크로 · 부가세 따로 더하지 않음 · 먼저 순서 7 · C13)
- 재개 지점: 날짜. 하루치가 한 페이지입니다
- 금액: `cost_micros ÷ 1,000,000 × 1.1`(부가세 더함)을 줄마다 반올림(README N3)

**매체 M**

- 토큰: `POST /mock/ad-m/v1/token` · `Authorization: Basic <클라이언트 ID:비밀>` → `{ token, expires_at }`(24시간)
- 목록: `GET /mock/ad-m/v1/insights?start=…&end=…&page_token=…`
- 응답: `{ rows: [{ date, ad_id, campaign_id, spend, impressions, clicks, purchase_value, version }], next_page_token: "…" | null, range_end }` — `purchase_value`는 매체가 보고한 전환 매출(원 정수) · `campaign_id`는 광고가 속한 캠페인(먼저 순서 7 · C9 · C13)
- 한 페이지 50행 · 기간이 31일을 넘으면 `range_end`(시작일부터 31일째)까지만 줍니다
- 재개 지점: `next_page_token`

### 캠페인 예산(뒤 순서 12 · 매체 G · M)

에이전트가 승인 뒤 부르는 매체 API입니다. 인증은 수집과 같은 연결 정보 · 토큰(G 갱신 토큰 → 접근 토큰 · M 베어러 토큰)이고, 그 계정(고객사 · 브랜드)의 캠페인만 다룹니다. 다른 계정의 캠페인은 404 `campaign_not_found`(있는지 알리지 않음).

- 읽기: G `GET /mock/ad-g/campaigns/<캠페인>/budget` → `{ campaign_id, daily_budget_micros, updated_at }` · M `GET /mock/ad-m/v1/campaigns/<캠페인>/budget` → `{ campaign_id, daily_budget, updated_at }`(원)
- 바꾸기: G `POST /mock/ad-g/campaigns/<캠페인>/budget` 본문 `{ daily_budget_micros, expected_micros }` · M `POST /mock/ad-m/v1/campaigns/<캠페인>/budget` 본문 `{ daily_budget, expected }` · 둘 다 머리글 `Idempotency-Key`(필수 · 1-64자)
  - 응답 200 `{ campaign_id, previous, daily_budget(_micros), request_id, updated_at }`(G는 `previous_micros`)
  - `expected`가 지금 예산과 다르면 409 `budget_changed`(바꾸지 않음) · 범위 밖 422 `budget_out_of_range` · 사고 F14면 502 `budget_update_failed`
  - 같은 `Idempotency-Key`가 다시 오면 처음 응답(상태 · 본문)을 그대로 줍니다(다시 바꾸지 않음 · 사고도 다시 걸지 않음). 키가 같은데 본문이 다르면 422 `idempotency_mismatch`
- 처음 예산: (고객사, 브랜드, 곳, 캠페인)을 씨앗으로 정한 일 예산 — G 30만 – 80만 원 · M 60만 – 150만 원(1만 원 단위). 바꾼 값은 `mock.budget`에 남습니다
- 예산은 앞으로의 광고비를 막지 않습니다(결정 12-8 ① — 모의 광고비는 씨앗 데이터 그대로)

### 은행 · 정산서(뒤 순서 13)

입금 대조(REQ-49)의 재료입니다. 수집 큐 · 재개 · 판 규칙은 판매 · 광고 곳과 같고, 7단계 집계에는 들지 않습니다(통합 매출 숫자에 섞이지 않음 — 결정 D-047). 받는 기간은 판매 곳과 같은 규칙(예약 · 지금 수집 지난 7일 · 다시 받기 60일)이고, 정산서는 **발행일**(기간 끝 다음 날)로, 은행은 **거래일**(한국)로 고릅니다.

| 곳                  | 종류   | 계정                                                         | 인증 · 쪽 나눔 · 판 정보                                                                                   | 정산 주기 · 지급일 · 수수료율                                    |
| ------------------- | ------ | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 모의은행 K `bank-k` | 은행   | 고객사에 하나(브랜드 없음 · 클라이언트 ID `<고객사>-bank-k`) | Basic 인증(`client_id:secret`) · 거래 ID 커서 `after_id` · `limit`(200) · 판 정보 없음(거래는 바뀌지 않음) | —                                                                |
| 정산서 P `settle-p` | 정산서 | 브랜드 × 모의몰 P                                            | OAuth(`/mock/settle-p/oauth/token`) · `page` · `size`(50) · `rev`                                          | 날마다(그날 주문) · 정산일 +2영업일 · 5.5%                       |
| 정산서 C `settle-c` | 정산서 | 브랜드 × 모의몰 C                                            | API 키 `X-Api-Key` · 불투명 커서 · `limit`(100) · `updated_at`                                             | 주마다(월 – 일) · 다음 주 수요일 · 10.8%                         |
| 정산서 O `settle-o` | 정산서 | 브랜드 × 모의몰 O                                            | HMAC 서명(모의몰 O와 같은 머리글) · `offset` · `limit`(100) · 판 정보 없음                                 | 날마다(정산일) · +1영업일 · 12%                                  |
| 정산서 L `settle-l` | 정산서 | 브랜드 × 모의몰 L                                            | 세션 토큰(`/mock/settle-l/v2/session`) · `Link` rel=next · `per_page`(100) · `updated_ms`                  | 달 두 번(1 – 15일 → 그달 25일 · 16일 – 말일 → 다음 달 10일) · 8% |

- 주소: `GET /mock/settle-p/v1/statements?from=&to=&page=&size=`(발행일 · 내림차순) · `GET /mock/settle-c/api/statements?since=&until=&cursor=&limit=`(`updated_at` [since, until) 오름차순 · `{ data, next_cursor }`) · `GET /mock/settle-o/statements?date_from=&date_to=&offset=&limit=`(발행일 오름차순 · `{ total, offset, rows }`) · `GET /mock/settle-l/v2/statements?updated_since=&per_page=&page_key=`(배열 · 다음 쪽은 `Link`) · `GET /mock/bank-k/v1/transactions?from=&to=&after_id=&limit=`(`{ items, has_more }`)
- 정산서 한 장: `{ settle_id, period_from, period_to, issued_on, pay_date, gross(판매액 · 부가세 포함), fee(수수료 = round(판매액 × 수수료율)), deduction(기타 공제 — 씨앗으로 15%만 1천 – 5천 원), payout(= gross − fee − deduction), lines: [{ order_id, amount }], <판 정보> }` — 지급액이 셈과 다르면 응답 검사 실패(E24)
- 정산서 줄 = 그 판매 계정의 그 기간 주문의 **기본 금액**(정산 때 금액 — 취소 주문은 없음 · 뒤에 바뀐 주문 금액 · 끼어든 주문은 정산서에 들지 않음. 그래서 정산서 줄과 우리 지금 판이 다를 수 있음 — T-95)
- 지급일이 쉬는 날(토 · 일 · 한국 공휴일 — 데모 기간 고정 표 `lib/recon/bizday.mjs`)이면 다음 영업일. 정산서는 발행일 0시부터 보입니다
- 은행 거래 한 줄: `{ txn_id, posted_at(+09:00), amount(입금 양수 · 출금 음수), balance, counterparty(입금자 표기), memo(적요) }` — 기본 정산서마다 지급일 10:00 – 15:59에 지급액 한 줄 · 입금자 표기 `<곳 글자>정산 <판매자 번호>`(예: `P정산 S-B1`) · 적요는 정산서 P · C만 정산 번호(업계 대조 권고 — 대조가 표기보다 먼저 씀) · 그 밖에 정산과 무관한 거래(카드 대금 · 예금 이자 · 이체 출금 · 거래처 입금)가 날마다 0 – 3줄
- 은행 사고(F15 – F20)는 이미 보낸 거래를 바꾸지 않습니다(은행 거래는 바뀌지 않고, 수집기는 사라진 건을 지우지 않음). 대신 조정 정산서(정산서 P · 첫 브랜드 · 오늘 발행 · 주문 줄 없음 · 번호 `PA-<날짜>-<n>`)와 그 입금을 사고 꼴로 새로 만듭니다 — 다음 정산서 P 수집 · 은행 수집에서 보임

### 일부 구간 응답의 신호

기간으로 받는 네 곳(P · C · O · M)은 응답에 **실제로 덮은 끝**(`range_end` · `coverage_until`)을 싣습니다. 요청한 끝보다 앞이면 받은 것은 반영하고, 커서를 `(덮은 끝 다음 ~ 요청한 끝)`으로 바꿔 나머지만 다시 받습니다(T-32). 신호 없이 조용히 덜 주는 응답은 알아챌 수 없습니다 — [예외 처리 기준의 한계](exceptions.md#알아챌-수-없는-것)에 적었습니다.

### 오류 꼴

모든 거절의 본문은 `{ "error": "<코드>" }`입니다(모의몰 L의 토큰 거절은 머리글도 함께).

| 상태 | 코드                     | 언제                                                                                            |
| ---- | ------------------------ | ----------------------------------------------------------------------------------------------- |
| 400  | `invalid_request`        | 칸이 없거나 꼴이 틀림(날짜 · 기간 거꾸로 · 페이지 값 · 토큰 꼴)                                 |
| 400  | `unsupported_grant_type` | P · G 토큰 요청의 `grant_type`이 다름                                                           |
| 400  | `invalid_cursor`         | C 커서가 없거나 다른 계정의 것                                                                  |
| 400  | `cursor_expired`         | C 커서가 60분을 넘음                                                                            |
| 401  | `invalid_client`         | P · M 클라이언트 ID · 비밀이 틀림                                                               |
| 401  | `invalid_api_key`        | C API 키가 틀림                                                                                 |
| 401  | `stale_timestamp`        | O 서명 시각이 ±300초 밖                                                                         |
| 401  | `bad_signature`          | O 키 · 서명이 틀림                                                                              |
| 401  | `invalid_credentials`    | L 로그인이 틀림                                                                                 |
| 401  | `invalid_grant`          | G 갱신 토큰이 없거나 이미 씀                                                                    |
| 401  | `invalid_token`          | 접근 토큰이 없거나 모름 · L은 만료도 이 코드와 `WWW-Authenticate: Bearer error="invalid_token"` |
| 401  | `token_expired`          | P · G · M 접근 토큰 만료                                                                        |
| 429  | `rate_limited`           | 사고 F02 · `Retry-After` 머리글                                                                 |
| 500  | `internal_error`         | 사고 F03                                                                                        |
| 503  | `unavailable`            | 그 밖의 처리 오류(고객사 DB에 닿지 못함 등 · 로그에는 오류 코드만)                              |
| 404  | `not_found`              | 없는 주소                                                                                       |
| 404  | `campaign_not_found`     | G · M 예산: 그 계정에 없는 캠페인(다른 고객사 · 다른 브랜드의 캠페인도 이 코드)                 |
| 409  | `budget_changed`         | G · M 예산 바꾸기: `expected`가 지금 예산과 다름(제안 뒤 바뀜)                                  |
| 422  | `budget_out_of_range`    | G · M 예산 바꾸기: 1만 원 미만 · 1억 원 초과 · 1만 원 단위가 아님                               |
| 502  | `budget_update_failed`   | 사고 F14                                                                                        |

## 사고 손잡이

모의 서버 관리 주소(앱 서버만 부름): 화면의 `setFault`가 세션의 고객사를 붙여 부릅니다 — 브라우저는 이 주소를 직접 부르지 않습니다.

- 인증: `Authorization: Bearer <MOCK_ADMIN_KEY>`(16자 이상 · 상수 시간 비교). 서버에 키가 없거나 머리글이 다르면 401 `unauthorized`. CORS 허용 머리글을 내지 않습니다
- 켜고 끄기: `POST /mock/_admin/faults` 본문 `{ tenant, source, fault, on, param? }` → 200 `{ faults: [{ source, fault, id, param, on, remaining, fired, expires_at }] }`(그 고객사의 스위치 모두). 모르는 고객사 · 곳 · 사고 · 매개변수는 400 `invalid_request`, 그 곳에 없는 사고는 400 `unsupported_fault`
- 목록: `GET /mock/_admin/faults?tenant=a` → 200 `{ faults: [...] }`(그 고객사에 켠 적 있는 스위치 모두)
- 비밀 다시 만들기(먼저 순서 8-G · 협업 J-26): `POST /mock/_admin/credentials` 본문 `{ tenant, clientId }` → 200 `{ clientId, secret }`(새 비밀 — 앞 비밀은 바로 못 씀 · 모의몰 O는 HMAC 비밀도 같이) · 모르는 계정 404 `not_found` · 꼴이 틀리면 400 `invalid_request`
- 상태는 고객사 DB의 `mock.fault`에 둡니다 — 앱을 여러 개 띄워도 같은 스위치를 봅니다

| 사고                             | 코드               | 어느 곳              | 횟수                 | 모의 서버가 하는 일                                                                                                                                                                                                                                                            |
| -------------------------------- | ------------------ | -------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F01 인증 만료                    | `expire_token`     | P · L · G · M        | 1번                  | 다음 요청에 401 만료(그 토큰을 강제로 끝냄)                                                                                                                                                                                                                                    |
| F02 호출 제한                    | `rate_limit`       | 모두                 | 3번                  | 다음 요청 3번에 429 · `Retry-After: 2`(짧음) — 매개변수 `long`이면 `Retry-After: 600`                                                                                                                                                                                          |
| F03 페이지 중간 실패             | `fail_page`        | 모두                 | 1번 · `sticky`면 3번 | 첫 페이지가 아닌 요청에 500 — 매개변수 `sticky`면 세 번 연속(요청 안 재시도를 다 써서 재시도 대기로 감). 하루치가 한 페이지인 G는 켠 뒤 두 번째 요청                                                                                                                           |
| F04 일부 구간만 응답             | `partial_range`    | P · C · O · M        | 1번                  | 다음에 오는 기간 하나의 덮은 끝을 가운데로 줄임. 그 기간의 페이지는 모두 같은 덮은 끝이고, 다른 기간이 오면 풀림                                                                                                                                                               |
| F05 타임아웃                     | `slow`             | 모두                 | 1번 · `sticky`면 3번 | 다음 요청 하나의 응답을 15초 늦춤(우리 타임아웃 10초) — 매개변수 `sticky`면 세 번 연속                                                                                                                                                                                         |
| F06 같은 페이지 중복 응답        | `repeat_page`      | P · C · O · L · M    | 1번                  | 두 번째 페이지 이후 요청에 첫 페이지 내용을 줌(다음 위치는 그대로라 다시 부르면 진짜 다음 페이지)                                                                                                                                                                              |
| F07 며칠 뒤 바뀌는 정산          | `revise_amounts`   | 모두                 | 1번                  | 다음 요청 때 그 곳의 계정마다 지난 2-5일 건 3개의 금액을 5-20% 바꿈(수정 정보가 있는 곳은 판 정보도 올림 · L은 수정 시각이 지금이라 끝으로 옮겨 감). 바뀜은 남음                                                                                                               |
| F08 옛 응답 늦게 도착            | `stale_read`       | P · C · L · M        | 1번                  | 고쳐진 건이 **실제로 들어 있는** 응답 하나에서 그 건들을 고치기 전 판으로 줌(옛 판 건이 없는 페이지는 횟수를 쓰지 않음)                                                                                                                                                        |
| F09 경계 밀림 — 끼어듦           | `shift_insert`     | P                    | 1번                  | 첫 페이지를 준 뒤 새 주문 5건(`yymmdd-9xxx`)을 맨 앞에 넣음 → 겹치지 않고 넘기면 중복 5건                                                                                                                                                                                      |
| F10 경계 밀림 — 빠짐 · 자리 옮김 | `shift_remove`     | O                    | 1번                  | 첫 페이지를 준 뒤 그 페이지 11번째 자리부터 정산 5건(매개변수 `many`면 30건 · 매개변수 `edge`면 겹침과 같은 20건 · 매개변수 `over`면 21건)을 취소해 목록에서 뺌 → 겹침 20으로 20건까지는 막고 21건부터는 못 막음(`total`이 20보다 많이 줆)                                     |
| F11 수정 버전 같은데 내용 다름   | `same_rev_diff`    | P · M                | 1번                  | 다음 응답의 첫 건을 판 정보는 그대로 두고 금액만 바꿔 줌(남기지 않음)                                                                                                                                                                                                          |
| F12 수정 시각 같은데 내용 다름   | `same_time_diff`   | C · L                | 1번                  | 다음 응답의 첫 건을 수정 시각은 그대로 두고 금액만 바꿔 줌(남기지 않음)                                                                                                                                                                                                        |
| F13 광고비 급증                  | `ad_spike`         | G · M                | 1번                  | 다음 요청 때 그 곳의 계정마다 캠페인 하나(캠페인 ID 순 첫째)의 어제 광고비를 앞 7일 평균의 3배로 바꿈(바뀜으로 남음 · M은 판 정보도 올림) — 그 뒤 수집이 받으면 급증 기준에 걸림                                                                                               |
| F15 입금 빠뜨림                  | `deposit_drop`     | 은행 K               | 1번                  | 다음 요청 때 조정 정산서 하나(지급 예정일 4영업일 전)를 만들고 입금은 만들지 않음 — 입금 없음                                                                                                                                                                                  |
| F16 입금 금액 다르게             | `deposit_short`    | 은행 K               | 1번                  | 다음 요청 때 조정 정산서(예정일 1영업일 전)와 지급액보다 0.5 – 3%(1천 원 단위) 적은 입금 — 금액 다름                                                                                                                                                                           |
| F17 묶어서 보냄                  | `deposit_batch`    | 은행 K               | 1번                  | 다음 요청 때 조정 정산서 둘(예정일 2 · 1영업일 전)과 두 지급액 합 한 줄(1영업일 전) — 묶음 맞음                                                                                                                                                                                |
| F18 늦게 보냄                    | `deposit_late`     | 은행 K               | 1번                  | 다음 요청 때 조정 정산서(예정일 5영업일 전)와 오늘 입금 — 늦은 입금                                                                                                                                                                                                            |
| F19 두 번 보냄                   | `deposit_double`   | 은행 K               | 1번                  | 다음 요청 때 조정 정산서(예정일 1영업일 전)와 같은 날 · 같은 금액 · 같은 표기 입금 두 줄 — 중복 입금                                                                                                                                                                           |
| F20 입금자 표기 바꿈             | `deposit_relabel`  | 은행 K               | 1번                  | 다음 요청 때 조정 정산서(예정일 4영업일 전)와 금액은 맞고 표기가 곳 꼴이 아닌 입금 — 그 정산서는 입금 없음 · 입금은 대조 밖(사람이 이어 붙임)                                                                                                                                  |
| F21 정산서 정정                  | `statement_revise` | 정산서 P · C · O · L | 1번                  | 다음 요청 때 그 곳의 계정마다 지급 예정일이 오늘 전인 정산서 가운데 가장 최근 것(발행일로 받는 P · O는 지난 7일 발행만)의 공제를 판매액의 1 – 5%(100원 단위) 늘려 지급액을 줄이고 판 정보를 올림(O는 같은 번호 새 내용 · 고를 것이 없는 계정은 건너뜀) — 받은 입금과 금액 다름 |
| F14 예산 바꾸기 실패             | `budget_fail`      | G · M                | 1번                  | 다음 예산 바꾸기 요청에 502 `budget_update_failed` · 예산은 그대로                                                                                                                                                                                                             |

- 스위치는 (고객사, 곳, 사고) 단위이고 켠 뒤 30분이 지나면 자동으로 꺼집니다(README N5)
- 「횟수」를 다 쓰면 스스로 꺼집니다. 여러 요청이 동시에 와도 한 번은 한 요청만 씁니다(DB에서 한 문장으로 줄임)
