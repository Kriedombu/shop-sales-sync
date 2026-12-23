#!/usr/bin/env node
// 브라우저 점검 — 「브라우저에서만 자주 생기는 문제」 목록(계획 browser-checklist.md · 팩토리 원문) × 엔진 셋(Chromium · Firefox · WebKit).
// 점검만 한다(고치지 않는다). 결과: <BC_OUT>/summary.md(점검 × 엔진 표 · 줄마다 판정) · results.json · 캡처 그림.
// 차례: 점검용 DB 둘(sss_bc_a · sss_bc_b — 게이트의 시험 DB와 따로) 새로 → 빌드한 앱 next start(http) → HTTPS 중계(tls-proxy.mjs) → 엔진마다 점검.
// 빌드는 하지 않는다 — pnpm verify:browser(scripts/verify-run.sh browser)가 먼저 빌드한다.
// 환경 변수: ENGINES(기본 「chromium firefox webkit」) · ONLY(점검 이름 앞부분 · 쉼표 · 「콘솔」을 넣으면 콘솔 오류 줄도) · LIMITS=0(한계 안 씀) · BC_INJECT(위반 주입) · BC_OUT
// 종료 코드: 결함 · 확인 못 함이 하나라도 있으면 1
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { randomBytes } from "node:crypto"
import * as pw from "playwright"
import { prepareLocal } from "../db/local.mjs"
import { startServer } from "../../test/e2e/server.mjs"
import { startTlsProxy } from "./tls-proxy.mjs"
import { kit, short } from "./kit.mjs"
import { classify, exitCode, table } from "./limits.mjs"
import { CHECKS } from "./checks.mjs"
import { prepareData } from "./prepare.mjs"

const ROOT = join(import.meta.dirname, "../..")
const OUT = process.env.BC_OUT ?? join(ROOT, ".test-tmp/browser-check")
const ENGINES = (process.env.ENGINES ?? "chromium firefox webkit")
  .split(/[\s,]+/)
  .filter(Boolean)
const ONLY = (process.env.ONLY ?? "")
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean)
const HTTP_PORT = 3975
const HTTPS_PORT = 3976
export const BC_TARGETS = [
  { tenant: "a", db: "sss_bc_a", role: "sss_bc_a_app" },
  { tenant: "b", db: "sss_bc_b", role: "sss_bc_b_app" },
]

async function main() {
  for (const e of ENGINES)
    if (!["chromium", "firefox", "webkit"].includes(e))
      throw new Error(`모르는 엔진: ${e}`)
  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(OUT, { recursive: true })
  const t0 = Date.now()
  const env = await prepareLocal({ targets: BC_TARGETS, fresh: true })
  const httpsBase = `https://127.0.0.1:${HTTPS_PORT}`
  const srv = await startServer({
    port: HTTP_PORT,
    tenantEnv: env,
    extraEnv: {
      APP_ORIGIN: httpsBase,
      MOCK_BASE_URL: `http://127.0.0.1:${HTTP_PORT}`, // 앱 → 같은 앱의 모의 서버(서버끼리 · http)
      MOCK_ADMIN_KEY: randomBytes(24).toString("hex"),
      TZ: "UTC", // 운영 서버처럼 — 브라우저는 Asia/Seoul
    },
  })
  const px = await startTlsProxy({ port: HTTPS_PORT, target: srv.base })
  /** @type {import("./limits.mjs").Result[]} */
  const results = []
  /** @type {Record<string, string[]>} */
  const consoleErrors = {}
  try {
    // 점검 앞 데이터(화면마다 볼 것) — Chromium 하나로 한 번
    const pb = await pw.chromium.launch()
    const data = await prepareData({
      url: env.DATABASE_URL_A,
      browser: pb,
      base: httpsBase,
      login: kit({
        browser: pb,
        base: httpsBase,
        engine: "chromium",
        errors: [],
      }).login,
    }).finally(() => pb.close())
    console.log(
      `준비: 연결 ${data.conn} · 파일 ${data.file} · 작업 ${data.job}`,
    )
    for (const engine of ENGINES) {
      const browser = await pw[/** @type {"chromium"} */ (engine)].launch()
      /** @type {string[]} */
      const errors = []
      const k = kit({ browser, base: httpsBase, engine, errors })
      /** @param {string} id @param {import("./limits.mjs").Verdict} v0 @param {string} d0 */
      const rec = (id, v0, d0) => {
        const { verdict, detail } = classify(id, engine, v0, d0)
        results.push({ id, engine, verdict, detail })
        console.log(`${id} [${engine}] ${verdict} — ${detail}`)
      }
      const ctx = {
        ...k,
        engine,
        base: httpsBase,
        out: OUT,
        rec,
        devices: pw.devices,
        data,
        url: env.DATABASE_URL_A,
        stderr: srv.stderr,
      }
      for (const c of CHECKS) {
        if (ONLY.length && !ONLY.some((x) => c.id.startsWith(x))) continue
        if (c.engines && !c.engines.includes(engine)) continue
        try {
          await c.run(ctx)
        } catch (e) {
          rec(c.id, "확인 못 함", short(e))
        }
      }
      const uniq = [...new Set(errors)]
      consoleErrors[engine] = uniq
      // ONLY에 「콘솔」을 넣으면 고른 점검이 낸 콘솔 오류도 적는다(주입 시험용)
      if (!ONLY.length || ONLY.some((x) => "콘솔 오류".startsWith(x)))
        rec(
          "콘솔 오류",
          uniq.length ? "결함" : "통과",
          uniq.length
            ? `${errors.length}건(서로 다른 것 ${uniq.length}): ${uniq.slice(0, 5).join(" | ")}`
            : "없음(일부러 끊은 점검은 따로 셈)",
        )
      await browser.close()
    }
  } finally {
    await px.stop()
    await srv.stop()
  }
  const code = exitCode(results)
  const lines = results.map(
    (r) =>
      `- ${r.id} [${r.engine}] ${r.verdict === "결함" ? "**결함**" : r.verdict} — ${r.detail}`,
  )
  const head = `판정: ${code === 0 ? "통과" : "결함 · 확인 못 함 있음"} · 엔진 ${ENGINES.join(" · ")} · ${Math.round((Date.now() - t0) / 1000)}초${ONLY.length ? ` · ONLY ${ONLY.join(",")}` : ""}${process.env.LIMITS === "0" ? " · LIMITS=0" : ""}${process.env.BC_INJECT ? ` · 주입 ${process.env.BC_INJECT}` : ""}`
  writeFileSync(
    join(OUT, "summary.md"),
    [head, "", table(results, ENGINES), "", ...lines, ""].join("\n"),
  )
  writeFileSync(
    join(OUT, "results.json"),
    JSON.stringify({ results, consoleErrors }, null, 2),
  )
  console.log(head)
  console.log(`결과: ${join(OUT, "summary.md")}`)
  return code
}

process.exitCode = await main().catch((e) => {
  console.error(`브라우저 점검이 멈춤: ${e?.stack ?? e}`)
  return 2
})
