// 디자인 게이트 ④ 시안 — /design/sian/{a,b,c}/*(LAYOUT_PREVIEW=1)를 360 · 768 · 1280으로 찍고 상태 8종(?state=)도 같은 폭으로 찍는다.
// 같은 자리를 와이어프레임(/design/wire/*)에서도 재 간격 실측 대조표(docs/시안.md)의 값을 만든다.
// 먼저 `pnpm build`. 사용: `pnpm sian:shots`
//   → docs/sian/{시안}-{화면}-{폭}.png(기본 상태 — 판정 자료라 커밋) · docs/sian/results.json · docs/sian/measure.json
//   → .shots/sian-states/{시안}-{화면}-{상태}-{폭}.png(상태 8종 — 커밋하지 않음 · 판정 아티팩트에 씀)
// `pnpm palette:shots`(인자 palette)는 ⑤ 팔레트 후보 /design/palette/{p1,p1-dark,…}/*를 같은 검사로 찍는다
//   → docs/palette/{팔레트}-{화면}-{폭}.png · results.json · measure.json · .shots/palette-states/(상태 8종은 1280만 — 색은 폭으로 바뀌지 않고 배치는 ④에서 3폭으로 판정함)
// `pnpm sian:w8:shots`(인자 w8)는 먼저 순서 8의 W8 시안(단계 범위 남은 18개 + 연결 상세 탭 줄)을 같은 방식으로 → docs/sian-w8/ · .shots/sian-w8-states/
// `pnpm sian:w12:shots`(인자 w12)는 뒤 순서 12의 W12 시안(승인형 에이전트 ID 넷)을 같은 방식으로 → docs/sian-w12/ · .shots/sian-w12-states/
// `pnpm sian:w13:shots`(인자 w13)는 뒤 순서 13 · 14의 W13 · W14 시안(입금 대조 · 통장 연결 · 운영 지표 ID 여섯)을 같은 방식으로 → docs/sian-w13/ · .shots/sian-w13-states/
// `pnpm sian:w7:shots`(인자 w7)는 먼저 순서 7의 W7 시안(SC-7 · SC-9 · SC-1 — 시안 B · 팔레트 2 밝음 · 어두움)을 찍는다
//   → docs/sian-w7/{팔레트}-{화면}-{폭}.png · results.json · .shots/sian-w7-states/(상태 8종은 밝음만 · 3폭 — 배치를 판정하므로)
//   앞 회차에 판정받은 docs/sian · docs/palette는 건드리지 않는다
// `pnpm sian:login:shots`(인자 login)는 SC-1 로그인 배치 여러 벌(/design/palette/login/{p2,p2-dark}/{꼴})을 찍는다 → docs/sian-login/
// 검사: 가로 스크롤 · 렌더 검사 위반 · 마지막 줄이 덜 찬 칸 묶음 — 하나라도 있으면 종료 1
import { spawn } from "node:child_process"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import puppeteer from "puppeteer"
import { checkPage } from "../test/e2e/render.mjs"
import { fullShot } from "./lib/full-shot.mjs"
import { assertPortFree } from "./lib/port-free.mjs"

const ROOT = join(import.meta.dirname, "..")
const KIND =
  /** @type {"sian" | "palette" | "w7" | "w8" | "w12" | "w13" | "login"} */ (
    ["palette", "w7", "w8", "w12", "w13", "login"].includes(
      process.argv[2] ?? "",
    )
      ? process.argv[2]
      : "sian"
  )
const DIR =
  KIND === "w7" || KIND === "w8" || KIND === "w12" || KIND === "w13"
    ? `sian-${KIND}`
    : KIND === "login"
      ? "sian-login"
      : KIND
const OUT = join(ROOT, `docs/${DIR}`)
const STATES_OUT = join(ROOT, `.shots/${DIR}-states`)
const PORT = 3192
const BASE = `http://127.0.0.1:${PORT}`
const WIDTHS = [360, 768, 1280]
const SIANS =
  KIND === "palette"
    ? ["p1", "p1-dark", "p2", "p2-dark", "p3", "p3-dark"]
    : KIND === "w7" ||
        KIND === "w8" ||
        KIND === "w12" ||
        KIND === "w13" ||
        KIND === "login"
      ? ["p2", "p2-dark"]
      : ["a", "b", "c"]
