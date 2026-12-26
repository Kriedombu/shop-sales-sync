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

| 표                                       | 칸                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 제약 · 인덱스                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| `operator` 담당자                        | `id text`(체험 계정은 `demo-a` · `demo-a-viewer` …) · `display_name` · `role`(`admin` 관리자 · `viewer` 조회자) · `kind`(`demo` 체험 계정 · `invited` 초대로 들어온 멤버 · `system` 수집기가 남기는 기록의 주인 — 먼저 순서 8 · 아래 `source.auto_paused`) · `created_at` · `last_seen_at null` · `removed_at null`                                                                                                                                                                                                                                                                                                                                                      | 기본 키                                 |
| `session` 세션                           | `token_hash bytea` · `operator_id` · `created_at` · `expires_at` · `revoked_at null`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `token_hash` 고유 · `expires_at` 인덱스 |
| `invite` 초대                            | `token_hash bytea` · `display_name` · `role` · `created_by`(담당자) · `created_at` · `expires_at`(7일 · 새 링크면 다시 7일) · `used_at null` · `revoked_at null`(거둠 — 먼저 순서 7-F) · `operator_id null`(받아서 생긴 멤버)                                                                                                                                                                                                                                                                                                                                                                                                                                            | `token_hash` 고유                       |
| `operator_pref` 담당자 설정              | `operator_id` · `key`(지금은 `sales.tiles` — 고른 지표 칸 · 순서 · 고정) · `value jsonb` · `updated_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | (`operator_id`, `key`) 기본 키          |
| `operator_action` 사람 행동 기록(REQ-46) | `id bigserial` · `operator_id` · `occurred_at` · `request_id` · `kind`(`cost.set` · `target.set` · `member.invite` · `member.role` · `member.remove` · `member.invite.renew` · `member.invite.revoke` · `export` — 먼저 순서 8: `collect.now` · `collect.recollect` · `collect.resync` · `job.rerun` · `run.cancel` · `fault.set` · `fault.clear` · `check.ack` · `job.ack` · `source.pause` · `source.resume` · `source.auto_paused` · `source.threshold` · `source.connect` · `source.reconnect` · `source.secret` · `file.upload` · `file.rows` · `notify.rule` · `notify.webhook` — 뒤 순서 12: `agent.approve` · `agent.reject` · `agent.recheck`) · `detail jsonb` | (`occurred_at`) 인덱스                  |

- 역할은 담당자 행에 있고 세션은 담당자를 가리킵니다 — 역할을 바꾸면 그 담당자의 다음 요청부터 새 역할입니다(세션에 역할을 복사하지 않음)
- 체험 계정(`kind = 'demo'`)은 고객사마다 관리자 · 조회자 둘입니다. 여럿이 함께 쓰므로 역할을 바꾸거나 뺄 수 없습니다(E29). 마지막 관리자도 바꾸거나 뺄 수 없습니다(E28)
- 멤버를 빼면 `removed_at`을 적고 그 담당자의 세션을 모두 없앱니다(`revoked_at`). 줄은 지우지 않습니다(행동 기록 · 실행 기록이 가리킴)
- 초대 토큰은 세션 토큰과 같이 암호용 난수 32바이트이고 DB에는 SHA-256 해시만 둡니다. 한 번 쓰면 `used_at`을 적어 다시 쓰지 못합니다
- 사람 행동 기록은 먼저 순서 7부터 씁니다(결정 7-4 ①). 화면에 보이는 것(SC-3 실행 목록의 사람 행동 줄 · 「확인함」)은 먼저 순서 8입니다
- `source.auto_paused`는 사람이 아니라 수집기가 남기는 줄입니다(`operator_id`는 `system` — 이주가 넣는 담당자 줄 · `kind = 'system'` · 뺀 멤버 꼴(`removed_at`)이라 로그인 · 멤버 목록 · 관리자 수에 들지 않음 · 자동 멈춤도 같은 기록에서 보이게 — SC-6 · REQ-40)

### 비용 · 목표(REQ-18 · REQ-31 · REQ-32)

| 표                    | 칸                                                                                                                                                                                                                                            | 제약 · 인덱스                             |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `cost_rate` 비용 설정 | `id` · `kind`(`fee_rate` 채널 수수료율 % · `cogs_rate` 원가율 % · `shipping_won` 주문당 배송비 원) · `target`(수수료율은 곳 코드 · 원가율 · 배송비는 브랜드 ID) · `value numeric(12,4)` · `effective_from date` · `created_by` · `created_at` | (`kind`, `target`, `effective_from`) 고유 |
| `sales_target` 목표   | `brand_id` · `month date`(달 첫날) · `metric`(`sales` 매출 · `ad_cost` 광고비 · `roas` ROAS) · `value numeric(14,2)` · `updated_by` · `updated_at`                                                                                            | (`brand_id`, `month`, `metric`) 기본 키   |

- 그날의 비용 값 = 같은 (종류, 대상)에서 `effective_from ≤ 그날`인 줄 가운데 가장 늦은 줄. 없으면 「넣지 않음」입니다. 값을 바꾸면 **새 줄**을 넣습니다(적용 시작일과 함께) — 그 날짜 앞의 숫자는 그대로입니다(REQ-18 「지난 기간 숫자가 말없이 바뀌지 않게」). 같은 (종류, 대상, 적용 시작일)로 다시 넣으면 그 줄을 고칩니다
- 값의 범위: 수수료율 · 원가율 0 이상 100 미만(%) · 배송비 0 이상 1,000,000 이하(원) · 목표는 0보다 큼(E30)

### 브랜드 · 곳 · 계정

| 표                            | 칸                                                                                                                                                                                                                                                                                                                                                                                                  | 제약 · 인덱스                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `brand`                       | `id text`(`b1` · `b2`) · `name`                                                                                                                                                                                                                                                                                                                                                                     | 기본 키                                                                              |
| `source` 곳                   | `code text`(`mall-p` …) · `kind`(`sales` · `ad`) · `revision_mode`(`version` · `time` · `none`) · `display_name` · 먼저 순서 8: `transport`(`api` · `file`) — 파일로 넣는 곳은 `file-sales` · `file-ad` 두 줄(결정 8-6 ①)                                                                                                                                                                           | 기본 키                                                                              |
| `source_account` 계정         | `brand_id` · `source_code` · `watermark jsonb`(마지막 성공 정보: 마지막 성공 시각 · 마지막으로 받은 기간 끝 · 수정 시각 증분 채널의 `updated_ms`) · 먼저 순서 8: `paused_at null` · `paused_by null`(담당자 ID · 자동 멈춤은 `system`) · `pause_reason null`(`manual` · `auto`) · `consecutive_failures int`(0) · `auto_pause_threshold int`(3 · 1-10) · `display_name null`(파일로 넣는 곳의 이름) | (`brand_id`, `source_code`) 고유 — 파일 곳도 브랜드마다 종류(매출 · 광고비)마다 하나 |
| `source_credential` 연결 정보 | `account_id` · `client_id` · `secret` · `access_token null` · `access_expires_at null` · `refresh_token null` · `refresh_lock_by null` · `refresh_lock_until null` · `updated_at`                                                                                                                                                                                                                   | `account_id` 기본 키                                                                 |

- 연결 정보는 모의 서버용으로 시드가 무작위로 만듭니다. 실제 연동이라면 값을 암호화해 둬야 합니다 — 이 데모의 범위 밖이라 README에 적습니다
- 갱신 토큰이 쓸 때마다 바뀌는 곳(매체 G)은 짧은 트랜잭션(`source_credential` 행 잠금)에서 **갱신 임대**(`refresh_lock_by` · `refresh_lock_until` 90초)를 잡고, 갱신 HTTP는 **트랜잭션 밖에서** 부르며, 저장은 「쓴 갱신 토큰이 그대로일 때만」 바꾸는 조건 쓰기로 합니다. 두 실행이 동시에 갱신하려 하면 뒤 실행은 임대를 보고 기다린 뒤 **앞 실행이 받아 둔 새 토큰을 그대로 씁니다**(T-37). 트랜잭션 안에서 HTTP를 부르지 않는 까닭: 고객사마다 연결이 하나라(`connection_limit=1`) 연결을 쥔 채 네트워크를 기다리면 같은 인스턴스의 다른 DB 일이 모두 막힙니다(결정 D-013 · 정적 검사)

### 큐 · 실행 기록

| 표                            | 칸                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 제약 · 인덱스                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `trigger_log` 「깨웠다」 기록 | `request_id` · `kind`(`cron` · `manual` · `recollect` · `rerun` · 먼저 순서 8: `resync` 처음부터 다시 받기 · `file` 파일 올리기 · 손 입력) · `skipped jsonb`(멈춘 계정이라 넣지 않은 곳 `[{account_id, reason: "paused"}]` · 먼저 순서 8) · `received_at` · `schedule_header null` · `operator_id null` · `enqueued int` · `outcome`(`ok` · `error`) · `error_type null`                                                                                                                                            | `request_id` 고유                                                                                                    |
| `collect_job` 작업            | `account_id` · `trigger_id` · `kind` · `dedupe_key text` · `window_from` · `window_to` · `status` · `lease_no int`(0부터) · `lease_until null` · `leased_by null` · `attempts int` · `next_run_at` · `cursor jsonb` · `pages_done` · `fetched` · `inserted` · `deduped` · `stale` · `conflicts` · `last_error_type null` · `created_at` · `started_at null` · `finished_at null` · 먼저 순서 8: `cancel_requested_at null` · `cancel_requested_by null` · `acked_at null` · `acked_by null`(끝내 실패를 「확인함」) | `dedupe_key` 고유 · (`status`, `next_run_at`) 인덱스 · `account_id`에 「돌고 있는 지금 수집은 하나」 부분 고유(아래) |
| `job_event` 사건(추적 칸)     | `id bigserial` · `occurred_at` · `request_id` · `tenant` · `job_id` · `lease_no` · `type` · `error_type null` · `attempts` · `detail jsonb`(커서 앞뒤 · 건수) · `recovered_at null`                                                                                                                                                                                                                                                                                                                                 | (`job_id`, `occurred_at`) 인덱스                                                                                     |

- `status`: `queued`(대기) · `running`(실행 중) · `retry_wait`(재시도 대기) · `done`(끝) · `failed_final`(끝내 실패) · 먼저 순서 8: `cancelled`(취소 — 결정 8-2 ①)
- `dedupe_key`
  - 예약: `cron:<한국 날짜>:<06 또는 18>:<계정>` — 같은 예약이 두 번 와도 작업 한 벌(T-01)
  - 지금 수집: `manual:<요청 ID>:<계정>` — 그리고 부분 고유 인덱스 `UNIQUE (account_id) WHERE kind = 'manual' AND status IN ('queued','running','retry_wait')`로 돌고 있는 지금 수집을 계정마다 하나로(T-39)
  - 기간 다시 수집: `recollect:<요청 ID>:<계정>`
  - 처음부터 다시 받기: `resync:<요청 ID>:<계정>` — 그리고 부분 고유 인덱스 `UNIQUE (account_id) WHERE kind = 'resync' AND status IN ('queued','running','retry_wait')`로 돌고 있는 다시 받기를 계정마다 하나로
  - 파일 · 손 입력: `file:<요청 ID>:<계정>` — 넣는 트랜잭션 안에서 바로 `done`(가져가는 작업자가 없음)
- `job_event.type`: `claimed` · `page_done` · `yielded`(시간 예산이 끝나 내려놓음) · `retry_scheduled` · `lease_expired` · `stale_write_rejected` · `done` · `failed_final` · `recovered` · `conflict` · `possible_gap` · 먼저 순서 8: `cancel_requested` · `cancelled` · `rerun`(다시 돌리기) · `acked`(확인함) · `auto_paused` · `file_rows`(파일 · 손 입력으로 넣은 줄)
- 「예약이 깨웠다」(`trigger_log`)와 작업의 성공 · 실패(`collect_job` · `job_event`)는 다른 표입니다

### 취소 · 멈춤 · 확인(먼저 순서 8 · 결정 8-1 · 8-2 · 8-3 ①)

- **확인함**: 끝내 실패한 작업 · 판 충돌 줄에 `acked_at` · `acked_by`를 적는 조건 쓰기(`WHERE acked_at IS NULL`) — 두 번 눌러도 처음 한 번만 남고 행동 기록 `check.ack` · `job.ack`도 그때 한 줄. 경고 띠 · 요약의 「끝내 실패」 · 「확인 필요」 수는 `acked_at IS NULL`만 셉니다. 다시 돌리기로 그 작업이 다시 끝내 실패하면 `acked_at`을 비워 다시 셉니다
- **취소**: 대기(`queued` · `retry_wait`) 작업은 행 잠금(`FOR UPDATE`)을 잡고 바로 `cancelled`. 돌고 있는(`running`) 작업은 `cancel_requested_at`만 적고, 작업자가 **다음 페이지 트랜잭션의 3단계(임대 확인)**에서 그 칸을 보고 넣지 않은 채 `cancelled`로 끝냅니다. 이미 넣은 페이지는 남고 커서는 마지막으로 넣은 곳 — 「취소 뒤 새 페이지 0건」(T-75). 임대 번호 · 만료 규칙은 그대로입니다(임대가 끝난 작업에 취소를 걸면 다음 가져가기가 가져가지 않고 바로 `cancelled`)
- **멈춤**: 멈춘 계정(`paused_at IS NOT NULL`)은 예약 · 지금 수집 · 기간 다시 수집 · 처음부터 다시 받기가 작업을 넣지 않고 `trigger_log.skipped`에 남깁니다. 이미 대기 중이던 작업은 가져가기에서 건너뜁니다(`queued`로 남음). 다시 켜면 `paused_at`을 비우고 `consecutive_failures = 0` — 커서 · 워터마크는 그대로라 멈춘 곳부터 이어 받습니다(T-66)
- **자동 멈춤**: 작업을 `failed_final`로 적는 트랜잭션에서 그 계정 행을 잠그고 `consecutive_failures + 1`. 기준(`auto_pause_threshold`)에 닿고 아직 멈추지 않았으면 같은 트랜잭션에서 `paused_at` · `pause_reason = 'auto'` · 행동 기록 `source.auto_paused` · 알림 줄(아래). 작업이 `done`이면 같은 방식으로 0으로 되돌립니다. 두 실행이 같은 계정을 함께 세도 행 잠금으로 한 번씩(T-72)

### 알림(먼저 순서 8 · 결정 8-4 ①)

| 표                                | 칸                                                                                                                                                                                                               | 제약 · 인덱스                              |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `notification` 알림               | `id bigserial` · `kind`(`job_failed_final` · `source_auto_paused` · `anomaly` · `report_daily` · `report_weekly`) · `idem_key text` · `subject jsonb`(작업 · 계정 · 지표 · 날) · `title` · `body` · `created_at` | `idem_key` 고유 · (`created_at`) 인덱스    |
| `notification_read` 읽음          | `operator_id` · `notification_id` · `read_at`                                                                                                                                                                    | (`operator_id`, `notification_id`) 기본 키 |
| `notification_rule` 알림 설정     | `kind`(위 다섯) · `enabled bool` · `params jsonb`(이상 감지 `{ metric, pct }` · 정기 보고 `{ hour }` · 주간은 월요일) · `updated_by` · `updated_at`                                                              | `kind` 기본 키                             |
| `webhook_endpoint` 웹훅 받는 곳   | `id` · `url`(모의 수신함 주소만 — E35) · `enabled` · `created_by` · `created_at`                                                                                                                                 | 고객사마다 하나                            |
| `webhook_delivery` 웹훅 보낸 기록 | `notification_id` · `endpoint_id` · `status`(`pending` · `sent` · `failed`) · `attempts` · `last_error null` · `sent_at null`                                                                                    | (`notification_id`, `endpoint_id`) 기본 키 |

- 알림 줄은 **일이 일어난 트랜잭션 안에서** `INSERT … ON CONFLICT (idem_key) DO NOTHING`으로 쌓습니다 — 트랜잭션이 되돌려지면 알림도 없고(헛알림 0), 같은 일을 두 번 세어도 한 줄(T-65)
  - `idem_key`: `job_failed_final:<작업>:<시도>`(다시 돌리기는 시도를 0으로 되돌리므로 같은 작업의 다시 끝내 실패는 같은 키 — 겹쳐 보내지 않음 · T-65) · `source_auto_paused:<계정>:<멈춘 시각>` · `anomaly:<지표>:<브랜드>:<날>` · `report_daily:<날>` · `report_weekly:<ISO 주>`
  - 꺼 둔 종류(`notification_rule.enabled = false`)는 쌓지 않습니다
- **이상 감지**(REQ-28): 한 실행이 집계를 고친 뒤 어제(한국 날짜)의 지표(매출 · 광고비 · ROAS)를 앞 7일 평균과 견줘 `|변화율| ≥ pct`이면 한 줄(T-60). 앞 7일에 빈 날이 있으면 견주지 않습니다
- **정기 보고**(REQ-23): 예약 실행이 정한 시각(`hour` · 한국 시각) 뒤 첫 실행에서 한 번(키가 날 · 주라서 두 번째 실행은 0줄 · T-55). 본문은 어제 지표 넷과 수집 상태 요약
- **웹훅**: 알림 줄을 쌓을 때 켜진 받는 곳마다 `webhook_delivery(pending)`을 같은 트랜잭션에서. 실행 끝에 **트랜잭션 밖에서** 보내고(`Idempotency-Key: <idem_key>`) 성공하면 조건 쓰기로 `sent` — 실패는 `attempts + 1` · 다음 실행에 다시 · 5번이면 `failed`. 받는 쪽(모의 수신함)은 키로 한 번만 쌓습니다

### 에이전트(뒤 순서 12)

| 표                    | 칸                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 제약 · 인덱스                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `agent_run` 실행      | `id uuid` · `conversation_id uuid` · `operator_id` · `mode`(`mock` · `live`) · `model text null` · `question text` · `status`(`running` · `done` · `failed`) · `error_type null`(`model_auth` · `model_rate_limited` · `model_unavailable` · `model_error` · `refusal` · `truncated` · `too_many_steps` · `timeout` · `tool_error`) · `answer text null` · `evidence jsonb null`(근거 표 — 도구 결과에서 옮김) · `unverified jsonb null`(답 글 속 근거에 없는 숫자) · `input_tokens` · `output_tokens` · `request_id` · `started_at` · `finished_at null`                                                                                       | (`started_at`) 인덱스 · (`operator_id`, `started_at`) 인덱스(1분에 5번 셈)                 |
| `agent_step` 단계     | `id bigserial` · `run_id` · `seq int` · `kind`(`model` · `tool`) · `tool text null` · `input jsonb` · `output jsonb null` · `is_error bool` · `usage jsonb null` · `started_at` · `duration_ms`                                                                                                                                                                                                                                                                                                                                                                                                                                                 | (`run_id`, `seq`) 고유                                                                     |
| `agent_proposal` 제안 | `id uuid`(= 매체 바꾸기 멱등 키) · `run_id` · `kind`(`budget`) · `account_id`(매체 계정 — 곳 · 브랜드) · `campaign_id text` · `current_won`(제안 때 매체 예산) · `proposed_won` · `evidence jsonb`(`{ day, spendWon, avg7Won, ratio, from, to }`) · `reason text` · `status`(`pending` · `approved` · `executed` · `failed` · `rejected` · `expired`) · `created_at` · `expires_at`(만든 뒤 24시간) · `decided_by null` · `decided_at null` · `decision_note null` · `executed_at null` · `result jsonb null`(`{ before, after, mediaRequestId }` 또는 `{ error }`) · `error_type null`(`budget_changed` · `media_error` · `media_unreachable`) | 부분 고유 (`account_id`, `campaign_id`) `WHERE status = 'pending'` · (`created_at`) 인덱스 |

- **급증 기준**(결정 12-3): 캠페인 줄 집계(`daily_group_total`의 캠페인 줄)에서 그날 광고비 ≥ 앞 7일 평균 × 2.5 그리고 ≥ 10,000원. 앞 7일 가운데 그 캠페인 줄이 없는 날이 있으면 견주지 않습니다(새 캠페인을 급증으로 잡지 않음). 기준 SQL은 `lib/agent/spikes.mjs` 한 곳에 두고 시험이 같은 SQL을 직접 써서 견줍니다(T-80). 모의 데이터로 잰 자연 급증률은 캠페인 · 날 1,520개 중 10개(0.7%) — 1.5배면 17%라 데모에서 「급증」이 흔해져 2.5배로 정함
- **제안 범위**: `proposed_won`은 지금 예산의 0.3배 이상 1배 이하 · 1만 원 단위. 모델이 범위 밖을 내면 도구 오류(고쳐 다시 부를 수 있음) · 제안 0건
- **상태 전이**: `pending` → `approved`(승인 트랜잭션) → `executed` | `failed`(조건 쓰기 `WHERE status = 'approved'`) · `pending` → `rejected` · `pending` → `expired`(24시간 — 승인 · 읽기 때 판정 · 또는 같은 캠페인의 새 급증 날이 근거 날보다 뒤 — 제안 도구가 판정하고 `result`에 `{ superseded: 새 급증 날 }` · R-360). 다른 전이는 없음. 두 승인이 겹치면 행 잠금으로 하나만 `approved`(T-82)
- 결정은 사람 행동 기록에도 남습니다(`agent.approve` · `agent.reject` · `agent.recheck` · `detail`에 제안 ID)
- 실행 기록은 지우지 않습니다. 질문 글은 담당자가 쓴 그대로 둡니다(데모 데이터 — 개인 정보를 넣지 말라는 안내를 입력 칸 아래에)

### 입금 대조(뒤 순서 13)

은행 · 정산서는 「곳」입니다(결정 D-047): `source.kind`에 `bank` · `settlement`를 더하고, 은행 계정은 `source_account.brand_id`가 없습니다(고객사에 하나 — 부분 고유 `(source_code) WHERE brand_id IS NULL`). 원본 · 지금 판은 판매 곳과 같은 표(`raw_record` · `current_version`)에 쌓고 — 정산서는 `business_day` = 지급 예정일 · `amount_won` = 지급액, 은행은 `business_day` = 거래일(한국) · `amount_won` = 거래 금액(출금은 음수) — 7단계 집계는 `kind IN ('sales', 'ad')`만 만듭니다.

| 표                    | 칸                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 제약 · 인덱스                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `recon_case` 대조 건  | `id uuid` · `case_key text`(정산서 쪽 `S:<계정 ID>:<정산 번호>` · 입금만 있으면 `T:<거래 ID>`) · `status`(`matched` 맞음 · `waiting` 기다림 · `missing` 입금 없음 · `amount_diff` 금액 다름 · `late` 늦은 입금 · `duplicate` 중복 입금 · `ambiguous` 확인 필요 · `no_statement` 정산서 없는 입금) · `match_kind null`(`exact` · `batch` · `manual`) · `source_code null`(판매 곳 — 정산서 쪽) · `brand_id null` · `statement_refs jsonb`(`[{ accountId, settleId }]`) · `txn_ids jsonb` · `pay_date null` · `received_on null` · `expected_won null`(지급액 합) · `received_won null`(입금 합) · `diff_won`(받은 − 기대 · 입금 없음은 −기대) · `lines_diff int null`(정산서 줄 ↔ 지금 판 다른 줄 수) · `fee_diff_won null`(정산서 수수료 − 설정 수수료율로 셈한 값 · 설정 없으면 null) · `computed_at` · `first_open_at null`(처음 불일치가 된 때 — 알림) · `notified_at null` · `resolved_at null` · `resolved_by null` · `resolve_reason null`(`fee_adjust` · `refund_deduct` · `reserve_hold` · `bank_fee` · `other`) · `resolve_note null` | `case_key` 고유 · (`status`, `pay_date`) 인덱스       |
| `recon_link` 사람 짝  | `txn_id` · `statement_refs jsonb` · `linked_by` · `linked_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `txn_id` 기본 키 · 정산서는 한 짝에만(다시 셈이 검사) |
| `recon_event` 건 기록 | `id bigserial` · `case_key` · `at` · `kind`(`opened` 불일치 발생 · `changed` 꼴 바뀜 · `resolved` · `reopened` · `reopened_by_change` 처리 뒤 바뀜 · `linked` · `unlinked` · `closed` 맞음이 됨) · `operator_id null` · `detail jsonb`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | (`case_key`, `at`) 인덱스                             |

