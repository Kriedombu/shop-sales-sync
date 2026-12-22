// 성능 기록의 순수 도우미(뒤 순서 14 · 결정 D-049 · 명세 data-model.md 「성능 측정 DB」 · T-105 · T-106 · E62 · E63)
// - 가장 가까운 순위 백분위 · 결과 견줌(꼴 ⓐ ⓑ = ⓒ) · 잰 코드 지문 · README 절 쓰기 · 읽기 · 칸 일곱 검사
// DB를 쓰지 않는다 — 실행 본체는 measure.run.mjs(사람 실행기 pnpm perf) · 검사는 test/unit/perf-*.test.mjs
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  adGRow,
  adMRow,
  campaignGroup,
  decimalWon,
  mallCRow,
  mallLRow,
  mallORow,
  mallPRow,
  microsWon,
  orderGroups,
} from "../../lib/collect/sources.mjs"

const ROOT = join(import.meta.dirname, "../..")

export const WARMUP = 5
export const RUNS = 30
export const FORMS = /** @type {const} */ (["raw", "raw-index", "totals"])
/** @type {Record<(typeof FORMS)[number], string>} */
export const FORM_NAME = {
  raw: "ⓐ 원본 바로 합 · 인덱스 없음",
  "raw-index": "ⓑ 원본 바로 합 · 인덱스 있음",
  totals: "ⓒ 지금 코드(집계 표)",
}
/** ⓐ에서 지우고 ⓑ에서 되살리는 인덱스(앱 마이그레이션이 만든 것) */
export const RAW_INDEX = {
  name: "current_version_account_id_business_day_idx",
  create:
    "CREATE INDEX current_version_account_id_business_day_idx ON current_version (account_id, business_day)",
}

export const MARK_START =
  "<!-- perf:start — pnpm perf가 다시 씀 · 손으로 고치지 않음 -->"
export const MARK_END = "<!-- perf:end -->"
export const TITLE = "## 성능 기록 — 주문 30만 건"
/** 기록 칸 일곱(REQ-51 · G5) — 절의 「### 」 머리 */
export const FIELDS = /** @type {const} */ ([
  "실행 환경",
  "건수와 분포",
  "쿼리",
  "인덱스",
  "예열",
  "반복",
  "실행 계획",
])
/** 지문 줄 — 「잰 코드 지문: `0123456789ab`」 */
const PRINT_LINE = /잰 코드 지문: `([0-9a-f]{12})`/

/**
 * 가장 가까운 순위 백분위(오름차순 xs · p는 0 – 1) — 30개 중 p50은 15번째 · p95는 29번째(이어 붙이지 않음)
 * @param {number[]} sorted
 * @param {number} p
 */
export function nearestRank(sorted, p) {
  if (!sorted.length) throw new Error("값 없음")
  const i = Math.max(1, Math.ceil(p * sorted.length)) - 1
  return /** @type {number} */ (sorted[Math.min(i, sorted.length - 1)])
}

/** @param {number[]} ms */
export function summarize(ms) {
  const s = [...ms].sort((a, b) => a - b)
  return {
    p50: nearestRank(s, 0.5),
    p95: nearestRank(s, 0.95),
    min: /** @type {number} */ (s[0]),
    max: /** @type {number} */ (s.at(-1)),
  }
}

/** 값의 글(bigint · Decimal · 날짜를 같은 꼴로) */
function plain(/** @type {unknown} */ v) {
  if (typeof v === "bigint") return v.toString()
  if (v instanceof Date) return v.toISOString()
  if (v && typeof v === "object" && v.constructor?.name === "Decimal")
    return String(v)
  return v
}

/**
 * 쿼리 결과의 비교 글 — 줄 차례와 무관(ORDER BY 없는 쿼리)
 * @param {Record<string, unknown>[]} rows
 */
export function canon(rows) {
  return rows
    .map((r) =>
      JSON.stringify(
        Object.fromEntries(
          Object.keys(r)
            .sort()
            .map((k) => [k, plain(r[k])]),
        ),
      ),
    )
    .sort()
    .join("\n")
}