const ROUTE = KIND === "sian" ? "/design/sian" : "/design/palette"
/** 상태 8종을 찍는 폭 — 팔레트는 색만 견주므로 1280 하나 · W7은 배치를 판정하므로 3폭(밝음만) */
const STATE_WIDTHS = KIND === "palette" ? [1280] : WIDTHS
/** 상태 8종을 찍는 시안 · 팔레트 */
const STATE_SIANS =
  KIND === "w7" || KIND === "w8" || KIND === "w12" || KIND === "w13"
    ? ["p2"]
    : SIANS
const STATES = [
  "empty",
  "loading",
  "success",
  "rejected",
  "error",
  "forbidden",
  "many",
  "long",
]
/** 한 번에 여는 탭 수 — 스팀덱 WSL 메모리 7.8GiB · 브라우저 동시 3이 안전(STEAMDECK.md §2) */
const CONCURRENCY = 3

/** @typedef {{ id: string, path: string, wire?: string, login?: boolean, bare?: boolean, noStates?: boolean, firstView?: boolean }} Screen */

/** @type {Screen[]} */
const W7_SCREENS = [
  { id: "sc7-costs", path: "/costs", wire: "/design/wire/costs" },
  {
    id: "sc7-targets",
    path: "/costs/targets",
    wire: "/design/wire/costs/targets",
  },
  { id: "sc9-members", path: "/members", wire: "/design/wire/members" },
  // 초대 창은 화면에 겹치므로 첫 화면만 · 상태 8종은 멤버 화면에서
  {
    id: "sc9-invite",
    path: "/members/invite",
    noStates: true,
    firstView: true,
  },
  // 로그인은 앱 셸 밖(/design/palette/login/{팔레트}) · 상태 8종 없음(명세 SC-1)
  { id: "sc1-login", path: "", login: true, noStates: true },
  { id: "sc1-login-grouped", path: "/grouped", login: true, noStates: true },
]

/** 먼저 순서 8의 W8 시안 — 단계 범위의 남은 부분 18개(창 · 서랍은 첫 화면만 · 셸 밖 둘은 /design/palette/bare/{팔레트}) */
/** @type {Screen[]} */
const W8_SCREENS = [
  {
    id: "sc1-invite",
    path: "/invite",
    bare: true,
    wire: "/design/wire/invite",
  },
  { id: "sc2-ask", path: "/ask", firstView: true, wire: "/design/wire/ask" },
  {
    id: "sc2-tiles",
    path: "/tiles",
    firstView: true,
    wire: "/design/wire/tiles",
  },
  {
    id: "sc3-recollect",
    path: "/collect/recollect",
    firstView: true,
    wire: "/design/wire/collect/recollect",
  },
  {
    id: "sc3-resync",
    path: "/collect/resync",
    firstView: true,
    wire: "/design/wire/collect/resync",
  },
  {
    id: "sc3-cancel",
    path: "/collect/cancel",
    firstView: true,
    wire: "/design/wire/collect/cancel",
  },
  {
    id: "sc3-download",
    path: "/collect/download",
    firstView: true,
    wire: "/design/wire/collect/download",
  },
  {
    id: "sc4-events",
    path: "/collect/job/events",
    wire: "/design/wire/collect/job/events",
  },
  { id: "sc5-faults", path: "/faults", wire: "/design/wire/faults" },
  {
    id: "sc6-add",
    path: "/connections/new",
    wire: "/design/wire/connections/new",
  },
  {
    id: "sc6-add-credentials",
    path: "/connections/new/credentials",
    wire: "/design/wire/connections/new/credentials",
  },
  {
    id: "sc6-connection",
    path: "/connections/detail",
    wire: "/design/wire/connections/detail",
  },
  {
    id: "sc6-history",
    path: "/connections/detail/history",
    wire: "/design/wire/connections/detail/history",
  },
  {
    id: "sc6-settings",
    path: "/connections/detail/settings",
    wire: "/design/wire/connections/detail/settings",
  },
  {
    id: "sc6-upload",
    path: "/connections/file/upload",
    wire: "/design/wire/connections/file/upload",
  },
  {
    id: "sc6-manual",
    path: "/connections/file/manual",
    wire: "/design/wire/connections/file/manual",
  },
  {
    id: "sc8-settings",
    path: "/notifications",
    wire: "/design/wire/notifications",
  },
  { id: "sc8-inbox", path: "/alerts", wire: "/design/wire/alerts" },
  {
    id: "sc8-mock-inbox",
    path: "/mock-inbox",
    bare: true,
    wire: "/design/wire/mock-inbox",
  },
]

