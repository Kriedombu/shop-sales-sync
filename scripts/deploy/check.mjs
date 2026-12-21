// pnpm check:deploy의 본체(먼저 순서 11 · 결정 D-041 · 원문 「배포 뒤 공개 주소에서 확인한다」) — scripts/deploy/run.sh가
// `node --env-file=<비밀 파일>`로 부른다. 연결 정보 · 비밀 값은 찍지 않는다. 결과는 판정 · 지문(해시 · 줄 수)뿐.
//   before  배포 바로 앞: 고객사 DB마다 지문(표마다 줄 수 · 내용 해시)을 .test-tmp/deploy-before.json에 남김
//   after   배포 바로 뒤: 지문을 다시 떠 견줌(D5) → 공개 주소로 D1 – D4 · D6 → 서버 로그(D4)
//   (after 끝) 에이전트 줄 A1 – A5(scripts/deploy/agent-check.mjs · 뒤 순서 12-G) — 데이터를 바꾸므로 D5 지문 뒤에 돈다
//   agent   에이전트 줄만 다시(A1 – A5)
//   cron    배포 뒤 첫 예약(한국 06 · 18시 ± 59분) 다음: 예약 기록 · 작업이 실제로 생겼는지(P5) · 사고 넷의 운영 데이터 검사(incidents.mjs)
//           · 입금 대조 결과 · 건수 · 합계 대사(recon-check.mjs)
// 공개 주소는 scripts/deploy/target.mjs(DEPLOY_URL로 바꿀 수 있음 — 로컬 next start에 미리 돌려 볼 때)
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import pg from "pg"
import puppeteer from "puppeteer"
import { readTenants } from "../../lib/db/tenants.mjs"
import { agentChecks } from "./agent-check.mjs"
import { runIncidentChecks } from "./incidents.mjs"
import { runReconChecks } from "./recon-check.mjs"
import { LOAD_ERROR, jobPage, mainPages, runtimeLogs } from "./judge.mjs"
import { PROJECT, PROD_URL } from "./target.mjs"

const ROOT = join(import.meta.dirname, "../..")
const OUT = join(ROOT, ".test-tmp")
const BEFORE = join(OUT, "deploy-before.json")
const MODE = process.argv[2] ?? ""
const BASE = (process.env.DEPLOY_URL ?? PROD_URL).replace(/\/$/, "")
const tenants = readTenants(process.env)
const say = (/** @type {string} */ s) => console.log(s)

// ── 지문: 수집 데이터 · 설정 표. 로그인 · 내보내기가 쓰는 표(session · operator_action · notification_read)와
//    로그인마다 바뀌는 칸이 있는 operator(last_seen_at)는 뺀다
const DATA_TABLES = [
  "brand",
  "source_account",
  "raw_record",
  "current_version",
  "version_conflict",
  "daily_total",
  "daily_group_total",
  "cost_rate",
  "sales_target",
  "trigger_log",
  "collect_job",
  "job_event",
  // 뒤 순서 13 입금 대조(다시 셈 · 사람 처리 — 배포가 바꾸면 안 됨)
  "recon_case",
  "recon_link",
  "recon_event",
]

/** @param {string} url @param {(c: pg.Client) => Promise<any>} f */
async function withDb(url, f) {
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  try {
    return await f(c)
  } finally {
    await c.end()
  }
}

/** 고객사 하나의 지문 — 표마다 줄 수 + 줄 해시들을 정렬해 이은 해시 */
async function fingerprint(
  /** @type {import("../../lib/db/tenants.mjs").TenantConfig} */ t,
) {
  return withDb(t.databaseUrl, async (c) => {
    /** @type {Record<string, { rows: number, hash: string }>} */
    const tables = {}
    for (const name of DATA_TABLES) {
      const r = await c.query(
        `SELECT count(*)::int AS rows,
                md5(coalesce(string_agg(md5(x::text), '' ORDER BY md5(x::text)), '')) AS hash
           FROM public.${name} x`,
      )
      tables[name] = r.rows[0]
    }
    const last = await c.query(
      "SELECT max(received_at) AS at FROM trigger_log WHERE kind = 'cron'",
    )
    return { tables, lastCron: last.rows[0].at?.toISOString() ?? null }
  })
}

