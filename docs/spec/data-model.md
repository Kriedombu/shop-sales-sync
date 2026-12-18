# 데이터 모델

요구: [README](README.md#요구-id). PostgreSQL + Prisma 6(`prisma@6.19.3`). 잠금 · 판 규칙 · 집계처럼 SQL이 뜻을 정하는 곳은 원시 SQL로 쓰고 이 문서에 그 SQL의 뜻을 적습니다.

## 고객사마다 DB 하나

| 고객사 | 운영 DB                                                          | 로컬 · CI                      |
| ------ | ---------------------------------------------------------------- | ------------------------------ |
| A      | Supabase 프로젝트 A(데모 계정)                                   | Docker PostgreSQL의 DB `sss_a` |
| B      | Supabase 프로젝트 B(**다른 계정** — 스키마 분리로 대신하지 않음) | 같은 서버의 DB `sss_b`         |

- 아래의 표는 **고객사 DB마다 한 벌씩** 있습니다. 가운데 DB는 없습니다 — 큐 · 원본 · 집계 · 수집 로그 · 세션 · 모의 서버 상태가 모두 그 고객사 DB 안에 있습니다(REQ-11)
- 작업 큐도 고객사 DB 안에 있으므로, 받은 데이터를 넣는 일과 큐의 진행을 적는 일이 **한 트랜잭션**입니다
- 고객사 A의 연결 정보로는 B의 DB에 닿지 못합니다 — 프로젝트 · 계정 · 비밀번호가 모두 다릅니다(T-28)

### 연결 구성

| 쓰임         | 연결                     | 설정                                                                                                                           |
| ------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| 앱 실행 중   | 트랜잭션 모드 풀러(6543) | `DATABASE_URL_A=postgresql://postgres.<프로젝트>:<비밀번호>@<HOST>:6543/postgres?pgbouncer=true&connection_limit=1`            |
| 마이그레이션 | 세션 모드 풀러(5432)     | `DIRECT_URL_A=postgresql://postgres.<프로젝트>:<비밀번호>@<HOST>:5432/postgres` — 직접 연결은 IPv6 전용이라 기본으로 두지 않음 |

- 고객사 목록: `TENANTS=a,b`. 고객사마다 `DATABASE_URL_<X>` · `DIRECT_URL_<X>`. 시작할 때 하나라도 비면 멈춥니다
- `PrismaClient`는 요청마다 만들지 않습니다. 고객사마다 하나를 모듈 범위 `Map`(개발 중 다시 불러오기에 대비해 `globalThis`)에 두고, 함수 인스턴스가 사는 동안 다시 씁니다
- 인터랙티브 트랜잭션은 `timeout: 15000` · `maxWait: 5000`을 적고, 잠금 기다림은 `SET LOCAL lock_timeout = '5s'`로 끊습니다. `timeout`은 클라이언트 쪽 한도라 작업자 프로세스가 멈추면(무한 대기 · `SIGSTOP`) 아무도 트랜잭션을 끝내지 못합니다 — 그래서 DB 쪽 한도도 겁니다: `SET LOCAL idle_in_transaction_session_timeout = '15s'` · PostgreSQL 17 이상이면 `SET LOCAL transaction_timeout = '20s'`. 넘기면 PostgreSQL이 그 세션을 끊어 잠금을 풉니다(25P03 · 25P04 · T-06)
- **세션 단위 권고 잠금은 쓰지 않습니다**(트랜잭션 풀러에서 지켜지지 않음). 큐 잠금은 행 잠금만 씁니다
- 마이그레이션은 고객사 DB마다 따로 적용하고, 결과에 「어느 고객사의 어느 프로젝트」인지 적습니다

## 표

칸 이름은 SQL 기준(snake_case)입니다. `id`는 따로 적지 않으면 `uuid` 기본 키입니다.

### 사람 · 세션

| 표                | 칸                                                                                   | 제약 · 인덱스                           |
| ----------------- | ------------------------------------------------------------------------------------ | --------------------------------------- |
| `operator` 담당자 | `id text`(예 `demo-a`) · `display_name`                                              | 기본 키                                 |
| `session` 세션    | `token_hash bytea` · `operator_id` · `created_at` · `expires_at` · `revoked_at null` | `token_hash` 고유 · `expires_at` 인덱스 |

### 브랜드 · 곳 · 계정

| 표                            | 칸                                                                                                                                                                                | 제약 · 인덱스                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `brand`                       | `id text`(`b1` · `b2`) · `name`                                                                                                                                                   | 기본 키                          |
| `source` 곳                   | `code text`(`mall-p` …) · `kind`(`sales` · `ad`) · `revision_mode`(`version` · `time` · `none`) · `display_name`                                                                  | 기본 키                          |
| `source_account` 계정         | `brand_id` · `source_code` · `watermark jsonb`(마지막 성공 정보: 마지막 성공 시각 · 마지막으로 받은 기간 끝 · 수정 시각 증분 채널의 `updated_ms`)                                 | (`brand_id`, `source_code`) 고유 |
| `source_credential` 연결 정보 | `account_id` · `client_id` · `secret` · `access_token null` · `access_expires_at null` · `refresh_token null` · `refresh_lock_by null` · `refresh_lock_until null` · `updated_at` | `account_id` 기본 키             |

- 연결 정보는 모의 서버용으로 시드가 무작위로 만듭니다. 실제 연동이라면 값을 암호화해 둬야 합니다 — 이 데모의 범위 밖이라 README에 적습니다
- 갱신 토큰이 쓸 때마다 바뀌는 곳(매체 G)은 짧은 트랜잭션(`source_credential` 행 잠금)에서 **갱신 임대**(`refresh_lock_by` · `refresh_lock_until` 90초)를 잡고, 갱신 HTTP는 **트랜잭션 밖에서** 부르며, 저장은 「쓴 갱신 토큰이 그대로일 때만」 바꾸는 조건 쓰기로 합니다. 두 실행이 동시에 갱신하려 하면 뒤 실행은 임대를 보고 기다린 뒤 **앞 실행이 받아 둔 새 토큰을 그대로 씁니다**(T-37). 트랜잭션 안에서 HTTP를 부르지 않는 까닭: 고객사마다 연결이 하나라(`connection_limit=1`) 연결을 쥔 채 네트워크를 기다리면 같은 인스턴스의 다른 DB 일이 모두 막힙니다(결정 D-013 · 정적 검사)

### 큐 · 실행 기록

| 표                            | 칸                                                                                                                                                                                                                                                                                                                                                                               | 제약 · 인덱스                                                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `trigger_log` 「깨웠다」 기록 | `request_id` · `kind`(`cron` · `manual` · `recollect` · `rerun`) · `received_at` · `schedule_header null` · `operator_id null` · `enqueued int` · `outcome`(`ok` · `error`) · `error_type null`                                                                                                                                                                                  | `request_id` 고유                                                                                                    |
| `collect_job` 작업            | `account_id` · `trigger_id` · `kind` · `dedupe_key text` · `window_from` · `window_to` · `status` · `lease_no int`(0부터) · `lease_until null` · `leased_by null` · `attempts int` · `next_run_at` · `cursor jsonb` · `pages_done` · `fetched` · `inserted` · `deduped` · `stale` · `conflicts` · `last_error_type null` · `created_at` · `started_at null` · `finished_at null` | `dedupe_key` 고유 · (`status`, `next_run_at`) 인덱스 · `account_id`에 「돌고 있는 지금 수집은 하나」 부분 고유(아래) |
| `job_event` 사건(추적 칸)     | `id bigserial` · `occurred_at` · `request_id` · `tenant` · `job_id` · `lease_no` · `type` · `error_type null` · `attempts` · `detail jsonb`(커서 앞뒤 · 건수) · `recovered_at null`                                                                                                                                                                                              | (`job_id`, `occurred_at`) 인덱스                                                                                     |

- `status`: `queued`(대기) · `running`(실행 중) · `retry_wait`(재시도 대기) · `done`(끝) · `failed_final`(끝내 실패)
- `dedupe_key`
  - 예약: `cron:<한국 날짜>:<06 또는 18>:<계정>` — 같은 예약이 두 번 와도 작업 한 벌(T-01)
  - 지금 수집: `manual:<요청 ID>:<계정>` — 그리고 부분 고유 인덱스 `UNIQUE (account_id) WHERE kind = 'manual' AND status IN ('queued','running','retry_wait')`로 돌고 있는 지금 수집을 계정마다 하나로(T-39)
  - 기간 다시 수집: `recollect:<요청 ID>:<계정>`
- `job_event.type`: `claimed` · `page_done` · `yielded`(시간 예산이 끝나 내려놓음) · `retry_scheduled` · `lease_expired` · `stale_write_rejected` · `done` · `failed_final` · `recovered` · `conflict` · `possible_gap`
- 「예약이 깨웠다」(`trigger_log`)와 작업의 성공 · 실패(`collect_job` · `job_event`)는 다른 표입니다

### 원본 · 판 · 집계

| 표                         | 칸                                                                                                                                                                                                                                                                                                         | 제약 · 인덱스                                                                 |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `raw_record` 원본          | `id bigserial` · `account_id` · `external_id` · `revision int null` · `revised_at null` · `settled_on date null` · `occurred_at null` · `business_day date` · `amount_won bigint` · `metrics jsonb`(노출 · 클릭 · 주문 상태) · `content_hash bytea` · `body jsonb` · `received_at` · `job_id` · `lease_no` | (`account_id`, `external_id`, `content_hash`) 고유                            |
| `current_version` 지금 판  | `account_id` · `external_id` · `raw_id` · `business_day` · `amount_won` · `decided_by`(규칙 1 · 2 · 3) · `updated_at`                                                                                                                                                                                      | (`account_id`, `external_id`) 기본 키 · (`account_id`, `business_day`) 인덱스 |
| `version_conflict` 판 충돌 | `account_id` · `external_id` · `current_raw_id` · `incoming_raw_id` · `rule`(`same_revision` · `same_revised_at`) · `detected_at` · `job_id`                                                                                                                                                               | (`current_raw_id`, `incoming_raw_id`) 고유                                    |
| `daily_total` 집계         | `account_id` · `business_day` · `amount_won` · `item_count` · `impressions` · `clicks` · `provisional bool`(잠정) · `updated_at`                                                                                                                                                                           | (`account_id`, `business_day`) 기본 키                                        |

- `content_hash` = SHA-256(정규화한 본문 JSON — 키를 정렬하고 공백을 뺀 꼴). 우리가 받은 시각 · 요청 ID는 넣지 않습니다
- `business_day`: 한국 날짜. 모의몰 O는 정산일, 매체 G는 UTC 날짜를 그대로 씁니다(README N4)
- `amount_won`: 원 정수 · 부가세 포함(README N3). 취소된 주문은 0
- `daily_total.item_count`: 그날 지금 판의 줄 수(취소 0원 줄 포함 — 취소 건수는 통합 매출 화면이 `metrics.status`로 따로 셈 · REQ-26)
- `daily_total.provisional`: 그날 지금 판에 매체 G `status: "partial"` 줄이 있으면 참. **오늘**의 잠정은 저장하지 않고 읽을 때 정합니다(오늘이 지나도 판이 바뀌지 않으면 집계를 다시 만들지 않으므로 저장하면 잠정이 풀리지 않음 — 결정 D-019)

### 모의 서버 상태(`mock` 스키마)

모의 서버(README N1)가 쓰는 표입니다. 우리 수집기는 이 표를 읽지 않습니다 — HTTP로만 받습니다.

| 표             | 담는 것                                                                                                                                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mock.account` | 모의 계정(클라이언트 ID `<고객사>-<브랜드>-<곳>` · 브랜드 · 곳)과 비밀의 SHA-256 해시. 모의몰 O만 `hmac_secret`에 비밀 원문을 둡니다 — HMAC 서명은 받는 쪽도 같은 비밀로 다시 계산해야 해서 해시로는 확인할 수 없습니다 |
| `mock.token`   | 발급한 접근 · 갱신 토큰의 해시 · 종류 · 만료 · 무효 시각. 갱신 토큰 회전은 행을 잠그고 한 번만 무효로 만듭니다                                                                                                          |
| `mock.cursor`  | 모의몰 C가 준 커서(기간 · 덮은 끝 · 마지막 `id` · 준 시각). 커서를 DB에 두는 까닭: 앱을 여러 개 띄우거나 다시 띄워도 같은 커서를 이어 받고, 60분 수명을 준 시각으로 잴 수 있어서                                        |
| `mock.fault`   | 사고 스위치((곳, 사고)마다 한 줄 · 매개변수 · 남은 횟수 · 일어난 횟수 · 사고마다 쓰는 작은 상태 · 꺼지는 시각)                                                                                                          |
| `mock.change`  | 기본 데이터 위에 얹는 바뀜(계정 · 날짜 · 바깥 ID · 끼어듦 / 빠짐 / 금액 바뀜 · 바뀐 뒤 판 · 바뀌기 전 판). 바뀌기 전 판은 옛 응답 사고(F08)가 씁니다                                                                    |

기본 주문 · 정산 · 광고 데이터는 (고객사, 브랜드, 곳, 날짜)를 씨앗으로 늘 같게 만들고 표에 두지 않습니다(결정 4-3). 오늘을 넣어 60일치이고, 하루 건수는 곳마다 P 60-140 · C 80-150 · O 40-90 · L 70-120 · G 캠페인 6 · M 광고 12입니다. 받을 때 그날의 `mock.change`를 먼저 생긴 것부터 얹습니다.

## 고유 제약이 막는 중복

| 제약                                         | 막는 중복                                                                              | 예외 · 시험                                 |
| -------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------- |
| `collect_job.dedupe_key`                     | 같은 예약이 두 번 와서 작업이 두 벌                                                    | E01 · T-01                                  |
| `collect_job` 부분 고유(돌고 있는 지금 수집) | 「지금 수집」을 연달아 눌러 작업이 여러 벌                                             | E22 · T-39                                  |
| `raw_record` (계정, 외부 ID, 내용 해시)      | 같은 원본을 다시 받음 · 겹쳐 받은 건 · 같은 페이지 중복 응답 · 끼어듦으로 다시 나온 건 | F06 · F09 · E07 · T-18 · T-21 · T-22 · T-48 |
| `current_version` 기본 키                    | 한 건에 지금 판이 둘                                                                   | T-19                                        |
| `version_conflict` (지금 원본, 새 원본)      | 같은 충돌을 실행마다 다시 기록                                                         | F11 · F12 · T-20                            |
| `daily_total` 기본 키                        | 같은 날 집계가 두 줄                                                                   | T-44                                        |
| `trigger_log.request_id`                     | 같은 요청의 「깨웠다」 기록이 두 줄                                                    | E01                                         |
| `session.token_hash`                         | 토큰 충돌                                                                              | —                                           |

## 판 규칙

지금 유효한 판을 고르는 규칙입니다(REQ-07). 곳의 `revision_mode`에 따라 갈립니다.

1. 채널이 수정 버전을 주면(`version`) 버전이 큰 것
2. 버전이 없고 수정 시각을 주면(`time`) 수정 시각이 늦은 것
3. 둘 다 없을 때만(`none`) 우리가 받은 시각이 늦은 것. 이때는 늦게 도착한 옛 응답과 새 응답을 가를 수 없습니다 — README에 한계로 적습니다
4. 내용 해시가 같으면 같은 판입니다(다시 받은 것). 새 판으로 치지 않습니다 — 원본을 넣지 않으므로(고유 제약) 판을 견주지도 않습니다. **예전에 밀려난 판을 다시 받아도** 넣지 않으므로 지금 판을 되돌리지 않습니다
5. 수정 버전이 같거나 수정 시각이 같은데 내용 해시가 다르면 어느 쪽도 고르지 않습니다. `version_conflict`에 기록하고 집계는 앞서 유효하던 판을 그대로 둡니다. 수집 로그에 「확인 필요」로 보입니다. 받은 시각으로 대신 가리는 것은 규칙 3뿐입니다

- 늦게 도착한 옛 판(버전 · 시각이 작음)은 원본에 남기되 집계를 바꾸지 않습니다(`stale` 건수 +1)
- 충돌 뒤에 더 큰 판이 오면 그 판이 규칙 1 · 2대로 이깁니다. 충돌 기록은 남습니다
- 수정 정보가 있어야 할 곳(`version` · `time`)의 응답에 그 칸이 없으면 계약 위반입니다 → 그 페이지를 넣지 않습니다(E24)

## 쓰기 순서

### 한 실행

1. 실행 시작 시각 `t0`을 잽니다. 시간 예산: 함수 한도 300초 · **240초가 지나면 새 페이지를 시작하지 않습니다**
2. 고객사들을 동시에 돌되 고객사마다 따로 실패를 받습니다
3. 고객사 안에서는 작업을 하나씩 가져가 처리합니다. 예산이 남는 동안 작업 12개(브랜드 2 × 6곳)까지
4. 예산이 끝나면 쥔 작업을 **내려놓습니다**: 임대를 확인한 뒤 `status = 'queued'` · `next_run_at = now` · 임대 풂 · 시도 횟수는 그대로 · 사건 `yielded`(T-04)

### 가져가기(결정 5 — 잠긴 행은 건너뜀)

```sql
WITH c AS (
  SELECT id FROM collect_job
  WHERE next_run_at <= clock_timestamp()
    AND (status IN ('queued', 'retry_wait')
         OR (status = 'running' AND lease_until < clock_timestamp()))
  ORDER BY next_run_at, id
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
UPDATE collect_job j
SET status = 'running',
    lease_no = j.lease_no + 1,
    lease_until = clock_timestamp() + interval '6 minutes',
    leased_by = $1,
    attempts = j.attempts + (CASE WHEN j.status = 'running' THEN 1 ELSE 0 END),
    started_at = coalesce(j.started_at, clock_timestamp())
FROM c WHERE j.id = c.id
RETURNING j.id, j.lease_no, j.cursor;
```

- 겹친 두 실행은 서로 다른 작업을 가져갑니다(T-15). 옛 작업자가 행을 잡고 있는 동안 새 작업자는 그 작업을 건너뜁니다
- 임대가 끝난 `running` 작업을 가져가면 시도 횟수를 1 올리고 사건 `lease_expired`를 남깁니다(멈춘 작업자도 실패 한 번 · T-06)
- 시도 횟수가 최대(5)에 닿은 작업은 가져가지 않고 `failed_final`로 바꿉니다

### 페이지 하나(한 트랜잭션)

1. `SET LOCAL lock_timeout = '5s'` · `SET LOCAL idle_in_transaction_session_timeout = '15s'` · (PostgreSQL 17 이상) `SET LOCAL transaction_timeout = '20s'` — 멈춘 작업자가 행 잠금을 쥔 채 서 있지 못하게 DB가 끊습니다(그냥 `SET`은 트랜잭션 풀러에서 다음 손님에게 새므로 늘 `SET LOCAL`)
2. `SELECT lease_no, lease_until, clock_timestamp() FROM collect_job WHERE id = $job FOR UPDATE` — **기다림**(건너뛰지 않음)
3. 임대 번호가 내 것과 다르면 던짐(`stale_lease`) · `lease_until <= clock_timestamp()`면 던짐(`lease_expired`). 번호와 만료를 따로 봅니다 — **만료된 임대의 쓰기는 번호가 같아도, 아무도 가져가지 않았어도 거절합니다**(T-09). `now()`는 트랜잭션이 시작한 시각이라 잠금을 기다린 시간이 빠지므로 `clock_timestamp()`를 씁니다
4. `SELECT … FROM source_account WHERE id = $account FOR UPDATE` — 같은 계정에 쓰는 페이지 트랜잭션끼리 줄을 세웁니다(다른 작업이 같은 계정을 고쳐도 판 · 집계가 엇갈리지 않음). 잠금 순서는 늘 작업 → 계정
5. 원본을 넣습니다: `INSERT … ON CONFLICT (account_id, external_id, content_hash) DO NOTHING RETURNING id`
6. 새로 들어간 원본마다 [판 규칙](#판-규칙)으로 지금 판과 견줘 `current_version` · `version_conflict`를 고칩니다. 한 페이지에 같은 외부 ID의 판이 여럿이면 판 정보(버전 · 수정 시각 · 원본 `id`) 오름차순으로 차례로 견줍니다. 견줌은 앱에서 하고(순수 함수) 결과를 외부 ID마다 한 줄로 모아 한 문장씩 씁니다 — PostgreSQL은 한 문장에서 같은 행을 두 번 고치지 못합니다
7. 판이 바뀐 날(옛 판의 날과 새 판의 날 모두)의 `daily_total`을 `current_version`에서 다시 계산합니다(`INSERT … SELECT … ON CONFLICT DO UPDATE` · 행이 없어진 날은 지움)
8. 작업의 커서 · 건수 · 사건 `page_done`을 고칩니다
9. commit

- 3에서 걸리면 던져서 **그 트랜잭션의 데이터 변경까지 모두 되돌립니다.** 거절 사건(`stale_write_rejected`)은 되돌림 뒤 따로 짧은 트랜잭션으로 남깁니다(T-08)
- 거절된 페이지는 다음에 가져간 작업자가 다시 처리합니다 — 원본 고유 제약 덕에 두 번 들어가지 않습니다
- 임대 시간(6분)은 한 실행의 한도(300초)보다 깁니다. 페이지를 끝낼 때마다 임대를 늘리지 않습니다

### 끝 · 실패

- 끝: 같은 1-3 확인 뒤 `status = 'done'` · `finished_at` · 계정의 `watermark` 고침 · 사건 `done`. 끝내 실패였다가 다시 돌려 끝나면 사건 `recovered`와 앞 실패 사건의 `recovered_at`
- 실패: 같은 1-3 확인 뒤 `attempts + 1` · [재시도 규칙](exceptions.md#재시도-규칙)대로 `retry_wait` + `next_run_at` 또는 `failed_final` · 임대 풂 · 커서는 그대로(재개 지점)

## 집계와 견줌 SQL

- 화면의 숫자는 `daily_total`에서 읽습니다
- `daily_total`은 언제나 `current_version`에서 다시 만들 수 있어야 합니다. 견줌 SQL(T-44 · REQ-16)은 둘을 날짜 · 계정마다 맞대어 차이가 나는 줄을 셉니다 — 0줄이어야 합니다. 이 SQL과 실행 계획을 README에 싣습니다
