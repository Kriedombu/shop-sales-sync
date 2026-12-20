# shop-sales-sync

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
      AND t.received_at > clock_timestamp() - make_interval(secs => 600)))::int AS active,
    count(*) FILTER (WHERE j.status = 'queued' AND NOT (j.started_at IS NULL
      AND t.received_at > clock_timestamp() - make_interval(secs => 600)))::int AS later,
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
      AND t.received_at > clock_timestamp() - make_interval(secs => 600)))::int AS active,
    count(*) FILTER (WHERE j.status = 'queued' AND NOT (j.started_at IS NULL
      AND t.received_at > clock_timestamp() - make_interval(secs => 600)))::int AS later,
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
