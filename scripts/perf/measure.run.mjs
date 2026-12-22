// pnpm perf의 본체(뒤 순서 14 · 결정 D-049 · 명세 data-model.md 「성능 측정 DB」) — 사람이 돌린다(scripts/perf/run.sh가 Docker 확인 · 결과 파일 · 알림)
// 1. 로컬 Docker PostgreSQL에 측정 전용 DB sss_perf(앱 마이그레이션 · 고객사 시드) — 같은 데이터 지문이면 데이터를 다시 만들지 않음
// 2. 데이터 30만 건(seed.mjs) → 분포 판정 · 집계 견줌 0줄 — 아니면 「판정: 중단」(E61) · README를 고치지 않음
// 3. 경우 × 기간마다 앱 읽기 함수가 보내는 SQL을 붙잡음(ⓒ) → 꼴 ⓐ(인덱스 지움) → ⓑ(되살림) → ⓒ 차례로 첫 회 · 예열 5 · 30번 · 실행 계획
//    ⓐ ⓑ 결과가 ⓒ와 다르면 「판정: 실패」(E62) · README를 고치지 않음
// 4. 결과 파일 .test-tmp/perf.txt(판정이 맨 위) · docs/perf/plans.md(실행 계획 전문) · README 절
// vitest로 도는 까닭: 앱의 TypeScript 읽기 함수를 그대로 불러야 해서(vitest.perf.config.mjs · 게이트의 시험이 아님)
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { cpus, release, totalmem, type } from "node:os"
import { dirname, join } from "node:path"
import { expect, it } from "vitest"
import { PrismaClient } from "@prisma/client"
import { prepareLocal } from "../db/local.mjs"
import { capturing } from "../../test/sql-catalog.mjs"
import { PERIODS, perfCases } from "./cases.mjs"
import {
  FORMS,
  FORM_NAME,
  RAW_INDEX,
  RUNS,
  WARMUP,
  canon,
  perfFingerprint,
  renderSection,
  summarize,
  withSection,
} from "./measure.mjs"
import {
  DAYS,
  END_DAY,
  PRODUCT_LIST,
  SALES_CODES,
  SEED,
  ZIPF_P,
  isMonthStart,
  isWeekend,
  DAY_LIST,
  judge,
} from "./plan.mjs"
import { RAW_DAILY, RAW_GROUPS, rawFormOf } from "./rewrite.mjs"
import { dbStats, pinCustomPlans, seedPerf } from "./seed.mjs"
import { totalsDiff } from "../../lib/collect/totals.mjs"

const ROOT = join(import.meta.dirname, "../..")
// 본문 — 실행기(run.sh)가 판정 · 머리를 붙여 .test-tmp/perf.txt로 만든다
const OUT = process.env.PERF_BODY ?? join(ROOT, ".test-tmp/perf-body.txt")
const PLANS = join(ROOT, "docs/perf/plans.md")
const README = join(ROOT, "README.md")
const TARGET = { tenant: "perf", db: "sss_perf", role: "sss_perf_app" }
/** 측정에서 쓰는 거르기 값 — 가장 인기 상품 · 매체 G 첫 캠페인 */
const KEYS = { product: PRODUCT_LIST[0]?.sku ?? "", campaign: "G1-01" }

const say = (/** @type {string} */ s) => console.log(s)
/** 데이터 지문 — 생성기 · 넣는 코드 · 씨앗이 같으면 같은 데이터(다시 만들지 않음) */
const dataPrint = () =>
  createHash("sha256")
    .update(readFileSync(join(ROOT, "scripts/perf/plan.mjs")))
    .update(readFileSync(join(ROOT, "scripts/perf/seed.mjs")))
    .update(perfFingerprint())
    .digest("hex")
    .slice(0, 12)

/** @param {string[]} lines */
function result(lines) {
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, `${lines.join("\n")}\n`)
}

