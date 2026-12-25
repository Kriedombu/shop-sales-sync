// pnpm sql:plans의 본체(먼저 순서 10 · 결정 D-040) — 사람이 돌린다(scripts/sql/plans.sh가 빌드 · DB · 결과 파일 · 알림).
// 1. 확인용 DB를 새로 만들고 모의 서버에서 모든 계정을 5주 받음 + 관리자 액션으로 비용 · 목표 · 손 입력(demo:sales와 같은 준비)
// 2. 경우 목록(test/sql-catalog.mjs)을 앱의 읽기 함수로 한 번 돌려 SQL 글 · 값을 붙잡음(이 한 바퀴가 예열)
// 3. 쿼리마다 같은 글 · 같은 값으로 EXPLAIN (ANALYZE, BUFFERS) — Prisma로 보내 값의 꼴이 앱과 같다
// 4. README.md의 「지표 SQL과 실행 계획」 절(표시 둘 사이)만 다시 씀 — 없으면 끝에 붙이고, README가 없으면 만든다
// vitest로 도는 까닭: 목록이 앱의 TypeScript 읽기 함수를 그대로 불러야 해서(vitest.sql.config.mjs)
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { arch, cpus, release, totalmem, type } from "node:os"
import { join } from "node:path"
import { expect, it } from "vitest"
import { collectSql, sqlCases } from "../../test/sql-catalog.mjs"
import { say, startDemo } from "../demo/kit.mjs"
import { kst, prepareSalesData } from "../demo/sales-data.mjs"
import {
  MARK_END,
  MARK_START,
  renderSection,
  sectionOf,
  sqlFingerprint,
} from "./readme.mjs"

const ROOT = join(import.meta.dirname, "../..")
const README = join(ROOT, "README.md")
const PORT = 3989
const TABLES = [
  "source_account",
  "collect_job",
  "job_event",
  "trigger_log",
  "raw_record",
  "current_version",
  "daily_total",
  "daily_group_total",
  "cost_rate",
  "sales_target",
]

it(
  "지표 SQL 실행 계획을 떠 README 절을 다시 씀",
  { timeout: 1800000 },
  async () => {
    const d = await startDemo(PORT)
    try {
      const today = kst(Date.now())
      const data = await prepareSalesData(d, today)
      // 거르기 값은 실제 있는 키 — 기간 안에서 줄이 가장 많은 상품 · 캠페인
      const top = async (/** @type {string} */ kind) => {
        const [r] = await d.sql(
          `SELECT group_key AS k FROM daily_group_total WHERE group_kind = $1::group_kind AND business_day BETWEEN $2::date AND $3::date
          GROUP BY group_key ORDER BY count(*) DESC, group_key LIMIT 1`,
          [kind, data.from, data.to],
        )
        if (!r) throw new Error(`기간 안에 ${kind} 줄이 없음`)
        return /** @type {string} */ (r.k)
      }
      const keys = {
        product: await top("product"),
        campaign: await top("campaign"),
      }
      say(`\n3. 거르기 값: 상품 ${keys.product} · 캠페인 ${keys.campaign}`)

      const caught = await collectSql(d.db, sqlCases(today, keys))
      const empty = caught
        .filter((c) => c.queries.length === 0)
        .map((c) => c.id)
      expect(empty, "SQL을 하나도 보내지 않은 경우").toEqual([])
      say(
        `4. 앱의 읽기 함수로 경우 ${caught.length}개를 돌려 SQL ${caught.reduce((a, c) => a + c.queries.length, 0)}개를 붙잡음(예열)`,
      )

      const cases = []
      for (const c of caught) {
        const queries = []
        for (const q of c.queries) {
          const rows = /** @type {Record<string, string>[]} */ (
            await d.db.$queryRawUnsafe(
              `EXPLAIN (ANALYZE, BUFFERS) ${q.text}`,
              ...q.values,
            )
          )
          const plan = rows.map((r) => Object.values(r)[0]).join("\n")
          const ms = /Execution Time: ([\d.]+) ms/.exec(plan)
          if (!ms) throw new Error(`${c.id}: 실행 시간이 계획에 없음`)
          queries.push({ ...q, plan, ms: Number(ms[1]) })
        }
        cases.push({ ...c, queries })
        say(
          `   ${c.id}: 쿼리 ${queries.length} · ${queries.map((q) => `${q.ms.toFixed(2)}ms`).join(" · ")}`,
        )
      }

      const [{ v }] = await d.sql(
        "SELECT current_setting('server_version') AS v",
      )
      /** @type {Record<string, number>} */
      const rows = {}
      for (const t of TABLES)
        rows[t] = (await d.sql(`SELECT count(*)::int AS n FROM ${t}`))[0].n
      const now = new Date(Date.now() + 9 * 3600000)
        .toISOString()
        .slice(0, 16)
        .replace("T", " ")
      const section = renderSection({
        env: {
          measuredAt: `${now} (한국 시각)`,
          server: `PostgreSQL ${v} · 로컬 Docker 컨테이너`,
          // 기계 이름 · 사용자 이름 · CPU 제품명은 싣지 않는다(공개 레포)
          machine: `${arch()} · 논리 코어 ${cpus().length} · 메모리 ${Math.round(totalmem() / 2 ** 30)}GiB · ${type()}${/WSL/i.test(release()) ? "(WSL2)" : ""}`,
          rows,
          fingerprint: sqlFingerprint(),
          data: `모의 계정 전부(판매 · 광고 · 정산서 · 은행)을 5주 받음(원본 ${data.raw.toLocaleString("en-US")}줄) · 관리자 액션으로 비용 ${data.costs.length}줄 · 목표 2줄 · 파일 곳 손 입력 ${data.manualRows.length}줄(pnpm demo:sales와 같은 준비) · 기간 ${data.from} – ${data.to}`,
        },
        cases,
      })
      const old = existsSync(README) ? readFileSync(README, "utf8") : null
      const next =
        old === null
          ? `# shop-sales-sync\n\n${section}\n`
          : sectionOf(old) === null
            ? `${old.replace(/\s*$/, "")}\n\n${section}\n`
            : old.slice(0, old.indexOf(MARK_START)) +
              section +
              old.slice(old.indexOf(MARK_END) + MARK_END.length)
      writeFileSync(README, next)
      say(
        `5. README.md 절을 다시 씀(${old === null ? "새로 만듦" : sectionOf(old) === null ? "끝에 붙임" : "표시 사이만 바꿈"}) — 서식은 plans.sh가 prettier로 맞춤`,
      )
    } finally {
      await d.stop()
    }
  },
)