/** 지문에 넣는 파일(읽기 SQL · 다시 세는 SQL · 측정 SQL · 생성기) */
export const PRINT_FILES = [
  "lib/sales/read.ts",
  "lib/collect/totals.mjs",
  "scripts/perf/plan.mjs",
  "scripts/perf/rewrite.mjs",
  "scripts/perf/cases.mjs",
  "scripts/perf/seed.mjs",
  "scripts/perf/measure.mjs",
  "scripts/perf/measure.run.mjs",
]
/** 생성기가 부르는 정규화 함수(받기 코드의 나머지는 넣지 않음 — HTTP · 커서가 바뀌어도 데이터는 같음) */
const PRINT_FNS = [
  mallPRow,
  mallCRow,
  mallORow,
  mallLRow,
  adGRow,
  adMRow,
  orderGroups,
  campaignGroup,
  decimalWon,
  microsWon,
]

/**
 * 잰 코드 지문 12자 — README 절에 적고, 지금 코드와 다르면 낡음(T-106 · E63)
 * @param {(path: string) => string} [read]
 */
export function perfFingerprint(
  read = (p) => readFileSync(join(ROOT, p), "utf8"),
) {
  const h = createHash("sha256")
  for (const f of PRINT_FILES) h.update(`${f}\n${read(f)}\n`)
  for (const fn of PRINT_FNS) h.update(`${fn.name}\n${fn.toString()}\n`)
  return h.digest("hex").slice(0, 12)
}

/** @param {number} ms */
const msText = (ms) => (ms >= 100 ? ms.toFixed(0) : ms.toFixed(2))

/**
 * @typedef {{
 *   id: string, title: string, days: number, form: (typeof FORMS)[number],
 *   first: number, p50: number, p95: number, min: number, max: number, top: string,
 * }} Measured
 * @typedef {{
 *   fingerprint: string, at: string, env: { os: string, cpu: string, memory: string, node: string, postgres: string, docker: string },
 *   seed: string, endDay: string, days: number, counts: { label: string, value: string }[],
 *   indexes: { table: string, name: string, def: string }[],
 *   queries: { id: string, title: string, sql: string[] }[],
 *   rawSql: { daily: string, groups: string },
 *   results: Measured[],
 * }} PerfRecord
 */

/**
 * README 절(표시 둘 포함)
 * @param {PerfRecord} r
 */