/** @typedef {{ id: string, ok: boolean, detail: string }} Verdict */
/** @type {Verdict[]} */
const verdicts = []
const check = (
  /** @type {string} */ id,
  /** @type {boolean} */ ok,
  /** @type {string} */ detail,
) => {
  verdicts.push({ id, ok, detail })
  say(`  ${ok ? "✓" : "✗"} ${id} — ${detail}`)
}

// ── HTTP 도우미(쿠키는 __Host-sid 하나)
/** @param {string} account */
async function login(account) {
  const r = await fetch(`${BASE}/api/session`, {
    method: "POST",
    redirect: "manual",
    headers: {
      Origin: BASE,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ account }),
  })
  const cookie =
    r.headers
      .getSetCookie()
      .find((c) => c.startsWith("__Host-sid="))
      ?.split(";")[0]
      .slice("__Host-sid=".length) ?? ""
  return { status: r.status, cookie }
}
/** @param {string} path @param {string} [cookie] @param {RequestInit} [init] */
const get = (path, cookie, init = {}) =>
  fetch(`${BASE}${path}`, {
    redirect: "manual",
    ...init,
    headers: {
      ...(cookie ? { Cookie: `__Host-sid=${cookie}` } : {}),
      ...(init.headers ?? {}),
    },
  })
const toLogin = (/** @type {Response} */ r) =>
  r.status >= 300 &&
  r.status < 400 &&
  (r.headers.get("location") ?? "").includes("/login")