- **대조 규칙**(차례 · 결정 D-047): ① 사람 짝 ② 맞음(지급액 = 입금 · 예정일 −1 ~ +3 영업일 · 적요의 정산 번호가 그 정산서이거나(적요 우선 — 업계 대조 권고 · 정산 번호는 판매자마다 겹칠 수 있어 표기가 정산 꼴이면 그 판매자 안에서만) 표기가 그 곳 · 브랜드 꼴 · 후보 하나) ③ 묶음(입금이 가리키는 같은 곳 · 브랜드의 남은 정산서 가운데 합 = 입금 한 줄인 가장 작은 2 – 10건 — 예정일이 입금일 + 1영업일까지인 최근 12건에서 찾음 · 사이에 다른 정산서가 끼어도 됨 · 같은 크기의 답이 둘이면 묶지 않음 · 입금일이 묶음 마지막 정산서의 창 안) ④ 중복 ⑤ 확인 필요 ⑥ 금액 다름 ⑦ 늦은 입금(+4 ~ +30영업일) ⑧ 남은 정산서 → 기다림(오늘 ≤ 예정일 + 3영업일) · 입금 없음 ⑨ 남은 입금 → 표기가 곳 꼴이면 정산서 없는 입금 · 아니면 대조 밖(건을 만들지 않음). 규칙은 `lib/recon/` 한 곳에 두고 시험이 같은 데이터를 손으로 셈한 값과 견줍니다(T-90)
- **입금자 표기 꼴**: `^<곳 글자>정산 <판매자 번호>$` — 판매자 번호는 브랜드마다(시드 `brand.seller_no`). 적요에 정산 번호가 없고 표기도 꼴이 아니면 그 입금은 자동 짝 후보가 아님
- **영업일**: 토 · 일 · 한국 공휴일(데모 기간 2026 – 2027 고정 표 `lib/recon/bizday.mjs` — 모의 은행과 대조가 같은 표) · 표 밖의 해는 토 · 일만
- **꼴 묶음**(화면 탭 · 요약 · 알림): 불일치 = `missing` · `amount_diff` · `duplicate` · `ambiguous` · `no_statement`(처리 대상) · 기다림 = `waiting` · 맞음 = `matched` · `late`(늦은 입금은 금액 · 정산서가 맞으므로 「맞음 · 늦음」 표지 — 업계 대조 권고 · 처리 대상 아님) · 처리함 = 불일치 가운데 `resolved_at`이 있는 것
- **다시 셈**: 은행 · 정산서 · 판매 계정의 작업이 끝날 때(끝 트랜잭션 다음 짧은 트랜잭션) `pg_advisory_xact_lock(<대조 잠금 번호>)`을 잡고 그 고객사 지난 90일을 다시 셈 → `case_key`로 덮어씀(INSERT … ON CONFLICT) · 사라진 열쇠의 건은 지움(사람 처리가 있던 건은 `recon_event`에 남김). 몇 번 셈해도 같은 결과(T-93)
- **처리 남기기**: 다시 셈에서 꼴 · 기대 금액 · 받은 금액이 그대로면 `resolved_*`를 남김 · 바뀌면 `resolved_*`를 비우고 `reopened_by_change` 기록(T-94)
- **합계**: 기간(지급 예정일 기준) 정산서 지급액 합 = 맞은 건 입금 합 + 불일치 건 차액 합의 반대 부호를 더한 것(입금 없음은 지급액 전부가 차액) — 화면 요약 띠와 시험이 같은 SQL(T-98)