it("성능 기록 — 측정 DB · 꼴 셋 · README 절", async () => {
  const fingerprint = perfFingerprint()
  say(`1. 측정 DB ${TARGET.db} 준비 · 잰 코드 지문 ${fingerprint}`)
  const env = await prepareLocal({ targets: [TARGET] })
  const url = env.DATABASE_URL_PERF
  if (!url) throw new Error("측정 DB 주소 없음")
  // 잰 시간과 적은 실행 계획이 같은 계획이게 — 연결을 매개변수 계획으로 고정한 뒤 클라이언트를 엶(R-309)
  await pinCustomPlans(url, TARGET.db)
  const db = new PrismaClient({ datasourceUrl: url })
  try {
    /** @type {{ m: string }[]} */
    const pcm = await db.$queryRawUnsafe(
      "SELECT current_setting('plan_cache_mode') AS m",
    )
    if (pcm[0]?.m !== "force_custom_plan")
      throw new Error(
        `계획 캐시 고정이 걸리지 않음(plan_cache_mode ${pcm[0]?.m ?? "빈 값"})`,
      )
    // 서버 판은 측정 전에 읽음 — 못 읽으면 한 시간 측정 뒤가 아니라 여기서 멈춤(R-307 · 「SHOW server_version」의 열 이름이 달라 「?」로 찍힌 일)
    /** @type {{ v: string }[]} */
    const pgv = await db.$queryRawUnsafe(
      "SELECT current_setting('server_version') AS v",
    )
    const postgres = pgv[0]?.v ?? ""
    if (!/^\d+/.test(postgres))
      throw new Error(`PostgreSQL 판을 읽지 못함(${postgres || "빈 값"})`)
    await db.$executeRawUnsafe(
      "CREATE TABLE IF NOT EXISTS perf_seed (print text NOT NULL, made_at timestamptz NOT NULL DEFAULT now())",
    )
    /** @type {{ print: string }[]} */
    const had = await db.$queryRawUnsafe("SELECT print FROM perf_seed")
    const print = dataPrint()
    // 인덱스가 지워진 채 끝난 앞 실행이 있으면 되살림(데이터 판정 · 집계 견줌이 앱과 같은 상태에서)
    await db.$executeRawUnsafe(
      `${RAW_INDEX.create.replace("CREATE INDEX", "CREATE INDEX IF NOT EXISTS")}`,
    )
    let seeded
    if (had[0]?.print === print) {
      say(`2. 같은 데이터 지문(${print}) — 다시 만들지 않고 판정만`)
      const stats = await dbStats(db)
      const problems = judge(stats)
      const diff = await totalsDiff(db)
      if (diff.length)
        problems.push(`집계 견줌 SQL ${diff.length}줄(0이어야 함)`)
      seeded = { stats, problems }
    } else {
      say(`2. 데이터 만들기(지문 ${print}) — 몇 분`)
      seeded = await seedPerf(db, { say })
      await db.$executeRawUnsafe("DELETE FROM perf_seed")
      if (!seeded.problems.length)
        await db.$executeRaw`INSERT INTO perf_seed (print) VALUES (${print})`
    }
    if (seeded.problems.length) {
      result([
        `판정: 중단 — 데이터 판정 · ${seeded.problems[0]}`,
        ...seeded.problems.map((p) => `- ${p}`),
        "README 절은 고치지 않음",
      ])
      throw new Error(`데이터 판정 실패: ${seeded.problems.join(" / ")}`)
    }
    const s = seeded.stats
    say("3. 앱 읽기 함수가 보내는 SQL 붙잡기(ⓒ)")
    /** @type {{ id: string, title: string, days: number, taken: { text: string, values: unknown[] }[], expect: string[] }[]} */
    const work = []
    for (const days of PERIODS)
      for (const c of perfCases(END_DAY, days, KEYS)) {
        const cap = capturing(db)
        await c.run(cap.db)
        const taken = cap.taken.map((t) => ({ text: t.text, values: t.values }))
        /** @type {string[]} */
        const expect = []
        for (const t of taken)
          expect.push(canon(await db.$queryRawUnsafe(t.text, ...t.values)))
        work.push({ id: c.id, title: c.title, days, taken, expect })
      }
    /** @type {import("./measure.mjs").Measured[]} */
    const results = []
    /** @type {string[]} */
    const plans = []
    /** @type {string[]} */
    const wrong = []
    for (const form of FORMS) {
      if (form === "raw")
        await db.$executeRawUnsafe(`DROP INDEX IF EXISTS ${RAW_INDEX.name}`)
      if (form === "raw-index")
        await db.$executeRawUnsafe(
          RAW_INDEX.create.replace(
            "CREATE INDEX",
            "CREATE INDEX IF NOT EXISTS",
          ),
        )
      say(`4. ${FORM_NAME[form]}`)
      for (const w of work) {
        const texts =
          form === "totals"
            ? w.taken.map((t) => t.text)
            : rawFormOf(w.taken.map((t) => t.text))
        const once = async () => {
          let ms = 0
          /** @type {string[]} */
          const got = []
          for (const [i, t] of w.taken.entries()) {
            const a = performance.now()
            const rows = await db.$queryRawUnsafe(
              /** @type {string} */ (texts[i]),
              ...t.values,
            )
            ms += performance.now() - a
            got.push(canon(/** @type {Record<string, unknown>[]} */ (rows)))
          }
          return { ms, got }
        }
        const first = await once()
        // 결과 숫자가 ⓒ(앱 읽기 함수가 받은 것)와 같아야 측정이 유효(E62)
        first.got.forEach((g, i) => {
          if (g !== w.expect[i])
            wrong.push(
              `${w.id} ${w.days}일 ${FORM_NAME[form]} — 쿼리 ${i + 1}의 결과가 ⓒ와 다름`,
            )
        })
        for (let k = 0; k < WARMUP; k += 1) await once()
        /** @type {number[]} */
        const ms = []
        for (let k = 0; k < RUNS; k += 1) ms.push((await once()).ms)
        // 실행 계획 — 쿼리마다 한 번 · 맨 위 노드는 가장 오래 걸린 쿼리의 것
        let top = ""
        let slow = -1
        plans.push(`## ${w.id} · ${w.days}일 · ${FORM_NAME[form]}`, "")
        for (const [i, t] of w.taken.entries()) {
          /** @type {Record<string, string>[]} */
          const rows = await db.$queryRawUnsafe(
            `EXPLAIN (ANALYZE, BUFFERS) ${texts[i]}`,
            ...t.values,
          )
          const lines = rows.map((r) => String(Object.values(r)[0]))
          const head = lines[0] ?? ""
          const at = /actual time=[\d.]+\.\.([\d.]+)/.exec(head)
          const took = at ? Number(at[1]) : 0
          if (took > slow) {
            slow = took
            top = head.replace(/\s+\(cost=.*$/, "").trim()
          }
          plans.push(`쿼리 ${i + 1}`, "", "```text", ...lines, "```", "")
        }
        results.push({
          id: w.id,
          title: w.title,
          days: w.days,
          form,
          first: first.ms,
          ...summarize(ms),
          top,
        })
        say(`   ${w.id} ${w.days}일 p50 ${summarize(ms).p50.toFixed(1)}ms`)
      }
    }
    if (wrong.length) {
      result([
        `판정: 실패 — 측정 무효 ${wrong.length}건(원본 바로 합의 결과가 앱 읽기 함수와 다름)`,
        ...wrong.map((x) => `- ${x}`),
        "README 절은 고치지 않음",
      ])
      throw new Error(wrong.join(" / "))
    }
    say("5. 기록 쓰기")
    /** @type {{ tablename: string, indexname: string, indexdef: string }[]} */
    const idx = await db.$queryRawUnsafe(
      "SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename IN ('raw_record', 'current_version', 'daily_total', 'daily_group_total') ORDER BY 1, 2",
    )
    /** @type {{ t: string, n: bigint }[]} */
    const sizes = await db.$queryRawUnsafe(
      "SELECT 'current_version' AS t, count(*) AS n FROM current_version UNION ALL SELECT 'daily_total', count(*) FROM daily_total UNION ALL SELECT 'daily_group_total', count(*) FROM daily_group_total",
    )
    let docker = "확인 못 함"
    try {
      docker = `Docker ${execFileSync("docker", ["version", "--format", "{{.Server.Version}}"], { encoding: "utf8" }).trim()}`
    } catch {
      // 기록에 「확인 못 함」으로 남김
    }
    const salesSum = Object.values(s.bySource).reduce((a, x) => a + x, 0)
    const mean = (/** @type {(d: string) => boolean} */ f) => {
      const xs = DAY_LIST.filter(f).map((d) => s.byDay[d] ?? 0)
      return xs.reduce((a, x) => a + x, 0) / xs.length
    }
    const plain = mean((d) => !isWeekend(d) && !isMonthStart(d))
    const lines = Object.values(s.productLines).reduce((a, x) => a + x, 0)
    const pct = (/** @type {number} */ x) => `${(x * 100).toFixed(2)}%`
    const counts = [
      {
        label: "판매 원본(줄 = 그 곳의 판매 한 건)",
        value: salesSum.toLocaleString("ko-KR"),
      },
      ...SALES_CODES.map((c) => ({
        label: `　${c}`,
        value: `${(s.bySource[c] ?? 0).toLocaleString("ko-KR")}(브랜드 b1 ${(s.byBrand[`${c}|b1`] ?? 0).toLocaleString("ko-KR")} · b2 ${(s.byBrand[`${c}|b2`] ?? 0).toLocaleString("ko-KR")})`,
      })),
      { label: "날", value: `${Object.keys(s.byDay).length}일` },
      {
        label: "토 · 일 배수(평일 대비)",
        value: (mean((d) => isWeekend(d) && !isMonthStart(d)) / plain).toFixed(
          3,
        ),
      },
      {
        label: "월초 사흘 배수(평일 대비)",
        value: (mean((d) => !isWeekend(d) && isMonthStart(d)) / plain).toFixed(
          3,
        ),
      },
      { label: "P 주문 취소 비율", value: pct(s.pCancelled / s.pOrders) },
      {
        label: "상품 줄 · 나온 상품",
        value: `${lines.toLocaleString("ko-KR")}줄 · ${Object.keys(s.productLines).length}개`,
      },
      {
        label: "1위 상품 몫(지프 s = 1.1 기대)",
        value: `${pct((s.productLines[KEYS.product] ?? 0) / lines)}(${pct(ZIPF_P[0] ?? 0)})`,
      },
      ...Object.entries(s.adRows).map(([c, n]) => ({
        label: `광고 줄 ${c}`,
        value: n.toLocaleString("ko-KR"),
      })),
      ...sizes.map((x) => ({
        label: `${x.t} 줄`,
        value: Number(x.n).toLocaleString("ko-KR"),
      })),
      { label: "집계 견줌 SQL", value: "0줄" },
    ]
    // 한국 시각 「2026-12-22 19:30:05」(런타임 날짜 꼴 함수를 쓰지 않음 — 판마다 글이 달라짐)
    const at = new Date(Date.now() + 9 * 3_600_000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ")
    const cpu = cpus()
    const record = {
      fingerprint,
      at: `${at} KST`,
      env: {
        os: `${type()} ${release()}`,
        cpu: `${cpu[0]?.model ?? "?"} × ${cpu.length}`,
        memory: `${(totalmem() / 2 ** 30).toFixed(1)}GiB`,
        node: process.version,
        postgres,
        docker,
      },
      seed: SEED,
      endDay: END_DAY,
      days: DAYS,
      counts,
      indexes: idx.map((i) => ({
        table: i.tablename,
        name: i.indexname,
        def: i.indexdef,
      })),
      queries: work
        .filter((w) => w.days === PERIODS[0])
        .map((w) => ({
          id: w.id,
          title: w.title,
          sql: w.taken.map((t) => t.text),
        })),
      rawSql: { daily: RAW_DAILY, groups: RAW_GROUPS },
      results,
    }
    mkdirSync(join(ROOT, "docs/perf"), { recursive: true })
    writeFileSync(
      PLANS,
      `# 성능 기록 — 실행 계획 전문\n\n\`pnpm perf\`가 다시 씀(잰 코드 지문 \`${fingerprint}\` · ${record.at}) — 손으로 고치지 않음. 요약 · 숫자는 [README 「성능 기록」](../../README.md#성능-기록--주문-30만-건).\n\n${plans.join("\n")}\n`,
    )
    const readme = readFileSync(README, "utf8")
    writeFileSync(README, withSection(readme, renderSection(record)))
    result([
      `판정: 통과 — 경우 ${work.length / PERIODS.length} × 기간 ${PERIODS.length} × 꼴 ${FORMS.length} · 결과 숫자 = 앱 읽기 함수 · README 절 다시 씀`,
      `잰 코드 지문 ${fingerprint} · 데이터 지문 ${print}`,
      "",
      "경우 | 기간 | 꼴 | 첫 회 | p50 | p95 | 최소 | 최대 (ms)",
      ...results.map(
        (m) =>
          `${m.id} | ${m.days}일 | ${FORM_NAME[m.form]} | ${m.first.toFixed(2)} | ${m.p50.toFixed(2)} | ${m.p95.toFixed(2)} | ${m.min.toFixed(2)} | ${m.max.toFixed(2)}`,
      ),
    ])
    expect(wrong).toEqual([])
  } finally {
    // 인덱스는 늘 되살려 둠(다음 실행 · 데이터 판정이 앱과 같은 상태에서)
    await db
      .$executeRawUnsafe(
        RAW_INDEX.create.replace("CREATE INDEX", "CREATE INDEX IF NOT EXISTS"),
      )
      .catch(() => {})
    await db.$disconnect()
  }
})