/** 뒤 순서 12의 W12 시안 — 승인형 에이전트 ID 넷(서랍 · 창은 첫 화면만 · docs/시안-대장.md 「W12」) */
/** @type {Screen[]} */
const W12_SCREENS = [
  {
    id: "sc2-proposal",
    path: "/ask/proposal",
    firstView: true,
    wire: "/design/wire/ask/proposal",
  },
  {
    id: "sc2-approve",
    path: "/ask/approve",
    firstView: true,
    wire: "/design/wire/ask/approve",
  },
  { id: "sc10-agent", path: "/agent", wire: "/design/wire/agent" },
  {
    id: "sc10-run",
    path: "/agent/run",
    firstView: true,
    wire: "/design/wire/agent/run",
  },
]

/** 뒤 순서 13 · 14의 W13 · W14 시안 — ID 여섯(서랍 · 창은 첫 화면만 · docs/시안-대장.md 「W13 · W14」) */
/** @type {Screen[]} */
const W13_SCREENS = [
  { id: "sc11-recon", path: "/recon", wire: "/design/wire/recon" },
  {
    id: "sc11-case",
    path: "/recon/case",
    firstView: true,
    wire: "/design/wire/recon/case",
  },
  {
    id: "sc11-resolve",
    path: "/recon/resolve",
    firstView: true,
    wire: "/design/wire/recon/resolve",
  },
  {
    id: "sc11-undo",
    path: "/recon/undo",
    firstView: true,
    wire: "/design/wire/recon/undo",
  },
  {
    id: "sc11-link",
    path: "/recon/link",
    firstView: true,
    wire: "/design/wire/recon/link",
  },
  {
    id: "sc6-bank-pick",
    path: "/connections/new/bank",
    wire: "/design/wire/connections/new/bank",
  },
  {
    id: "sc6-bank-auth",
    path: "/connections/new/bank/auth",
    firstView: true,
    wire: "/design/wire/connections/new/bank/auth",
  },
  {
    id: "sc6-bank-accounts",
    path: "/connections/new/bank/accounts",
    wire: "/design/wire/connections/new/bank/accounts",
  },
  {
    id: "sc6-bank",
    path: "/connections/bank",
    wire: "/design/wire/connections/bank",
  },
  { id: "sc6-bank-list", path: "/connections/bank/list" },
  { id: "sc12-metrics", path: "/metrics", wire: "/design/wire/metrics" },
]

/** 로그인 배치 여러 벌(사용자 2026-12-19 「로그인 페이지 레이아웃만 좀 바꾸고 싶은데, 여러 시안 보여줘」) */
/** @type {Screen[]} */
const LOGIN_SCREENS = [
  "stack",
  "grouped",
  "center",
  "cards",
  "aside",
  "tabs",
  "table",
].map((v) => ({
  id: `sc1-login-${v}`,
  path: `/${v}`,
  login: true,
  noStates: true,
}))

