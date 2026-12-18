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
- 세션 쿠키 `__Host-sid`: `HttpOnly` · `Secure` · `SameSite=Lax` · `Path=/` · `Max-Age=43200`
- 거절은 데이터 · 작업을 하나도 바꾸지 않습니다
- 다른 고객사의 작업 ID처럼 **내 DB에 없는 것**은 「없음」(404 `NOT_FOUND`)으로 답합니다. 남의 것인지 알리지 않습니다(T-23)
- 응답과 서버 로그에 요청 ID(`x-request-id` — 없으면 서버가 만듦)를 답니다

## 로그인 · 로그아웃

`POST /api/session` — 데모 계정으로 로그인(REQ-12)

| 칸   | 값                                                                                                                                                      |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 본문 | `application/x-www-form-urlencoded` · `account=demo-a` 또는 `account=demo-b` · `next=/collect`(돌아올 주소 · 앱 안 경로만)                              |
| 처리 | 계정이 정하는 고객사의 DB에 세션 행을 만든다. 토큰은 암호용 난수 32바이트, DB에는 SHA-256 해시만 둔다. **로그인할 때마다 새 토큰**(세션 고정 공격 막기) |
| 성공 | 303 → `next`(없으면 `/`) · `Set-Cookie: __Host-sid=<고객사 표시>.<토큰>`                                                                                |
| 거절 | 없는 계정 400 `INVALID` · Origin 403 `ORIGIN_REJECTED`                                                                                                  |

- 쿠키의 고객사 표시는 **어느 DB를 볼지에만** 씁니다. 그 DB에 토큰 해시가 없으면 거절합니다 — 표시를 바꿔도 남의 DB에서 통과하지 못합니다
- 세션 수명은 로그인부터 12시간(쓸 때마다 늘리지 않음)

`POST /api/session/logout` — 이 세션만 없앱니다(체험 계정은 여럿이 씀)

| 성공 | 303 → `/login` · 세션 행에 `revoked_at` · 쿠키 지움 |
| ---- | --------------------------------------------------- |
| 거절 | Origin 403 · 세션 없음이면 그냥 303(이미 나간 상태) |

## Server Actions

모두 `app/collect/actions.ts`. 입력에 고객사가 없습니다. 돌려주는 꼴:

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
      message: string
      requestId: string
    }