### 파일로 넣는 곳(먼저 순서 8 · 결정 8-6 ①)

- 연결 추가에서 「파일로 넣는 곳」을 고르면 `source_account`(곳 `file-sales` 매출 또는 `file-ad` 광고비 · 브랜드 · 이름) 한 줄을 만듭니다. 연결 정보(`source_credential`)는 없습니다
- 올린 파일 · 넣은 줄은 `trigger_log(kind = 'file')` + `collect_job(kind = 'file')` 한 벌 아래에서 **같은 페이지 트랜잭션 규칙**으로 `raw_record`에 넣습니다: 외부 ID = 날짜 + 파일의 「줄 키」 칸(없으면 날짜 + 줄 내용 해시 · D-031 — 같은 행사 이름을 여러 날에 적어도 앞날 줄을 덮어쓰지 않음) · `content_hash` = 정규화한 줄 · 판 규칙은 `revision_mode = 'none'`(같은 외부 ID에 다른 내용이 오면 새 판) · 집계 7단계도 같음. 그래서 통합 매출 · 견줌 SQL · 반영 기준 날짜가 그대로 돕니다(T-59)
- 같은 파일을 다시 올리면 모든 줄이 고유 제약(`account_id`, `external_id`, `content_hash`)에 걸려 새 줄 0 — 「이미 넣은 줄 N건」으로 알립니다
- 한 줄이라도 틀리면 0줄(한 트랜잭션) · 줄 번호(파일 줄 · 머리 1)와 까닭을 돌려줍니다(E36)

