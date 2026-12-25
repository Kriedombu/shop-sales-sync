// README 「지표 SQL과 실행 계획」 절을 쓰고 읽는 도우미(먼저 순서 10 · 결정 D-040).
// 절은 표시 둘 사이만 실행기(pnpm sql:plans)가 다시 쓴다 — README의 나머지는 사람이 쓴다(순서 11).
// 맞춤 검사(test/db/sql-doc.test.mjs)는 이 절의 ```sql 칸을 경우 번호마다 읽어 앱이 보내는 SQL과 견준다.
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { squash } from "./squash.mjs"

const ROOT = join(import.meta.dirname, "../..")

/**
 * SQL 지문에 넣는 파일(R-361) — 경우 목록(test/sql-catalog.mjs)이 불러 SQL을 붙잡는 앱 코드 · 목록 · 빈칸 정리.
 * 읽기 SQL을 바꾸고 절을 다시 만들지 않으면 db 시험(sql-doc)에서야 드러나 다시 배포의 게이트가 끊겼다 →
 * 절에 지문을 적고 단위 시험(test/unit/sql-doc-print.test.mjs)이 지금 코드와 견줌 — push 훅의 단위 시험이 막음
 */
export const SQL_PRINT_FILES = [
  "lib/sales/read.ts",
  "lib/sales/query.ts",
  "lib/data/runs.ts",
  "lib/data/metrics.ts",
  "test/sql-catalog.mjs",
  "scripts/sql/squash.mjs",
]

/** 지문 줄 — 「SQL 지문: `0123456789ab`」 */
export const SQL_PRINT_LINE = /SQL 지문: `([0-9a-f]{12})`/

/**
 * SQL 지문 12자
 * @param {(path: string) => string} [read]
 */
export function sqlFingerprint(
  read = (p) => readFileSync(join(ROOT, p), "utf8"),
) {
  const h = createHash("sha256")
  for (const f of SQL_PRINT_FILES) h.update(`${f}\n${read(f)}\n`)
  return h.digest("hex").slice(0, 12)
}

export const MARK_START =
  "<!-- sql:start — pnpm sql:plans가 다시 씀 · 손으로 고치지 않음 -->"
export const MARK_END = "<!-- sql:end -->"

/** 경우 머리 줄의 번호 — 「### SC-2 · 지표 칸 … (`summary`)」 */
const CASE_HEAD = /^### .*\(`([a-z0-9-]+)`\)\s*$/

/**
 * README 전문에서 절만 꺼냄(없으면 null)
 * @param {string} readme
 */
export function sectionOf(readme) {
  const a = readme.indexOf(MARK_START)
  const b = readme.indexOf(MARK_END)
  if (a < 0 || b < a) return null
  return readme.slice(a + MARK_START.length, b)
}

/**
 * 절의 SQL — 경우 번호 → 빈칸을 정리한 SQL 글들
 * @param {string} section
 * @returns {Map<string, string[]>}
 */
export function sqlOfSection(section) {
  /** @type {Map<string, string[]>} */
  const out = new Map()
  let id = null
  const lines = section.split("\n")
  for (let i = 0; i < lines.length; i++) {
    const head = CASE_HEAD.exec(lines[i])
    if (head) {
      id = head[1]
      out.set(id, [])
      continue
    }
    if (id && lines[i].trim() === "```sql") {
      const body = []
      for (i++; i < lines.length && lines[i].trim() !== "```"; i++)
        body.push(lines[i])
      const list = out.get(id) ?? []
      list.push(squash(body.join("\n")))
      out.set(id, list)
    }
  }
  return out
}

/**
 * README의 SQL과 앱이 보내는 SQL을 견줌 — 다른 곳을 글로(빈 배열이면 같음). 쿼리 차례는 보지 않는다(Promise.all로 함께 보냄)
 * @param {Map<string, string[]>} doc
 * @param {{ id: string, queries: { text: string }[] }[]} code
 */