```

| 액션                    | 입력                                                                                        | 성공 `data`                                                                                                                    | 거절                                                     | 요구 · 시험          |
| ----------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | -------------------- |
| `collectNow()`          | 없음                                                                                        | `{ triggerId, jobIds: string[], alreadyRunning: boolean }` — 돌고 있는 작업이 있으면 그 실행을 돌려주고 `alreadyRunning: true` | 공통                                                     | REQ-02 · T-13 · T-39 |
| `recollectRange(input)` | `{ from: "YYYY-MM-DD", to: "YYYY-MM-DD", sources: SourceCode[] \| "all", brand?: BrandId }` | `{ triggerId, jobIds }`                                                                                                        | `INVALID`: from > to · 31일 초과 · 미래 날짜 · 모르는 곳 | REQ-09 · T-40        |
| `rerunJob(input)`       | `{ jobId }`                                                                                 | `{ jobId }` — 재시도 횟수 0 · 커서 그대로 · 상태 대기                                                                          | `NOT_FOUND`(내 DB에 없음) · `CONFLICT`(끝내 실패가 아님) | REQ-09 · T-42        |
| `setFault(input)`       | `{ source: SourceCode, fault: FaultCode, on: boolean }`                                     | `{ until: string \| null }` — 켜면 30분 뒤 시각                                                                                | `INVALID`(그 곳에 없는 사고)                             | REQ-10 · T-43        |
| `clearFaults()`         | 없음                                                                                        | `{ cleared: number }`                                                                                                          | 공통                                                     | REQ-10               |

- 「지금 수집」 · 기간 다시 수집 · 다시 돌리기는 작업을 넣고 바로 응답한 뒤, 같은 함수 실행 안에서 `after()`로 처리합니다(README N2). 처리 규칙은 예약 실행과 같습니다
- 화면은 진행을 서버 컴포넌트로 다시 읽습니다(3초 간격). 조회도 매번 세션 확인을 거칩니다

## 예약 실행 주소

`GET` 또는 `POST /api/cron/collect`(README N6) — REQ-01 · REQ-13 · REQ-14

| 칸   | 값                                                                                                                                                                                                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 확인 | `Authorization: Bearer <CRON_SECRET>`를 상수 시간 비교. 머리글이 없거나 다르면 401 · 서버에 `CRON_SECRET`이 없으면 500 `CONFIG`(둘 다 작업 0건 · T-12)                                                                                                             |
| 처리 | `TENANTS` 목록의 고객사를 **동시에** 돌되 고객사마다 따로 실패를 받는다(한 곳의 DB 오류가 다른 곳을 멈추지 않음 · T-10). 고객사마다 ① 「예약이 깨웠다」 기록 ② 오늘 몫 작업 12개를 넣음(같은 예약이 두 번 와도 한 벌 · T-01) ③ 시간 예산 안에서 작업을 가져가 처리 |
| 응답 | 200 `{ requestId, tenants: [{ tenant: "a", ok: true, enqueued: 12, done: 11, waiting: 1 }, { tenant: "b", ok: false, error: "db_unavailable" }] }`                                                                                                                 |
| 예약 | 하루 두 번 · UTC `0 21 * * *` · `0 9 * * *`(한국 06시 · 18시). 무료 플랜은 그 시 안 아무 때나 불리고, 실패해도 다시 부르지 않으며, 두 번 오거나 빠질 수 있습니다                                                                                                   |

- **예약이 불렸다는 것과 수집이 끝났다는 것은 다릅니다.** 예약은 큐를 깨우는 계기이고 결과는 큐 상태로 판정합니다
- **큐는 스스로 돌지 않습니다.** 재시도 대기 작업은 다음 예약이나 「지금 수집」이 와야 돕니다

## 모의 채널 · 매체 계약

모든 모의 서버는 `MOCK_BASE_URL` 아래 `/mock/<곳>/…`에 있습니다(README N1). 고객사마다 브랜드마다 곳마다 모의 계정이 하나씩 있고(고객사당 12개), 연결 정보는 고객사 DB의 `source_credential`에 있습니다. 모의 서버는 받은 연결 정보로 어느 고객사의 어느 계정인지 정합니다.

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

### 곳마다 요청 · 응답

**모의몰 P**

- 토큰: `POST /mock/mall-p/oauth/token` 본문 `grant_type=client_credentials&client_id=…&client_secret=…` → `{ access_token, expires_in: 600 }`
- 목록: `GET /mock/mall-p/v1/orders?from=2026-12-12&to=2026-12-18&page=1&size=50` · `Authorization: Bearer …`
- 응답: `{ page, size, total, range_end: "2026-12-18", items: [{ order_no, ordered_at, amount, status, rev }] }`
- 끝: `items.length < size` 또는 `page * size >= total`
- 재개 지점: (기간, 쪽 번호). **이어 받을 때 앞 페이지 하나를 겹쳐 받습니다**(k쪽에서 끊겼으면 k−1쪽부터 · T-48)
- 취소는 목록에서 빠지지 않고 `status: "cancelled"` + `rev` 올림으로 옵니다(취소 건의 매출은 0원으로 반영)

**모의몰 C**

- 목록: `GET /mock/mall-c/api/sales?since=2026-12-11T15:00:00Z&until=2026-12-18T15:00:00Z&limit=100&cursor=…` · `X-Api-Key: …`
- 응답: `{ data: [{ id, sold_at, amount: "12000.00", updated_at }], next_cursor: "…" | null, coverage_until: "…Z" }`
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
- 목록: `GET /mock/ad-g/reports/daily?date=2026-12-17`
- 응답: `{ date, status: "final" | "partial", rows: [{ campaign_id, cost_micros, impressions, clicks }] }`
- 재개 지점: 날짜. 하루치가 한 페이지입니다
- 금액: `cost_micros ÷ 1,000,000 × 1.1`(부가세 더함)을 줄마다 반올림(README N3)

**매체 M**

- 토큰: `POST /mock/ad-m/v1/token` · `Authorization: Basic <클라이언트 ID:비밀>` → `{ token, expires_at }`(24시간)
- 목록: `GET /mock/ad-m/v1/insights?start=…&end=…&page_token=…`
- 응답: `{ rows: [{ date, ad_id, spend, impressions, clicks, version }], next_page_token: "…" | null, range_end }`
- 한 페이지 50행 · 기간이 31일을 넘으면 `range_end`(시작일부터 31일째)까지만 줍니다
- 재개 지점: `next_page_token`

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

## 사고 손잡이

모의 서버 관리 주소(앱 서버만 부름): 화면의 `setFault`가 세션의 고객사를 붙여 부릅니다 — 브라우저는 이 주소를 직접 부르지 않습니다.

- 인증: `Authorization: Bearer <MOCK_ADMIN_KEY>`(16자 이상 · 상수 시간 비교). 서버에 키가 없거나 머리글이 다르면 401 `unauthorized`. CORS 허용 머리글을 내지 않습니다
- 켜고 끄기: `POST /mock/_admin/faults` 본문 `{ tenant, source, fault, on, param? }` → 200 `{ faults: [{ source, fault, id, param, on, remaining, fired, expires_at }] }`(그 고객사의 스위치 모두). 모르는 고객사 · 곳 · 사고 · 매개변수는 400 `invalid_request`, 그 곳에 없는 사고는 400 `unsupported_fault`
- 목록: `GET /mock/_admin/faults?tenant=a` → 200 `{ faults: [...] }`(그 고객사에 켠 적 있는 스위치 모두)
- 상태는 고객사 DB의 `mock.fault`에 둡니다 — 앱을 여러 개 띄워도 같은 스위치를 봅니다

| 사고                             | 코드             | 어느 곳           | 횟수                 | 모의 서버가 하는 일                                                                                                                                                 |
| -------------------------------- | ---------------- | ----------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F01 인증 만료                    | `expire_token`   | P · L · G · M     | 1번                  | 다음 요청에 401 만료(그 토큰을 강제로 끝냄)                                                                                                                         |
| F02 호출 제한                    | `rate_limit`     | 모두              | 3번                  | 다음 요청 3번에 429 · `Retry-After: 2`(짧음) — 매개변수 `long`이면 `Retry-After: 600`                                                                               |
| F03 페이지 중간 실패             | `fail_page`      | 모두              | 1번 · `sticky`면 3번 | 첫 페이지가 아닌 요청에 500 — 매개변수 `sticky`면 세 번 연속(요청 안 재시도를 다 써서 재시도 대기로 감). 하루치가 한 페이지인 G는 켠 뒤 두 번째 요청                |
| F04 일부 구간만 응답             | `partial_range`  | P · C · O · M     | 1번                  | 다음에 오는 기간 하나의 덮은 끝을 가운데로 줄임. 그 기간의 페이지는 모두 같은 덮은 끝이고, 다른 기간이 오면 풀림                                                    |
| F05 타임아웃                     | `slow`           | 모두              | 1번 · `sticky`면 3번 | 다음 요청 하나의 응답을 15초 늦춤(우리 타임아웃 10초) — 매개변수 `sticky`면 세 번 연속                                                                              |
| F06 같은 페이지 중복 응답        | `repeat_page`    | P · C · O · L · M | 1번                  | 두 번째 페이지 이후 요청에 첫 페이지 내용을 줌(다음 위치는 그대로라 다시 부르면 진짜 다음 페이지)                                                                   |
| F07 며칠 뒤 바뀌는 정산          | `revise_amounts` | 모두              | 1번                  | 다음 요청 때 그 곳의 계정마다 지난 2-5일 건 3개의 금액을 5-20% 바꿈(수정 정보가 있는 곳은 판 정보도 올림 · L은 수정 시각이 지금이라 끝으로 옮겨 감). 바뀜은 남음    |
| F08 옛 응답 늦게 도착            | `stale_read`     | P · C · L · M     | 1번                  | 고쳐진 건이 **실제로 들어 있는** 응답 하나에서 그 건들을 고치기 전 판으로 줌(옛 판 건이 없는 페이지는 횟수를 쓰지 않음)                                             |
| F09 경계 밀림 — 끼어듦           | `shift_insert`   | P                 | 1번                  | 첫 페이지를 준 뒤 새 주문 5건(`yymmdd-9xxx`)을 맨 앞에 넣음 → 겹치지 않고 넘기면 중복 5건                                                                           |
| F10 경계 밀림 — 빠짐 · 자리 옮김 | `shift_remove`   | O                 | 1번                  | 첫 페이지를 준 뒤 그 페이지 11번째 자리부터 정산 5건(매개변수 `many`면 30건)을 취소해 목록에서 뺌 → 겹침 20으로 5건은 막고 30건은 못 막음(`total`이 20보다 많이 줆) |
| F11 수정 버전 같은데 내용 다름   | `same_rev_diff`  | P · M             | 1번                  | 다음 응답의 첫 건을 판 정보는 그대로 두고 금액만 바꿔 줌(남기지 않음)                                                                                               |
| F12 수정 시각 같은데 내용 다름   | `same_time_diff` | C · L             | 1번                  | 다음 응답의 첫 건을 수정 시각은 그대로 두고 금액만 바꿔 줌(남기지 않음)                                                                                             |

- 스위치는 (고객사, 곳, 사고) 단위이고 켠 뒤 30분이 지나면 저절로 꺼집니다(README N5)
- 「횟수」를 다 쓰면 스스로 꺼집니다. 여러 요청이 동시에 와도 한 번은 한 요청만 씁니다(DB에서 한 문장으로 줄임)