export function renderSection(r) {
  const out = [
    MARK_START,
    "",
    TITLE,
    "",
    `통합 매출(SC-2) 쿼리를 판매 원본 30만 건에서 꼴 셋으로 같은 조건에서 잰 기록입니다(REQ-51 · 결정 D-049). 측정 전용 로컬 DB에서 사람 실행기 \`pnpm perf\`가 재고 이 절을 다시 씁니다 — 숫자를 손으로 옮기지 않습니다.`,
    "",
    `잰 코드 지문: \`${r.fingerprint}\` · 잰 때 ${r.at} — 읽기 SQL · 다시 세는 SQL · 측정 SQL · 생성기가 바뀌면 지문이 달라져 게이트가 빨강입니다(다시 \`pnpm perf\`).`,
    "",
    "### 실행 환경",
    "",
    `- OS ${r.env.os} · CPU ${r.env.cpu} · 메모리 ${r.env.memory}`,
    `- Node ${r.env.node} · PostgreSQL ${r.env.postgres}(로컬 Docker · ${r.env.docker}) · 앱과 같은 Prisma 연결`,
    "- 한계: 로컬 한 대의 숫자라 운영(Supabase)과 다릅니다 · OS 캐시를 비우지 않아 「첫 회」는 차가운 캐시가 아닙니다 · 30번 반복은 꼬리(p95)를 재기에 얇습니다 · 연결을 매개변수 계획으로 고정해 잼 — 앱처럼 같은 연결에서 같은 쿼리를 여러 번 돌리면 PostgreSQL이 일반 계획(generic plan)으로 바꿀 수 있어 그때의 시간은 이 표와 다를 수 있습니다([R-309](docs/repro-log.md))",
    "",
    "### 건수와 분포",
    "",
    `씨앗 \`${r.seed}\` · 기간 ${r.days}일(마지막 날 ${r.endDay} 고정 — 같은 씨앗이면 같은 데이터) · 원본 꼴 그대로 만들어 받기와 같은 정규화 함수로 넣음 · 집계는 앱의 7단계 다시 만들기 · 견줌 SQL 0줄 확인 뒤 잼`,
    "",
    "| 항목 | 값 |",
    "| --- | --- |",
    ...r.counts.map((c) => `| ${c.label} | ${c.value} |`),
    "",
    "### 쿼리",
    "",
    "경우는 지표 SQL 목록(`test/sql-catalog.mjs`)의 SC-2 경우 가운데 집계 표를 읽는 열 가지(`scripts/perf/cases.mjs`) × 기간 7 · 30 · 90일(브랜드 전체 · 기간 끝 = 마지막 날). 90일은 화면의 기간 상한(31일)을 넘는 부하 확인이라 읽기 함수에 바로 넘깁니다.",
    "",
    `- ${FORM_NAME.totals}: 앱의 읽기 함수가 보내는 SQL 그대로(아래)`,
    `- ${FORM_NAME.raw} · ${FORM_NAME["raw-index"]}: 같은 SQL에서 \`daily_total\` · \`daily_group_total\` 자리만 「지금 판 ⋈ 원본에서 그 자리에서 다시 센 것」으로 바꿈(\`scripts/perf/rewrite.mjs\` — 견줌 SQL과 같은 문장). 경우마다 결과 숫자가 ⓒ와 같아야 측정이 유효합니다(다르면 실행기 실패)`,
    "",
    "<details><summary>원본 바로 합의 두 자리(daily_total · daily_group_total)</summary>",
    "",
    "```sql",
    r.rawSql.daily.trim(),
    "```",
    "",
    "```sql",
    r.rawSql.groups.trim(),
    "```",
    "",
    "</details>",
    "",
    ...r.queries.flatMap((q) => [
      `<details><summary>${q.title} (\`${q.id}\`) — ⓒ SQL ${q.sql.length}개</summary>`,
      "",
      ...q.sql.flatMap((s) => ["```sql", s.trim(), "```", ""]),
      "</details>",
      "",
    ]),
    "### 인덱스",
    "",
    `ⓐ는 \`${RAW_INDEX.name}\`를 지운 상태, ⓑ · ⓒ는 되살린 상태(앱 마이그레이션 그대로 — 더한 인덱스 없음). 잰 때 있던 인덱스:`,
    "",
    "| 표 | 인덱스 | 정의 |",
    "| --- | --- | --- |",
    ...r.indexes.map((i) => `| ${i.table} | ${i.name} | \`${i.def}\` |`),
    "",
    "### 예열",
    "",
    `경우 × 꼴 × 기간마다 첫 회 1번(그 경우를 처음 부른 때 — 「첫 회」 칸) → 예열 ${WARMUP}번 버림. 꼴 하나를 다 잰 뒤 다음 꼴(ⓐ → ⓑ → ⓒ).`,
    "",
    "### 반복",
    "",
    `예열 뒤 ${RUNS}번 잼 — 경우의 쿼리마다 왕복 시간(\`performance.now()\`)을 더한 것. p50 · p95는 가장 가까운 순위(${RUNS}개 중 ${Math.ceil(0.5 * RUNS)}번째 · ${Math.ceil(0.95 * RUNS)}번째 — 잰 값 그대로). 단위 ms. 측정 DB의 연결은 \`plan_cache_mode = force_custom_plan\`(매개변수에 맞춘 계획 — 아래 실행 계획과 같은 계획).`,
    "",
    "| 경우 | 기간 | 꼴 | 첫 회 | p50 | p95 | 최소 | 최대 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...r.results.map(
      (m) =>
        `| ${m.id} | ${m.days}일 | ${FORM_NAME[m.form]} | ${msText(m.first)} | ${msText(m.p50)} | ${msText(m.p95)} | ${msText(m.min)} | ${msText(m.max)} |`,
    ),
    "",
    "### 실행 계획",
    "",
    "경우 × 꼴 × 기간마다 `EXPLAIN (ANALYZE, BUFFERS)` 한 번 — 전문은 [docs/perf/plans.md](docs/perf/plans.md). 아래는 90일의 맨 위 노드(쿼리가 여럿이면 가장 오래 걸린 것):",
    "",
    "| 경우 | 꼴 | 맨 위 노드 |",
    "| --- | --- | --- |",
    ...r.results
      .filter((m) => m.days === 90)
      .map((m) => `| ${m.id} | ${FORM_NAME[m.form]} | \`${m.top}\` |`),
    "",
    MARK_END,
  ]
  return out.join("\n")
}