### 원본 · 판 · 집계

| 표                            | 칸                                                                                                                                                                                                                                                                                                                                                                                           | 제약 · 인덱스                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `raw_record` 원본             | `id bigserial` · `account_id` · `external_id` · `revision int null` · `revised_at null` · `settled_on date null` · `occurred_at null` · `business_day date` · `amount_won bigint` · `metrics jsonb`(노출 · 클릭 · 주문 상태 · 매체 보고 전환 매출) · `groups jsonb`(정규화한 묶음 줄 — 아래) · `content_hash bytea` · `body jsonb` · `received_at` · `job_id` · `lease_no`                   | (`account_id`, `external_id`, `content_hash`) 고유                            |
| `current_version` 지금 판     | `account_id` · `external_id` · `raw_id` · `business_day` · `amount_won` · `decided_by`(규칙 1 · 2 · 3) · `updated_at`                                                                                                                                                                                                                                                                        | (`account_id`, `external_id`) 기본 키 · (`account_id`, `business_day`) 인덱스 |
| `version_conflict` 판 충돌    | `account_id` · `external_id` · `current_raw_id` · `incoming_raw_id` · `rule`(`same_revision` · `same_revised_at`) · `detected_at` · `job_id` · 먼저 순서 8: `acked_at null` · `acked_by null`(결정 8-1 ①)                                                                                                                                                                                    | (`current_raw_id`, `incoming_raw_id`) 고유                                    |
| `daily_total` 집계            | `account_id` · `business_day` · `amount_won` · `item_count` · `cancelled_count`(취소 주문 수) · `impressions` · `clicks` · `provisional bool`(잠정) · `updated_at`                                                                                                                                                                                                                           | (`account_id`, `business_day`) 기본 키                                        |
| `daily_group_total` 묶음 집계 | `account_id` · `business_day` · `group_kind`(`product` 상품 · `campaign` 캠페인 · `none` 상품 정보 없음) · `group_key`(상품 코드 · 캠페인 ID · 없음은 `''`) · `group_name` · `status`(`normal` · `cancelled`) · `amount_won` · `orig_amount_won`(취소 전 금액 — 취소 줄만) · `item_count` · `quantity` · `impressions` · `clicks` · `reported_value_won`(매체 보고 전환 매출) · `updated_at` | (`account_id`, `business_day`, `group_kind`, `group_key`, `status`) 기본 키   |