/** @type {Screen[]} */
const BASE_SCREENS = [
  { id: "sc2-sales", path: "", wire: "/design/wire" },
  { id: "sc3-collect", path: "/collect", wire: "/design/wire/collect" },
  {
    id: "sc4-job",
    path: "/collect/job",
    wire: "/design/wire/collect/job",
    firstView: true,
  },
  {
    id: "sc6-connections",
    path: "/connections",
    wire: "/design/wire/connections",
  },
  {
    id: "sc6-connection",
    path: "/connections/detail",
    wire: "/design/wire/connections/detail",
  },
]

const SCREENS =
  KIND === "w7"
    ? W7_SCREENS
    : KIND === "w8"
      ? W8_SCREENS
      : KIND === "w12"
        ? W12_SCREENS
        : KIND === "w13"
          ? W13_SCREENS
          : KIND === "login"
            ? LOGIN_SCREENS
            : BASE_SCREENS
/** @param {Screen} sc @param {string} s */
const urlOf = (sc, s) =>
  sc.login
    ? `${ROUTE}/login/${s}${sc.path}`
    : sc.bare
      ? `${ROUTE}/bare/${s}${sc.path}`
      : `${ROUTE}/${s}${sc.path}`

async function startServer() {
  await assertPortFree(PORT)
  const proc = spawn(
    join(ROOT, "node_modules/.bin/next"),
    ["start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: ROOT,
      stdio: ["ignore", "ignore", "pipe"],
      env: { ...process.env, LAYOUT_PREVIEW: "1", APP_ORIGIN: BASE },
    },
  )
  let stderr = ""
  proc.stderr?.on("data", (d) => (stderr += String(d)))
  const end = Date.now() + 60000
  for (;;) {
    if (proc.exitCode !== null)
      throw new Error(
        `next start가 끝남(${proc.exitCode}) ${stderr.slice(0, 500)}`,
      )
    try {
      const r = await fetch(`${BASE}/design/sian/a`)
      if (r.status === 200) break
      if (r.status === 404)
        throw new Error("시안이 404 — 빌드가 오래됐는지 확인")
    } catch (e) {
      if (e instanceof Error && e.message.includes("404")) throw e
    }
    if (Date.now() > end) throw new Error("60초 안에 뜨지 않음")
    await new Promise((r) => setTimeout(r, 200))
  }
  return proc
}