/**
 * README 전문에서 절만(없으면 null)
 * @param {string} readme
 */
export function sectionOf(readme) {
  const a = readme.indexOf(MARK_START)
  const b = readme.indexOf(MARK_END)
  if (a < 0 || b < a) return null
  return readme.slice(a, b + MARK_END.length)
}

/**
 * 절을 넣거나 바꾼 README — 없으면 지표 SQL 절 앞(그것도 없으면 끝)
 * @param {string} readme
 * @param {string} section
 */
export function withSection(readme, section) {
  const old = sectionOf(readme)
  if (old) return readme.replace(old, section)
  const sql = readme.indexOf("<!-- sql:start")
  if (sql >= 0)
    return `${readme.slice(0, sql)}${section}\n\n${readme.slice(sql)}`
  return `${readme.replace(/\s*$/, "")}\n\n${section}\n`
}

/**
 * 절 안 표의 줄 — 칸마다 앞뒤 공백을 걷은 글(R-308 — 실행기가 prettier로 칸 너비를 채우므로 공백 하나를 가정하지 않음)
 * @param {string} section
 * @returns {string[][]}
 */
export function tableRows(section) {
  return section
    .split("\n")
    .filter((l) => /^\|.*\|\s*$/.test(l))
    .map((l) =>
      l
        .trim()
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim()),
    )
}

/**
 * 절 검사(T-106 · E63) — 문제 글 목록(빈 목록이 통과)
 * @param {string} readme
 * @param {string} fingerprint 지금 코드의 지문
 */
export function sectionProblems(readme, fingerprint) {
  const s = sectionOf(readme)
  if (s === null) return ["README에 성능 기록 절이 없음 — pnpm perf를 돌림"]
  /** @type {string[]} */
  const out = []
  if (!s.includes(TITLE)) out.push(`절 제목 「${TITLE}」 없음`)
  for (const f of FIELDS)
    if (!new RegExp(`^### ${f}$`, "m").test(s))
      out.push(`기록 칸 「${f}」 없음`)
  const m = PRINT_LINE.exec(s)
  if (!m) out.push("잰 코드 지문 줄 없음")
  else if (m[1] !== fingerprint)
    out.push(
      `낡음 — 잰 코드 지문 ${m[1]} · 지금 코드 ${fingerprint}(읽기 SQL · 측정 SQL · 생성기가 바뀜) — pnpm perf를 다시 돌림`,
    )
  if (
    !tableRows(s).some(
      (c) => /^(7|30|90)일$/.test(c[1] ?? "") && (c[2] ?? "").startsWith("ⓐ"),
    )
  )
    out.push("결과 표에 측정 줄이 없음")
  // 실행 환경 줄의 서버 판(R-307 — 「PostgreSQL ?」로 찍힌 채 통과하지 않게)
  if (!/^- Node \S+ · PostgreSQL \d+/m.test(s))
    out.push("실행 환경 줄에 PostgreSQL 판 숫자가 없음 — pnpm perf를 다시 돌림")
  return out
}