- `content_hash` = SHA-256(정규화한 본문 JSON — 키를 정렬하고 공백을 뺀 꼴). 우리가 받은 시각 · 요청 ID는 넣지 않습니다
- `business_day`: 한국 날짜. 모의몰 O는 정산일, 매체 G는 UTC 날짜를 그대로 씁니다(README N4)
- `amount_won`: 원 정수 · 부가세 포함(README N3). 취소된 주문은 0
- `daily_total.item_count`: 그날 지금 판의 줄 수(취소 0원 줄 포함). `cancelled_count`: 그 가운데 취소 주문 수 — 주문의 묶음 줄은 모두 같은 상태라 첫 묶음 줄의 `status`로 셉니다(묶음 집계의 줄 수는 상품 줄마다라 주문 수가 아님 · REQ-26)
- `daily_total.provisional`: 그날 지금 판에 매체 G `status: "partial"` 줄이 있으면 참. **오늘**의 잠정은 저장하지 않고 읽을 때 정합니다(오늘이 지나도 판이 바뀌지 않으면 집계를 다시 만들지 않으므로 저장하면 잠정이 풀리지 않음 — 결정 D-019)
- **묶음 줄**(`raw_record.groups` · 결정 7-3 ①): 수집기가 원본을 정규화할 때 한 건을 묶음 줄 여럿으로 나눕니다. 주문은 상품 줄마다 한 줄(`product`) — 상품 줄 금액의 합이 주문 금액과 다르거나 상품 칸을 주지 않는 곳(모의몰 O · L)이면 남는 금액을 `none` 한 줄로 둡니다. 그래서 **상품별 합 = 채널 합**이 늘 맞습니다(T-52). 광고 행은 캠페인 한 줄(`campaign` — 매체 M은 광고가 속한 캠페인). 취소 주문(모의몰 P `status: "cancelled"`)은 금액 0 · `orig_amount_won`에 취소 전 금액 · `status = 'cancelled'`
- `daily_group_total`은 `daily_total`과 같은 7단계에서 같은 날만 `current_version` ⋈ `raw_record.groups`로 다시 만듭니다. 상품 · 캠페인 · 주문 상태로 거른 숫자(REQ-25)와 상품별 표(REQ-20) · 취소 건수(REQ-26) · 매체 보고 ROAS(REQ-29)은 이 표에서 읽습니다

### 모의 서버 상태(`mock` 스키마)

모의 서버(README N1)가 쓰는 표입니다. 우리 수집기는 이 표를 읽지 않습니다 — HTTP로만 받습니다.