export function sqlDiff(doc, code) {
  /** @type {string[]} */
  const bad = []
  for (const c of code) {
    const want = c.queries.map((q) => squash(q.text)).sort()
    const got = doc.get(c.id)
    if (!got) {
      bad.push(`${c.id}: README에 없음`)
      continue
    }
    const have = [...got].sort()
    if (JSON.stringify(want) !== JSON.stringify(have))
      bad.push(
        `${c.id}: SQL이 다름(앱 ${want.length}개 · README ${have.length}개) — 첫 차이 「${want.find((w) => !have.includes(w))?.slice(0, 120) ?? have.find((h) => !want.includes(h))?.slice(0, 120)}」`,
      )
  }
  for (const id of doc.keys())
    if (!code.some((c) => c.id === id)) bad.push(`${id}: 앱 목록에 없는 경우`)
  return bad
}

/** SQL 글의 들여쓰기를 덜어 읽기 좋게(내용은 그대로 — 견주기는 빈칸을 정리해서) */
const dedent = (/** @type {string} */ t) => {
  const lines = t.replace(/^\n+|\s+$/g, "").split("\n")
  const ind = Math.min(
    ...lines
      .slice(1)
      .filter((l) => l.trim())
      .map((l) => /** @type {RegExpExecArray} */ (/^ */.exec(l))[0].length),
  )
  return [
    lines[0].trim(),
    ...lines.slice(1).map((l) => l.slice(Number.isFinite(ind) ? ind : 0)),
  ].join("\n")
}

/** 값 한 줄 — `$1 = '2026-12-13'` */
const valueText = (/** @type {unknown} */ v) =>
  v === null
    ? "NULL"
    : v instanceof Date
      ? `'${v.toISOString()}'`
      : Array.isArray(v)
        ? `{${v.join(",")}}`
        : typeof v === "string"
          ? `'${v}'`
          : String(v)

/**
 * 계획 글에서 표를 읽은 길을 셈(「Bitmap Index Scan」은 Bitmap Heap Scan의 인덱스 쪽이라 표로 세지 않음) — 머리 글이 「대부분 순차 읽기」처럼 미리 단정하지 않고 뜬 계획을 그대로 말하게(재현 R-069)
 * @param {string[]} plans
 */
export function readCount(plans) {
  /** @type {Map<string, number>} */
  const seq = new Map()
  /** @type {Map<string, number>} */
  const index = new Map()
  const re =
    /(?<!Bitmap )(Seq Scan|Index Scan|Index Only Scan|Bitmap Heap Scan)(?: Backward)?(?: using \S+)? on (\w+)/g
  for (const p of plans)
    for (const m of p.matchAll(re)) {
      const to = m[1] === "Seq Scan" ? seq : index
      to.set(m[2], (to.get(m[2]) ?? 0) + 1)
    }
  const sum = (/** @type {Map<string, number>} */ m) =>
    [...m.values()].reduce((a, n) => a + n, 0)
  const by = (/** @type {Map<string, number>} */ m) =>
    [...m]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([t, n]) => `\`${t}\` ${n}`)
      .join(" · ") || "없음"
  return {
    seq: sum(seq),
    index: sum(index),
    seqBy: by(seq),
    indexBy: by(index),
  }
}

/**
 * 절 글
 * @param {{
 *   env: { measuredAt: string, server: string, machine: string, rows: Record<string, number>, data: string, fingerprint: string },
 *   cases: { id: string, title: string, screen: string, queries: { text: string, values: unknown[], calls: number, plan: string, ms: number }[] }[],
 * }} r
 */