async function httpChecks() {
  /** @type {Record<string, string>} */
  const cookies = {}
  // D1 DB 연결과 조회 — 고객사마다 로그인 → 자기 DB의 최근 작업이 사건 줄 페이지에 보임 · 통합 매출에 오류 글 없음
  say("\nD1 DB 연결과 조회")
  /** @type {Record<string, string>} */
  const lastJob = {}
  for (const t of tenants) {
    const l = await login(`demo-${t.id}`)
    check(
      `D1 ${t.id} 로그인`,
      l.status === 303 && l.cookie.length > 0,
      `상태 ${l.status} · 쿠키 ${l.cookie ? "받음" : "없음"}`,
    )
    cookies[t.id] = l.cookie
    lastJob[t.id] = await withDb(
      t.databaseUrl,
      async (c) =>
        (
          await c.query(
            "SELECT id::text FROM collect_job ORDER BY created_at DESC LIMIT 1",
          )
        ).rows[0]?.id ?? "",
    )
    const home = await get("/", l.cookie)
    const html = await home.text()
    check(
      `D1 ${t.id} 통합 매출`,
      home.status === 200 && !LOAD_ERROR.test(html),
      `상태 ${home.status}${LOAD_ERROR.test(html) ? " · 「불러오지 못했습니다」 있음" : ""}`,
    )
    // 작업 ID는 주소에서 그대로 페이지 데이터에 실리므로 ID 글자가 아니라 화면 글로 가른다(judge.mjs)
    const job = await get(`/collect/jobs/${lastJob[t.id]}`, l.cookie)
    const shown = jobPage(await job.text())
    check(
      `D1 ${t.id} 최근 작업(DB에서 고른 ID)이 화면에`,
      job.status === 200 && lastJob[t.id] !== "" && shown === "shown",
      `상태 ${job.status} · ${lastJob[t.id] ? `화면 ${shown}` : "DB에 작업 없음"}`,
    )
  }

  // D6 다른 고객사 · 비밀 값 없는 예약
  say("\nD6 거절")
  const [ta, tb] = tenants
  if (ta && tb) {
    const other = await get(`/collect/jobs/${lastJob[tb.id]}`, cookies[ta.id])
    const seen = jobPage(await other.text())
    check(
      `D6 ${ta.id} 세션으로 ${tb.id}의 작업`,
      lastJob[tb.id] !== "" && seen === "notFound",
      `상태 ${other.status} · 화면 ${seen}${seen === "notFound" ? "(찾을 수 없음)" : "(틀림)"}`,
    )
    const s = cookies[ta.id]
    const swapped = await get("/", `${tb.id}.${s.slice(s.indexOf(".") + 1)}`)
    check(
      `D6 ${ta.id} 쿠키의 고객사 표시만 ${tb.id}로`,
      toLogin(swapped),
      `상태 ${swapped.status} → ${swapped.headers.get("location") ?? "(없음)"}`,
    )
  }
  for (const [label, init] of /** @type {[string, RequestInit][]} */ ([
    ["비밀 없음 GET", {}],
    ["비밀 없음 POST", { method: "POST" }],
    ["틀린 비밀", { headers: { Authorization: "Bearer wrong" } }],
  ])) {
    const r = await get("/api/cron/collect", undefined, init)
    check(`D6 예약 주소 ${label}`, r.status === 401, `상태 ${r.status}`)
  }
  const evil = await fetch(`${BASE}/api/session`, {
    method: "POST",
    redirect: "manual",
    headers: {
      Origin: "https://evil.example",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ account: "demo-a" }),
  })
  check("D6 다른 출처의 로그인", evil.status === 403, `상태 ${evil.status}`)

  // D3 정상과 예외 응답
  say("\nD3 예외 응답")
  const c = cookies[tenants[0].id]
  for (const [
    label,
    path,
    want,
    cookie,
  ] of /** @type {[string, string, (r: Response) => boolean, string | undefined][]} */ ([
    ["세션 없이 통합 매출 → 로그인으로", "/", toLogin, undefined],
    [
      "세션 없이 내보내기 → 401",
      "/api/export/channels?format=csv",
      (r) => r.status === 401,
      undefined,
    ],
    ["없는 주소 → 404", "/no-such-page", (r) => r.status === 404, c],
    [
      "없는 표 내보내기 → 400",
      "/api/export/nope?format=csv",
      (r) => r.status === 400,
      c,
    ],
    [
      "틀린 형식 내보내기 → 400",
      "/api/export/channels?format=pdf",
      (r) => r.status === 400,
      c,
    ],
    [
      "시안 견본 → 404(운영에서 닫힘)",
      "/design/sian",
      (r) => r.status === 404,
      c,
    ],
    [
      "배치 견본 → 404(운영에서 닫힘)",
      "/layout-preview",
      (r) => r.status === 404,
      c,
    ],
    [
      "채널별 내보내기 → 200 CSV",
      "/api/export/channels?format=csv",
      (r) =>
        r.status === 200 &&
        (r.headers.get("content-type") ?? "").includes("csv"),
      c,
    ],
  ])) {
    const r = await get(path, cookie)
    check(`D3 ${label}`, want(r), `상태 ${r.status}`)
  }

  // D2 주요 시나리오 + D4 브라우저 콘솔 — 실제 Chrome으로 쪽마다 열고 콘솔 오류 · 페이지 오류 · 5xx 응답을 셈
  say("\nD2 주요 시나리오 · D4 브라우저 콘솔")
  const pages = mainPages(lastJob[tenants[0].id])
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    /** @type {string[]} */
    let problems = []
    page.on("console", (m) => {
      if (m.type() === "error") problems.push(`콘솔: ${m.text().slice(0, 160)}`)
    })
    page.on("pageerror", (e) =>
      problems.push(`페이지 오류: ${String(e).slice(0, 160)}`),
    )
    page.on("response", (r) => {
      if (r.status() >= 500) problems.push(`응답 ${r.status()} ${r.url()}`)
    })
    await page.setCookie({
      name: "__Host-sid",
      value: c,
      url: BASE,
      secure: BASE.startsWith("https"),
      httpOnly: true,
      sameSite: "Lax",
    })
    for (const p of pages) {
      problems = []
      const r = await page.goto(`${BASE}${p}`, {
        waitUntil: "networkidle2",
        timeout: 60000,
      })
      const text = await page.evaluate(() => document.body.innerText)
      if (LOAD_ERROR.test(text)) problems.push("「불러오지 못했습니다」")
      check(
        `D2 ${p}`,
        r?.status() === 200 &&
          problems.length === 0 &&
          !page.url().includes("/login"),
        `상태 ${r?.status()}${problems.length ? ` · ${problems.slice(0, 3).join(" · ")}` : " · 콘솔 오류 0"}`,
      )
    }
    // 로그아웃(화면 단추와 같은 요청) → 그 세션으로는 다시 못 들어감
    const out = await fetch(`${BASE}/api/session/logout`, {
      method: "POST",
      redirect: "manual",
      headers: { Origin: BASE, Cookie: `__Host-sid=${c}` },
    })
    const after = await get("/", c)
    check(
      "D2 로그아웃 뒤 같은 세션 → 로그인으로",
      out.status < 400 && toLogin(after),
      `로그아웃 ${out.status} · 다시 ${after.status}`,
    )
  } finally {
    await browser.close()
  }
}