| 표                    | 담는 것                                                                                                                                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mock.account`        | 모의 계정(클라이언트 ID `<고객사>-<브랜드>-<곳>` · 브랜드 · 곳)과 비밀의 SHA-256 해시. 모의몰 O만 `hmac_secret`에 비밀 원문을 둡니다 — HMAC 서명은 받는 쪽도 같은 비밀로 다시 계산해야 해서 해시로는 확인할 수 없습니다                        |
| `mock.token`          | 발급한 접근 · 갱신 토큰의 해시 · 종류 · 만료 · 무효 시각. 갱신 토큰 회전은 행을 잠그고 한 번만 무효로 만듭니다                                                                                                                                 |
| `mock.cursor`         | 모의몰 C가 준 커서(기간 · 덮은 끝 · 마지막 `id` · 준 시각). 커서를 DB에 두는 까닭: 앱을 여러 개 띄우거나 다시 띄워도 같은 커서를 이어 받고, 60분 수명을 준 시각으로 잴 수 있어서                                                               |
| `mock.fault`          | 사고 스위치((곳, 사고)마다 한 줄 · 매개변수 · 남은 횟수 · 일어난 횟수 · 사고마다 쓰는 작은 상태 · 꺼지는 시각)                                                                                                                                 |
| `mock.change`         | 기본 데이터 위에 얹는 바뀜(계정 · 날짜 · 바깥 ID · 끼어듦 / 빠짐 / 금액 바뀜 · 바뀐 뒤 판 · 바뀌기 전 판). 바뀌기 전 판은 옛 응답 사고(F08)가 씁니다                                                                                           |
| `mock.inbox`          | 모의 수신함(먼저 순서 8): 받은 웹훅(받은 시각 · `Idempotency-Key` · 머리글 · 본문). 키가 같으면 한 번만 쌓습니다. 수신함 주소 키(`<고객사>-<난수>`)의 해시는 `mock.inbox_key`에 둡니다 — 주소를 아는 사람만 봅니다(웹훅 시험 서비스와 같은 꼴) |
| `mock.budget`         | 매체 G · M 캠페인 예산(뒤 순서 12): (계정, 캠페인)마다 바꾼 예산 · 바꾼 시각. 줄이 없으면 씨앗으로 만든 처음 예산입니다                                                                                                                        |
| `mock.budget_request` | 예산 바꾸기 요청(멱등 키 · 계정 · 캠페인 · 응답 본문). 같은 키가 다시 오면 처음 응답을 그대로 돌려주고 다시 바꾸지 않습니다                                                                                                                    |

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
| `daily_group_total` 기본 키                  | 같은 날 · 묶음 · 상태 집계가 두 줄                                                     | T-44 · T-52                                 |
| `cost_rate` (종류, 대상, 적용 시작일)        | 같은 날부터 적용하는 비용이 두 값                                                      | E30 · T-50                                  |
| `invite.token_hash`                          | 초대 토큰 충돌                                                                         | —                                           |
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
3. 고객사 안에서는 작업을 하나씩 가져가 처리합니다. 예산이 남는 동안 작업 21개(= 고객사의 계정 수: 브랜드 2 × (판매 · 광고 6곳 + 정산서 4곳) + 은행 1 — 뒤 순서 13)까지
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
7. 판이 바뀐 날(옛 판의 날과 새 판의 날 모두)의 `daily_total` · `daily_group_total`을 `current_version`에서 다시 계산합니다(`INSERT … SELECT … ON CONFLICT DO UPDATE` · 행이 없어진 날 · 묶음은 지움)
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
- `daily_total`은 언제나 `current_version`에서 다시 만들 수 있어야 합니다. 견줌 SQL(T-44 · REQ-16)은 `daily_total` · `daily_group_total`을 각각 날짜 · 계정마다 맞대어 차이가 나는 줄을 셉니다 — 0줄이어야 합니다. 이 SQL과 실행 계획을 README에 싣습니다
- `daily_group_total`을 (계정, 날)로 더한 금액은 `daily_total.amount_won`과 같아야 합니다 — 견줌 SQL이 함께 봅니다

## 통합 매출의 숫자(SC-2 · 먼저 순서 7)

모든 숫자는 집계 표에서 직접 쓴 SQL로 읽습니다. 기간은 한국 날짜 `[시작, 끝]`(끝 포함 · 31일까지), 브랜드는 전체 · 한 브랜드입니다. 금액은 부가세 포함이 기본이고, 「부가세 제외」를 고르면 금액 칸마다 `round(값 ÷ 1.1)`로 보입니다(REQ-32 · 비율은 그대로).

| 숫자                   | 정의                                                                                                                                                                                                                                                                                             | 없을 때                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| 매출                   | 채널 계정의 `daily_total.amount_won` 합(취소 0원 포함)                                                                                                                                                                                                                                           | 받은 매출 줄이 없으면 「—」와 까닭(데이터 없음 · 수집 실패 · 반영 전) — 0원과 가름(R-359 · R-366)        |
| 광고비                 | 매체 계정의 `daily_total.amount_won` 합(부가세 포함)                                                                                                                                                                                                                                             | 받은 광고 줄이 없으면 「—」와 까닭 — 0원과 가름(오늘 하루처럼 매출만 받은 때 · R-366)                    |
| ROAS(ROAS)             | 매출 ÷ 광고비 · 소수 둘째 자리                                                                                                                                                                                                                                                                   | 받은 광고 줄 합이 0원이면 「—」와 「광고비가 없습니다」 · 어느 쪽이든 받은 줄이 없으면 그 쪽 까닭(R-366) |
| 간이 손익              | 매출 − 광고비                                                                                                                                                                                                                                                                                    | 어느 쪽이든 받은 줄이 없으면 「—」와 그 쪽 까닭(0원을 빼지 않음 · R-366)                                 |
| 원가 · 수수료 · 배송비 | 날마다 그날의 비용 값으로: 원가 = 브랜드 매출 × 원가율 · 수수료 = 곳 매출 × 그 곳 수수료율 · 배송비 = 취소가 아닌 주문 수 × 주문당 배송비                                                                                                                                                        | 그 항목을 넣지 않은 날은 0으로 두고 「넣지 않음」                                                        |
| 공헌이익               | 매출 − 원가 − 수수료 − 배송비(광고비 앞)                                                                                                                                                                                                                                                         | 비용을 하나도 넣지 않았으면 칸 대신 SC-7 링크                                                            |
| 순이익                 | 공헌이익 − 광고비. 인건비 · 고정비는 넣지 않습니다(칸 아래 문구)                                                                                                                                                                                                                                 | 같음                                                                                                     |
| 손익분기 ROAS          | 매출 ÷ (매출 − 원가 − 수수료 − 배송비)                                                                                                                                                                                                                                                           | 분모 ≤ 0이면 「—」 · 비용이 없으면 비움                                                                  |
| 비교 기간 증감 %       | (이번 − 비교) ÷ \|비교\| × 100 · 소수 첫째 자리. 비교 기간: 바로 앞 같은 길이 · 지난해 같은 날짜                                                                                                                                                                                                 | 비교 기간에 `daily_total` 줄이 없거나 비교 값이 0이면 「—」                                              |
| 주 · 월 묶음           | 주는 월요일 시작(한국 날짜) · 월은 달. 기간 밖의 날은 넣지 않음                                                                                                                                                                                                                                  | —                                                                                                        |
| 목표 진도 %            | 기간 끝이 든 달의 1일부터 기간 끝까지 실적 ÷ 그 달 목표 × 100. ROAS 목표는 실적 비율 ÷ 목표 비율. 「전체」는 두 브랜드 목표가 모두 있을 때 매출 · 광고비만 합해 봄                                                                                                                               | 목표가 없으면 칸을 비움                                                                                  |
| 매체 보고 ROAS         | 매체가 준 전환 매출(`reported_value_won` 합) ÷ 우리 광고비(부가세 포함) — 우리 값(매출 ÷ 광고비)과 다른 칸 · 출처를 밝힘                                                                                                                                                                         | 광고비 0이면 「—」                                                                                       |
| 「○○까지 반영됨」      | 계정 `watermark`의 마지막으로 다 받은 기간 끝(덮은 끝까지 받은 작업이 끝날 때만 고침). 받은 때에 아직 진행 중인 날(그 곳 날짜 기준 오늘 — 매체 G는 UTC 날짜)은 끝나지 않았으므로 그 앞날까지만 적음(`lib/collect/time.mjs` `doneDay` · `doneUntil`) — 매체 G의 잠정(UTC 오늘)도 이 규칙으로 빠짐 | 받은 적 없으면 「아직 없음」                                                                             |
| 취소 반영              | 취소 주문 수 `daily_total.cancelled_count` 합 · 취소 전 금액 `daily_group_total`의 `status = 'cancelled'` `orig_amount_won` 합 — 「취소 주문은 0원으로 반영합니다」와 함께                                                                                                                       | 0건                                                                                                      |

읽는 규칙(`lib/sales/read.ts`)

- **출처**: 거르기가 없거나 주문 상태만 거르면 `daily_total`(정상 = 줄 수 − `cancelled_count` · 취소 = `cancelled_count` · 취소 주문은 0원). 상품(또는 「상품 정보 없음」)으로 거르면 `daily_group_total`의 상품 · `none` 줄, 캠페인으로 거르면 캠페인 줄. 상품별 「주문 수」는 그 상품이 든 주문 수입니다(같은 상품 두 줄은 정규화에서 한 줄로 합침)
- **비용**: 날 · 브랜드 · 곳마다 그날 값을 곱해(원가 = 매출 × 원가율 · 수수료 = 매출 × 수수료율 · 배송비 = (주문 − 취소) × 주문당 배송비) 기간으로 더한 뒤 원 단위로 반올림합니다. 거르면 거른 매출 · 주문으로 셈합니다. 「넣지 않음」은 그 기간 매출 줄 가운데 그 항목 값이 없는 날 · 대상이 하나라도 있을 때입니다. 「비용을 하나도 넣지 않음」은 `cost_rate`가 빈 것입니다
- **반올림**: 0.5는 0에서 먼 쪽(PostgreSQL `round(numeric)`과 같음). 부가세 제외는 금액 칸마다 따로 `round(값 × 10 ÷ 11)` — 그래서 간이 손익(제외)이 매출(제외) − 광고비(제외)와 1원 다를 수 있습니다
- **비교 증감**: 비율 칸(ROAS · 손익분기 · 매체 보고)은 화면에 보인 소수 둘째 자리 값끼리 견줍니다
- **「○○까지 반영됨」의 곳마다 꼴**: P · O · M · G는 `watermark.last_window_to`(날짜 · 끝 포함), C는 `last_window_to`(UTC 시각 · 끝 뺌 → 그 앞 1ms의 한국 날짜), L은 `last_window_to`(받은 날의 앞날 — 이 규칙 전 기록은 `last_success_at`의 한국 날짜 앞날). 어댑터가 적을 때 받은 날(진행 중)을 빼므로 18시에 받은 날은 다음 날 새벽에도 반영 기준이 아님(블랙박스 채점 1회차 — 반쪽 날이 「어제까지 반영」으로 보임). 읽을 때 · 합칠 때 모두 마지막 성공 시각에 진행 중이던 날(한국 날짜) 앞까지로 누름(`lib/collect/time.mjs` `capByFetch` · R-353 — 이 규칙 앞에 적힌 받는 중인 날이 「뒤로 물리지 않는」 합치기로 남아 18시에 받은 반쪽 날이 다음 날 새벽에 「반영 기준 · 정상」으로 보였음). 그날이 오늘 이후면 어제. 브랜드가 여럿이면 가장 이른 날, 받은 적 없는 계정이 있으면 「아직 없음」
- **채널 · 매체 상태**: 그 곳 계정의 **가장 최근 작업**(만든 시각이 늦은 것) 상태로 — 끝내 실패면 「끝내 실패」 · 재시도 대기면 「재시도 대기」 · 대기 · 도는 중이면 「수집 중」 · 아니면 정상. 지난 작업을 모두 세지 않는다(한 번 실패한 곳이 뒤에 성공해도 「끝내 실패」로 남던 결함 R-027)

## 운영 지표(뒤 순서 14)

운영 지표 쪽(SC-12 · REQ-50 · 결정 D-049)의 숫자는 새 표 없이 `collect_job` · `trigger_log` · `source_account` · `source`에서 직접 쓴 SQL로 읽습니다(`lib/data/metrics.ts`). 화면 숫자 = 시험이 따로 쓴 SQL(T-100).

| 숫자                        | 정의                                                                                                                                                                                                                                                                                                                                                                                | 없을 때                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 셈에 드는 작업              | `status IN ('done', 'failed_final')` · `kind <> 'file'`(파일 · 손 입력은 수집이 아님) · 곳이 API(`source.transport = 'api'`) · 그 작업을 넣은 실행을 받은 시각의 한국 날짜(`(coalesce(t.received_at, j.created_at) AT TIME ZONE 'Asia/Seoul')::date` — 실행이 없는 작업은 만든 시각)가 기간 안. 취소(`cancelled`)와 아직 끝나지 않은 작업(`queued` · `running` · `retry_wait`)은 뺌 | —                        |
| 작업 수 N                   | 셈에 드는 작업 수                                                                                                                                                                                                                                                                                                                                                                   | 0 → 칸 「–」             |
| 실패 n · 실패율             | `failed_final` 수 · n ÷ N × 100(소수 첫째 자리 · 0.5는 0에서 먼 쪽)                                                                                                                                                                                                                                                                                                                 | N = 0이면 「–」          |
| 처리 건수                   | 셈에 드는 작업의 `fetched` 합(받은 건수 — 새로 넣은 · 중복 · 옛 판 모두)                                                                                                                                                                                                                                                                                                            | 0                        |
| 걸린 시간                   | 작업마다 `finished_at − started_at`(처음 가져간 때부터 끝까지 — 그 사이 재시도 대기 · 다음 실행 대기 포함 · 처음 가져가기 전 기다림은 뺌). `started_at`이 없는 작업(가져가기 전에 끝내 실패)은 걸린 시간 셈에서만 뺌                                                                                                                                                                | 값이 하나도 없으면 「–」 |
| 중앙값 · p95(95번째 백분위) | `percentile_cont(0.5)` · `percentile_cont(0.95) WITHIN GROUP (ORDER BY extract(epoch FROM finished_at − started_at))` — 사이 값을 이어 붙인 백분위(연속) · 초 단위 소수 첫째 자리                                                                                                                                                                                                   | 「–」                    |
| 날별                        | 위 셈을 실행 받은 한국 날짜로 묶음 · 기간의 모든 날을 줄로(작업 없는 날은 0 · 걸린 시간은 빈 값)                                                                                                                                                                                                                                                                                    | —                        |
| 곳별                        | 위 셈을 `source_account.source_code`로 묶음(브랜드 둘을 합침) · API 곳 모두를 줄로(작업 없는 곳은 0 · 「–」) · 마지막 상태 = 위 「채널 · 매체 상태」와 같은 규칙(계정마다 가장 최근 작업 → 곳은 끝내 실패 > 재시도 대기 > 수집 중 > 정상 · 취소는 정상 · 기간과 상관없음) · 마지막 실행 시각 = 그 계정 작업들 가운데 가장 늦은 것을 넣은 실행을 받은 시각                           | —                        |
| 끝나지 않은 작업 수         | 기간 안 실행의 `queued` · `running` · `retry_wait` 작업 수(셈에서 뺀 것 — 경고 글)                                                                                                                                                                                                                                                                                                  | 0이면 글 없음            |

```sql
-- $1 시작 · $2 끝(한국 날짜 · 끝 포함) — 곳별 한 줄 + 합계(ROLLUP)
SELECT a.source_code,
  count(*) AS jobs,
  count(*) FILTER (WHERE j.status = 'failed_final') AS failed,
  coalesce(sum(j.fetched), 0) AS fetched,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM j.finished_at - j.started_at)) AS p50_sec,
  percentile_cont(0.95) WITHIN GROUP (ORDER BY extract(epoch FROM j.finished_at - j.started_at)) AS p95_sec