/** 간격 실측 — 부품 레퍼런스 표(docs/시안-대장.md)의 비례와 같은 자리를 kui 클래스로 찾는다. 없으면 null */
function measure() {
  const q = (/** @type {string} */ s) => document.querySelector(s)
  const h = (/** @type {Element | null} */ el) =>
    el ? Math.round(el.getBoundingClientRect().height) : null
  const w = (/** @type {Element | null} */ el) =>
    el ? Math.round(el.getBoundingClientRect().width) : null
  const fs = (/** @type {Element | null} */ el) =>
    el ? Math.round(parseFloat(getComputedStyle(el).fontSize)) : null
  /** 칠해진 첫 조상의 바탕(투명이면 위로) */
  const paint = (/** @type {Element | null} */ el) => {
    for (let e = el; e; e = e.parentElement) {
      const bg = getComputedStyle(e).backgroundColor
      if (bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return bg
    }
    return null
  }

  // 칸 사이 틈 — 같은 왼쪽 · 같은 폭으로 위아래 놓인 패널 짝의 가장 작은 틈
  const panels = [...document.querySelectorAll(".kui-panel")]
    .filter((p) => !p.parentElement?.closest(".kui-panel"))
    .map((p) => p.getBoundingClientRect())
    .sort((a, b) => a.top - b.top)
  let gap = null
  for (let i = 0; i < panels.length; i++)
    for (let j = i + 1; j < panels.length; j++) {
      const a = panels[i]
      const b = panels[j]
      if (Math.abs(a.left - b.left) > 1 || Math.abs(a.width - b.width) > 1)
        continue
      const g = Math.round(b.top - a.bottom)
      if (g >= 0 && (gap === null || g < gap)) gap = g
    }
  const panel = q(".kui-page-main > .kui-panel")
  const title = panel?.querySelector(".kui-panel-title") ?? null
  const row = q("table.kui-table-grid tbody tr")
  const numeric = row
    ? [...row.querySelectorAll("td")].filter((td) =>
        ["right", "end"].includes(getComputedStyle(td).textAlign),
      ).length
    : null
  const chart = q(".kui-chart-area")?.closest("svg") ?? null
  const cell = q(".kui-stat-cell")
  const badge = q("table.kui-table-grid .kui-badge")
  const nav = q(".kui-side-item")?.closest("nav") ?? null
  const head = q(".kui-page-title")
  return {
    control: h(q(".kui-filter-bar > .kui-button")),
    alert: h(q(".kui-alert")),
    alertIcon: w(q(".kui-alert-icon svg")),
    tile: h(cell),
    tileLabel: fs(cell?.querySelector(".kui-badge-label") ?? null),
    tileValue: fs(cell?.querySelector(".kui-stat-value") ?? null),
    chart: h(chart),
    row: h(row),
    numericRight: numeric,
    panelGap: gap,
    panelPadX:
      panel && title
        ? Math.round(
            title.getBoundingClientRect().left -
              panel.getBoundingClientRect().left,
          )
        : null,
    panelRadius: panel ? getComputedStyle(panel).borderTopLeftRadius : null,
    sidebar: w(nav),
    badge: h(badge),
    badgeFont: fs(badge?.querySelector(".kui-badge-label") ?? null),
    tabs: h(q(".kui-tab-list")),
    stepFont: fs(q(".kui-step-name")),
    drawer: w(q("[role=dialog]")),
    bodyFont: fs(head?.closest(".kui-page") ?? null),
    titleFont: fs(head),
    pageBg: paint(head),
    panelBg: panel ? paint(panel) : null,
    text: head ? getComputedStyle(head).color : null,
  }
}

/** @typedef {{ sian: string, screen: string, state: string, width: number, url: string, file: string | null, full: boolean, wantMeasure: boolean }} Job */

/**
 * @param {import("puppeteer").Browser} browser
 * @param {Job} job
 */
async function shoot(browser, { url, width, file, full, wantMeasure }) {
  const page = await browser.newPage()
  try {
    await page.setViewport({ width, height: 900 })
    await page.emulateMediaFeatures([
      { name: "prefers-reduced-motion", value: "reduce" },
    ])
    const res = await page.goto(`${BASE}${url}`, { waitUntil: "networkidle0" })
    if (res?.status() !== 200) throw new Error(`${url} → ${res?.status()}`)
    await page.evaluate(() => document.fonts.ready)
    const scroll = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    const check = await checkPage(page, { maxPrimary: 2 })
    const orphans = await page.evaluate(() =>
      [...document.querySelectorAll("ul")]
        .filter((ul) => getComputedStyle(ul).display === "grid")
        .map((ul) => {
          const cols = getComputedStyle(ul)
            .gridTemplateColumns.split(" ")
            .filter(Boolean).length
          const n = ul.children.length
          return { label: ul.getAttribute("aria-label") ?? "", cols, n }
        })
        .filter((g) => g.cols > 1 && g.n > 1 && g.n % g.cols !== 0)
        .map((g) => `${g.label.slice(0, 40)} ${g.n}칸 / ${g.cols}열`),
    )
    const m = wantMeasure ? await page.evaluate(measure) : null
    if (file)
      await (full
        ? fullShot(page, { path: file })
        : page.screenshot({ path: file, captureBeyondViewport: false }))
    return {
      horizontalScroll: scroll.scrollWidth > scroll.clientWidth,
      orphans,
      violations: check.violations.length,
      // 위반은 글 한 줄씩(kriedombu-ui/testing checkRender — violations: string[])
      rules: [...new Set(check.violations)],
      measure: m,
    }
  } finally {
    await page.close()
  }
}

async function main() {
  await rm(OUT, { recursive: true, force: true })
  await rm(STATES_OUT, { recursive: true, force: true })
  await mkdir(OUT, { recursive: true })
  await mkdir(STATES_OUT, { recursive: true })

  /** @type {Job[]} */
  const jobs = []
  for (const sc of SCREENS) {
    // 서랍(SC-4) · 초대 창은 화면에 겹치므로 첫 화면만 · 나머지는 페이지 전체
    const full = !sc.firstView
    if (KIND !== "palette" && sc.wire)
      jobs.push({
        sian: "wire",
        screen: sc.id,
        state: "base",
        width: 1280,
        url: sc.wire,
        file: null,
        full,
        wantMeasure: true,
      })
    for (const s of SIANS)
      for (const width of WIDTHS) {
        jobs.push({
          sian: s,
          screen: sc.id,
          state: "base",
          width,
          url: urlOf(sc, s),
          file: join(OUT, `${s}-${sc.id}-${width}.png`),
          full,
          wantMeasure: width === 1280,
        })
        if (
          STATE_WIDTHS.includes(width) &&
          STATE_SIANS.includes(s) &&
          !sc.noStates
        )
          for (const st of STATES)
            jobs.push({
              sian: s,
              screen: sc.id,
              state: st,
              width,
              url: `${urlOf(sc, s)}?state=${st}`,
              file: join(STATES_OUT, `${s}-${sc.id}-${st}-${width}.png`),
              full,
              wantMeasure: false,
            })
      }
  }

  const proc = await startServer()
  // 일꾼마다 브라우저를 따로 — 한 브라우저 안에서 탭 열기 · 찍기 · 닫기가 겹치면 찍기가 멈출 수 있다
  // (2026-12-18 둘째 실행에서 Page.captureScreenshot 180초 멈춤 · puppeteer 이슈 12466 · 12524 — 동시 작업을 빼면 사라진다는 보고)
  const browsers = await Promise.all(
    Array.from({ length: CONCURRENCY }, () =>
      puppeteer.launch({ headless: true }),
    ),
  )
  /** @type {any[]} */
  const results = []
  try {
    let next = 0
    /** @param {import("puppeteer").Browser} browser */
    const worker = async (browser) => {
      while (next < jobs.length) {
        const job = jobs[next++]
        const r = await shoot(browser, job)
        results.push({ ...job, file: job.file?.slice(ROOT.length + 1), ...r })
        const bad =
          r.horizontalScroll || r.violations || r.orphans.length
            ? ` ← 가로 스크롤 ${r.horizontalScroll ? "있음" : 0} · 검사 ${r.violations}(${r.rules.join(", ")}) · 덜 찬 줄 ${r.orphans.join(", ") || 0}`
            : ""
        console.log(`${job.sian} ${job.screen} ${job.state} ${job.width}${bad}`)
      }
    }
    await Promise.all(browsers.map(worker))
  } finally {
    await Promise.all(browsers.map((b) => b.close()))
    proc.kill()
  }
  results.sort((a, b) =>
    `${a.sian}${a.screen}${a.state}${a.width}`.localeCompare(
      `${b.sian}${b.screen}${b.state}${b.width}`,
    ),
  )
  await writeFile(
    join(OUT, "results.json"),
    JSON.stringify(
      results.map((r) => ({
        sian: r.sian,
        screen: r.screen,
        state: r.state,
        width: r.width,
        url: r.url,
        file: r.file,
        horizontalScroll: r.horizontalScroll,
        orphans: r.orphans,
        violations: r.violations,
        rules: r.rules,
      })),
      null,
      2,
    ) + "\n",
  )
  await writeFile(
    join(OUT, "measure.json"),
    JSON.stringify(
      results
        .filter((r) => r.measure)
        .map((r) => ({ sian: r.sian, screen: r.screen, ...r.measure })),
      null,
      2,
    ) + "\n",
  )
  const bad = results.filter(
    (r) => r.horizontalScroll || r.violations || r.orphans.length,
  )
  console.log(`찍음 ${results.length}건 · 문제 ${bad.length}건`)
  if (bad.length) {
    console.error(`문제 ${bad.length}건 — docs/${DIR}/results.json`)
    process.exitCode = 1
  }
}

await main()