/** D4 서버 로그 — 확인을 시작한 뒤 운영 런타임 로그의 오류 · 치명 줄(Vercel CLI · 값은 그대로 찍지 않고 앞 120자) */
function serverLogs(/** @type {string} */ since) {
  say("\nD4 서버 로그")
  const r = spawnSync(
    "vercel",
    [
      "logs",
      "--project",
      PROJECT,
      "-e",
      "production",
      "--since",
      since,
      "--query",
      "level:error OR level:fatal",
      "--json",
      "-n",
      "200",
    ],
    { cwd: ROOT, encoding: "utf8", timeout: 120000 },
  )
  if (r.status !== 0) {
    check("D4 서버 로그 읽기", false, `vercel logs 종료 코드 ${r.status}`)
    return
  }
  // 한 줄은 {"type":"log","data":{…}} — 모르는 꼴이 섞이면 읽지 못한 것으로 실패(judge.mjs · R-073)
  const { records: lines, unknown } = runtimeLogs(r.stdout)
  check(
    "D4 서버 로그 읽기",
    unknown === 0,
    unknown === 0 ? "꼴 맞음" : `모르는 꼴 ${unknown}줄`,
  )
  check(
    "D4 서버 로그 오류 · 치명 줄",
    lines.length === 0,
    lines.length === 0
      ? "0줄"
      : `${lines.length}줄 — ${lines
          .slice(0, 3)
          .map(
            (x) => `${x.requestPath ?? ""} ${String(x.message).slice(0, 120)}`,
          )
          .join(" · ")}`,
  )
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  say(`대상 ${BASE} · 고객사 ${tenants.map((t) => t.id).join(" · ")}`)
  if (MODE === "before") {
    /** @type {Record<string, unknown>} */
    const fp = {}
    for (const t of tenants) fp[t.id] = await fingerprint(t)
    writeFileSync(
      BEFORE,
      JSON.stringify({ at: new Date().toISOString(), fp }, null, 2),
    )
    for (const [id, f] of Object.entries(fp))
      say(
        `  ${id}: ${Object.entries(/** @type {any} */ (f).tables)
          .map(([n, v]) => `${n} ${/** @type {any} */ (v).rows}`)
          .join(" · ")}`,
      )
    say(`판정: 지문 남김 — ${BEFORE.replace(ROOT + "/", "")}(이제 배포)`)
    return 0
  }
  if (MODE === "after") {
    const since = new Date(Date.now() - 60000).toISOString()
    say("\nD5 배포 전후 데이터")
    if (!existsSync(BEFORE))
      check("D5 앞 지문", false, "없음 — 배포 앞에 pnpm check:deploy before")
    else {
      const before = JSON.parse(readFileSync(BEFORE, "utf8"))
      for (const t of tenants) {
        const now = await fingerprint(t)
        const was = before.fp[t.id]
        const diff = DATA_TABLES.filter(
          (n) =>
            JSON.stringify(now.tables[n]) !== JSON.stringify(was?.tables?.[n]),
        )
        const cronBetween = now.lastCron !== (was?.lastCron ?? null)
        check(
          `D5 ${t.id} 표 ${DATA_TABLES.length}개`,
          diff.length === 0,
          diff.length === 0
            ? "줄 수 · 내용 해시 모두 같음"
            : `다름: ${diff.map((n) => `${n} ${was?.tables?.[n]?.rows} → ${now.tables[n].rows}`).join(" · ")}${cronBetween ? " — 사이에 예약이 돎(예약 시각을 피해 다시)" : ""}`,
        )
      }
    }
    await httpChecks()
    await agentChecks({ base: BASE, tenant: tenants[0], withDb, check, say })
    await new Promise((r) => setTimeout(r, 20000)) // 로그가 모이는 시간
    serverLogs(since)
  } else if (MODE === "agent") {
    await agentChecks({ base: BASE, tenant: tenants[0], withDb, check, say })
  } else if (MODE === "cron") {
    say("\nP5 배포 뒤 예약")
    const since = existsSync(BEFORE)
      ? JSON.parse(readFileSync(BEFORE, "utf8")).at
      : new Date(Date.now() - 86400000).toISOString()
    for (const t of tenants) {
      /** @type {{ received_at: Date, outcome: string, enqueued: number, schedule_header: string | null, jobs: number, done: number }[]} */
      const rows = await withDb(
        t.databaseUrl,
        async (c) =>
          (
            await c.query(
              `SELECT l.received_at, l.outcome::text, l.enqueued, l.schedule_header,
                    count(j.id)::int AS jobs, count(j.id) FILTER (WHERE j.status = 'done')::int AS done
               FROM trigger_log l LEFT JOIN collect_job j ON j.trigger_id = l.id
              WHERE l.kind = 'cron' AND l.received_at > $1
              GROUP BY l.id ORDER BY l.received_at`,
              [since],
            )
          ).rows,
      )
      check(
        `P5 ${t.id} 배포 뒤 예약 기록`,
        rows.length > 0 && rows.every((r) => r.outcome === "ok"),
        rows.length === 0
          ? "없음(예약 시각 ± 59분 뒤 다시)"
          : rows
              .map(
                (r) =>
                  `${r.received_at.toISOString()} ${r.outcome} · 넣은 작업 ${r.enqueued} · 끝남 ${r.done}/${r.jobs} · ${String(r.schedule_header ?? "").slice(0, 40)}`,
              )
              .join(" / "),
      )
    }
    // 사고 넷의 운영 데이터 검사(재현 기록 R-101 – R-104 「배포 뒤 확인」 — scripts/deploy/incidents.mjs)
    say("\n사고 넷 — 운영 데이터")
    for (const t of tenants) {
      const results = await withDb(t.databaseUrl, (c) =>
        runIncidentChecks(c, since),
      )
      for (const r of results)
        check(`${r.incident} ${t.id} ${r.label}`, r.ok, r.detail)
    }
    // 입금 대조 — 예약이 은행 · 정산서를 받은 뒤 결과 · 건수 · 합계 대사(scripts/deploy/recon-check.mjs · 뒤 순서 13-G)
    say("\n입금 대조 — 운영 데이터")
    for (const t of tenants) {
      const results = await withDb(t.databaseUrl, (c) =>
        runReconChecks(c, since),
      )
      for (const r of results)
        check(`${r.incident} ${t.id} ${r.label}`, r.ok, r.detail)
    }
  } else {
    say("쓰는 법: check.mjs before | after | agent | cron")
    return 2
  }
  const bad = verdicts.filter((v) => !v.ok)
  say(
    bad.length === 0
      ? `\n판정: 통과 — ${verdicts.length}개 모두`
      : `\n판정: 실패 — ${verdicts.length}개 중 ${bad.length}개(${bad.map((v) => v.id).join(" · ")})`,
  )
  return bad.length === 0 ? 0 : 1
}

process.exitCode = await main()