FROM collect_job j
JOIN source_account a ON a.id = j.account_id
JOIN source s ON s.code = a.source_code AND s.transport = 'api'
LEFT JOIN trigger_log t ON t.id = j.trigger_id
WHERE j.status IN ('done', 'failed_final') AND j.kind <> 'file'
  AND (coalesce(t.received_at, j.created_at) AT TIME ZONE 'Asia/Seoul')::date BETWEEN $1 AND $2
GROUP BY ROLLUP (a.source_code)
```

- `percentile_cont`는 `ORDER BY` 값이 NULL인 줄(`started_at` 없음)을 무시합니다 — 실패율에는 들고 걸린 시간에는 들지 않습니다
- 인덱스: 지금은 더하지 않습니다(작업은 하루 수십 개 · 90일이어도 수천 줄). 지표 SQL을 순서 10 실행 계획 목록(`test/sql-catalog.mjs`)에 넣어 계획을 README에 싣고, 줄이 늘어 순차 읽기가 문제가 되면 그때 `collect_job (trigger_id)`부터 봅니다

## 성능 측정 DB(뒤 순서 14)

성능 기록(REQ-51 · 결정 D-049)은 앱 DB가 아니라 **측정 전용 로컬 DB**에서 잽니다 — 운영 · 시험 데이터와 섞이지 않고, 같은 씨앗이면 같은 데이터가 다시 만들어집니다.

- 자리: 로컬 Docker PostgreSQL(시험 DB와 같은 서버) 안의 DB `sss_perf` — 앱 마이그레이션을 그대로 적용(고객사 한 곳 꼴). 사람 실행기 `pnpm perf`가 만들고 지우지 않음(다시 돌리면 씨앗이 같을 때 건너뜀)
- 계정: 판매 곳 넷(P · C · O · L) × 브랜드 둘 = 8 · 광고 곳 둘(G · M) × 브랜드 둘 = 4
- 판매 원본: **300,000건**(`raw_record` 한 줄 = 그 곳이 주는 판매 한 건 — P 주문 · C · L 판매 줄 · O 정산 줄. 원문의 「주문 30만 건」을 이 단위로 셈 · `current_version`은 외부 ID마다 판 하나) · 기간 90일(측정 날짜에서 고정 — 생성일을 씨앗과 함께 적음)
- 분포(씨앗 고정 · 판정은 T-104): 곳 비중(P 40% · C 25% · O 20% · L 15%) · 브랜드 비중(60 : 40) · 날마다 요일 변동(토 · 일 +30%) · 월초 사흘 +20% · 상품 200개 인기 치우침(지프 꼴 s = 1.1) · 주문당 상품 줄 1 – 3개 · 취소 5%(0원 줄 · `status = 'cancelled'`) · 금액은 곳의 원본 꼴 그대로(부가세 · 단위 바꾸기를 같은 정규화가 함)
- 광고 원본: 날마다 캠페인 줄(G 6 · M 4 캠페인 × 브랜드 둘)
- 집계: 앱의 다시 계산(`daily_total` · `daily_group_total` — 페이지 트랜잭션 7단계와 같은 함수)으로 만들고, 견줌 SQL(T-44)이 0줄이어야 측정을 시작함
- 잴 꼴 셋(같은 DB · 같은 데이터 · 같은 예열 · 같은 반복 — 한 꼴을 다 잰 뒤 다음 꼴):
  - ⓐ **원본 바로 합 · 인덱스 없음** — `current_version` ⋈ `raw_record`(상품 줄은 `raw_record.body`)에서 그 화면 숫자를 바로 셈 · 측정 DB에서 `current_version (account_id, business_day)` 인덱스를 지운 상태
  - ⓑ **원본 바로 합 · 인덱스 있음** — ⓐ와 같은 SQL · 그 인덱스를 되살림(+ 실행 계획을 보고 더한 인덱스가 있으면 README에 적음)
  - ⓒ **지금 코드** — 앱의 읽기 함수가 쓰는 SQL 그대로(집계 표 `daily_total` · `daily_group_total` + 그 기본 키)
- 경우: 순서 10 `test/sql-catalog.mjs`의 SC-2 경우 가운데 집계 표를 읽는 것 모두(데이터 있음 · 거르기 목록 · 수집 상태처럼 집계 표를 읽지 않는 것은 뺌 — 14-E에서 목록을 코드로 고정) × 기간 7 · 30 · 90일 · 브랜드 전체
- 맞음 확인: ⓐ ⓑ의 결과 숫자 = ⓒ(앱 읽기 함수) 결과 — 다르면 그 경우의 측정은 무효(실행기 실패 · T-105)
- 재는 법: 경우 × 꼴 × 기간마다 첫 회(측정 시작 직후 한 번 — 그 경우를 처음 부른 때 · OS 캐시는 비우지 않음 — 한계로 적음) → 예열 5번 버림 → 30번 잼(앱과 같은 Prisma 연결 · 쿼리 하나의 왕복 시간 `performance.now()`) → p50 · p95(가장 가까운 순위 — 30개 중 15번째 · 29번째) · 최소 · 최대 · 실행 계획 `EXPLAIN (ANALYZE, BUFFERS)` 한 번
- 남기는 곳: 결과 파일 `.test-tmp/perf.txt`(판정이 맨 위) · README 절 「성능 기록 — 주문 30만 건」(실행기가 다시 씀 — 실행 환경 · 건수와 분포 · 쿼리 · 인덱스 · 예열 · 반복 · 실행 계획 · 잰 코드의 지문. 지문이 지금 코드와 다르면 낡음으로 게이트 빨강 · T-106)