export function renderSection(r) {
  const total = (/** @type {(typeof r.cases)[number]} */ c) =>
    c.queries.reduce((a, q) => a + q.ms, 0)
  const reads = readCount(r.cases.flatMap((c) => c.queries.map((q) => q.plan)))
  const out = [
    MARK_START,
    "",
    "## 지표 SQL과 실행 계획",
    "",
    "화면의 숫자는 ORM 집계가 아니라 직접 쓴 SQL로 읽습니다. 아래 SQL은 손으로 옮겨 적은 것이 아니라, 앱의 읽기 함수를 그대로 불러 **DB로 실제로 보낸 글**을 붙잡아 실은 것입니다(`test/sql-catalog.mjs`). 코드의 SQL이 바뀌었는데 이 절을 다시 만들지 않으면 게이트가 빨강입니다(`test/db/sql-doc.test.mjs`).",
    "",
    "실행 계획은 모의 채널 · 매체에서 실제로 받은 데이터에 `EXPLAIN (ANALYZE, BUFFERS)`로 떴습니다. 같은 쿼리를 한 번 돌려 예열한 뒤 뜬 값입니다. 어느 표를 어떤 길로 읽었는지는 아래 「표 읽기」에 계획에서 센 그대로 적었습니다(표 크기는 「표마다 줄 수」). 주문 30만 건에서 p50 · p95를 재고 인덱스 · 집계 방식을 견준 숫자는 바로 위 「성능 기록 — 주문 30만 건」 절에 있습니다(`pnpm perf`).",
    "",
    "다시 만들기: 레포 루트에서 `pnpm sql:plans`(로컬 Docker DB · 몇 분 — 데이터를 새로 받아 뜨고 이 절을 다시 씀).",
    "",
    "### 잰 환경",
    "",
    `- 잰 때: ${r.env.measuredAt}`,
    `- SQL 지문: \`${r.env.fingerprint}\` — ${SQL_PRINT_FILES.map((f) => `\`${f}\``).join(" · ")}가 바뀌면 지문이 달라져 단위 시험이 빨강입니다(다시 \`pnpm sql:plans\`)`,
    `- DB: ${r.env.server}`,
    `- 기계: ${r.env.machine}`,
    `- 데이터: ${r.env.data}`,
    `- 표마다 줄 수: ${Object.entries(r.env.rows)
      .map(([t, n]) => `\`${t}\` ${n.toLocaleString("en-US")}`)
      .join(" · ")}`,
    `- 표 읽기(계획의 노드 수): 순차 읽기(Seq Scan) ${reads.seq} · 인덱스로 찾기(Index · Index Only · Bitmap) ${reads.index}`,
    `  - 순차 읽기: ${reads.seqBy}`,
    `  - 인덱스로 찾기: ${reads.indexBy}`,
    "",
    "### 목록",
    "",
    "| 화면 | 무엇 | 경우 | 쿼리 | 실행 시간 합(ms) |",
    "| --- | --- | --- | --- | --- |",
    ...r.cases.map(
      (c) =>
        `| ${c.screen} | ${c.title} | \`${c.id}\` | ${c.queries.length} | ${total(c).toFixed(2)} |`,
    ),
    "",
  ]
  for (const c of r.cases) {
    out.push(`### ${c.screen} · ${c.title} (\`${c.id}\`)`, "")
    c.queries.forEach((q, i) => {
      out.push(
        `쿼리 ${i + 1}/${c.queries.length}${q.calls > 1 ? ` · 한 화면에서 ${q.calls}번(기간 · 비교 기간 등 값만 다름)` : ""} · 실행 ${q.ms.toFixed(2)}ms`,
        "",
        "```sql",
        dedent(q.text),
        "```",
        "",
      )
      if (q.values.length)
        out.push(
          `값: ${q.values.map((v, k) => `\`$${k + 1}\` = \`${valueText(v)}\``).join(" · ")}`,
          "",
        )
      out.push(
        "<details><summary>실행 계획</summary>",
        "",
        "```text",
        q.plan,
        "```",
        "",
        "</details>",
        "",
      )
    })
  }
  out.push(MARK_END)
  return out.join("\n")
}
