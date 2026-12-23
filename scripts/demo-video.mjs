#!/usr/bin/env node
// README 시연 영상(협업 G-7 · 원문 결과물 「2-3분 시연 녹화」) — 공개 주소에서 핵심 시나리오 셋을 체험 계정(고객사 A 관리자)으로 녹화하고
// 화면 자막을 얹은 뒤 VP9(CRF 40)로 줄여 docs/readme/demo.webm에 쓴다. 장면마다 화면 글을 .test-tmp/demo-video/log.txt에 남긴다
// (자막이 화면에 보이는 것만 말하는지 견줌 — 2026-12-23 첫 판에서 화면에 흔적이 없는 F06을 뺌)
// 쓰는 법: 세션이 돌림 — node scripts/demo-video.mjs (약 3분 녹화 + 2분 인코딩)
// 공개 데모를 바꾸는 것: 모의몰 O 비밀 다시 만들기 → 다시 연결(끝에 정상) · 모의몰 P 사고 F07(한 번 나고 저절로 꺼짐) · 「지금 수집」 셋.
// 시작 전과 끝(실패해도)에 녹화하지 않는 창으로 되돌린다 — 사고 모두 끔 · 모의몰 O가 정상이 아니면 다시 연결
// 인코더는 Playwright에 딸린 ffmpeg(VP9 인코더 · 디코더가 있음) — 다른 것을 쓰려면 FFMPEG=<경로>
import { execFileSync } from "node:child_process"
import {
  appendFileSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { chromium } from "playwright"

const ROOT = join(import.meta.dirname, "..")
const B = "https://shop-sales-sync.vercel.app"
const O = "/connections/f51f3e19-99f2-40d9-afc5-cd56916a13ae" // 모의몰 O · 브랜드 A1(요청마다 비밀로 서명 — 비밀을 바꾸면 바로 거절)
const P = "/connections/a08e8b8e-1bef-4802-bba1-9b54f53e1e55" // 모의몰 P · 브랜드 A1
const WORK = join(ROOT, ".test-tmp/demo-video")
const OUT = join(ROOT, "docs/readme/demo.webm")
const VIEW = { width: 1280, height: 800 }
const CTX = {
  viewport: VIEW,
  deviceScaleFactor: 1,
  locale: "ko-KR",
  timezoneId: "Asia/Seoul",
}

/** @typedef {import("playwright").Page} Page */

rmSync(WORK, { recursive: true, force: true })
mkdirSync(WORK, { recursive: true })
const T0 = Date.now()
const log = (/** @type {string} */ s) => {
  const line = `[${((Date.now() - T0) / 1000).toFixed(1)}s] ${s}`
  console.log(line)
  appendFileSync(join(WORK, "log.txt"), line + "\n")
}
const sleep = (/** @type {number} */ ms) =>
  new Promise((r) => setTimeout(r, ms))

// 자막 — sessionStorage의 글을 화면 아래에 띄움(이동 · 수화가 지워도 다시 그림 · 누름을 가로채지 않음)
const CAPTION = `(() => {
  const tick = () => {
    const t = sessionStorage.getItem("demo-cap") || ""
    let el = document.getElementById("demo-cap")
    if (!el) {
      el = document.createElement("div")
      el.id = "demo-cap"
      el.setAttribute("aria-hidden", "true")
      el.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:1120px;width:max-content;" +
        "padding:12px 22px;border-radius:10px;background:rgba(17,24,39,.88);color:#fff;font:600 21px/1.45 system-ui,'Noto Sans KR',sans-serif;" +
        "letter-spacing:-.01em;text-align:center;z-index:2147483647;pointer-events:none;box-shadow:0 6px 24px rgba(0,0,0,.25);white-space:pre-line"
      document.documentElement.appendChild(el)
    }
    if (el.textContent !== t) el.textContent = t
    el.style.display = t ? "block" : "none"
  }
  setInterval(tick, 150)
  document.addEventListener("DOMContentLoaded", tick)
})()`

/** 체험 계정(고객사 A 관리자)으로 들어감 @param {Page} page */
async function login(page) {
  await page.goto(B + "/login", { waitUntil: "networkidle" })
  await Promise.all([
    page.waitForURL((u) => u.pathname === "/", { timeout: 60000 }),
    page.click('button[name="account"][value="demo-a"]'),
  ])
}
/** 화면이 다 그려질 때까지 @param {Page} page */
async function ready(page) {
  await page.waitForLoadState("networkidle").catch(() => {})
  await page
    .waitForFunction(
      () => !document.querySelector('[aria-busy="true"]'),
      null,
      { timeout: 30000 },
    )
    .catch(() => {})
}
/** @param {Page} page @param {string} path */
async function go(page, path) {
  await page.goto(B + path, { waitUntil: "domcontentloaded" })
  await ready(page)
}
const mainText = async (/** @type {Page} */ page) =>
  (await page.locator("main").innerText()).replace(/\n+/g, " | ")
/** 연결 상세 머리의 상태(제목 다음 줄) @param {Page} page */
const connState = async (page) =>
  (await page.locator("main").innerText())
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)[1] ?? ""
/** 연결 상세의 상태가 want 가운데 하나가 될 때까지(10초마다 다시 읽음) @param {Page} page @param {string[]} want */
async function waitState(page, want, timeout = 150000) {
  const end = Date.now() + timeout
  let last = ""
  let reloadAt = Date.now() + 10000
  while (Date.now() < end) {
    last = await connState(page).catch(() => "")
    if (want.includes(last)) return last
    if (Date.now() > reloadAt) {
      await page.reload({ waitUntil: "domcontentloaded" })
      await ready(page)
      reloadAt = Date.now() + 10000
    }
    await sleep(1000)
  }
  throw new Error(`상태가 ${want.join("|")}가 아님 — 마지막 ${last}`)
}
/** 글이 있는 곳까지 부드럽게 내림 @param {Page} page @param {string} text */
async function smooth(page, text) {
  await page
    .locator("main")
    .getByText(text, { exact: true })
    .first()
    .evaluate((e) => e.scrollIntoView({ behavior: "smooth", block: "start" }))
  await sleep(900)
  await page.evaluate(() => window.scrollBy({ top: -90, behavior: "smooth" }))
  await sleep(600)
}
/** 자막을 바꾸고 hold만큼 둠 @param {Page} page @param {string} text */
async function cap(page, text, hold = 0) {
  await page.evaluate((t) => sessionStorage.setItem("demo-cap", t), text)
  log(`자막: ${text.replace(/\n/g, " / ")}`)
  if (hold) await sleep(hold)
}
/** 확인 창의 단추 @param {Page} page @param {RegExp} name */
const confirmIn = (page, name) =>
  page
    .getByRole("alertdialog")
    .or(page.getByRole("dialog"))
    .last()
    .getByRole("button", { name })
/** 다시 연결 화면에서 비밀 다시 만들기(확인 창까지) @param {Page} page */
async function rotate(page) {
  await page
    .locator("main")
    .getByRole("button", { name: "비밀 다시 만들기" })
    .click()
  await confirmIn(page, /^비밀 다시 만들기/).click()
  await page.getByText("새 비밀을 칸에 넣었습니다").waitFor({ timeout: 30000 })
}
/** 다시 연결의 나머지(시험 연결 → 저장) @param {Page} page */
async function testAndSave(page, pause = 0) {
  await page.locator("main").getByRole("button", { name: "시험 연결" }).click()
  await page
    .getByText("맞습니다 — 연결할 수 있습니다")
    .first()
    .waitFor({ timeout: 30000 })
  await sleep(pause)
  await page.locator("main").getByRole("button", { name: /^저장/ }).click()
  await page.waitForURL((u) => u.searchParams.get("done") === "reconnected", {
    timeout: 30000,
  })
  await ready(page)
}
/** 사고 스위치 켬(보이는 스위치를 누름 — 숨은 input을 강제로 누르면 바뀌지 않음) @param {Page} page @param {string} name */
async function switchOn(page, name) {
  await page
    .getByRole("switch", { name })
    .locator(
      "xpath=ancestor::*[contains(concat(' ', @class, ' '), ' kui-switch ')][1]",
    )
    .click()
  await page.waitForFunction(
    (n) =>
      /** @type {HTMLInputElement | null} */ (
        document.querySelector(`[aria-label="${n}"]`)
      )?.checked === true,
    name,
    { timeout: 15000 },
  )
  log(`켬: ${name}`)
}

/** 녹화하지 않는 창으로 공개 데모를 되돌림 — 사고 모두 끔 · 모의몰 O 정상 @param {import("playwright").Browser} browser */
async function restore(browser) {
  const ctx = await browser.newContext(CTX)
  const page = await ctx.newPage()
  try {
    await login(page)
    await go(page, "/collect/faults")
    const off = page.locator("main").getByRole("button", { name: "모두 끄기" })
    if (await off.isEnabled()) {
      await off.click()
      await confirmIn(page, /^모두 끄기/).click()
      await sleep(2000)
      log("되돌림: 사고 모두 끔")
    }
    await go(page, O)
    const st = await connState(page)
    log(`되돌림: 모의몰 O 상태 ${st}`)
    if (st !== "정상") {
      await go(page, O + "/reconnect")
      await rotate(page)
      await testAndSave(page)
      log(
        `되돌림: 다시 연결 → ${await waitState(page, ["정상", "재시도 대기", "끝내 실패"])}`,
      )
    }
  } finally {
    await ctx.close()
  }
}

/** @param {Page} page */
async function scenes(page) {
  // ── 0 첫 화면 ──
  await page.goto(B + "/login", { waitUntil: "networkidle" })
  await cap(
    page,
    "shop-sales-sync — 판매 채널 · 광고 매체 데이터를 모아 한 화면에\n공개 주소에서 실제로 돌아가는 데모 · 체험 계정(고객사 A 관리자)으로 들어갑니다",
    4500,
  )
  await Promise.all([
    page.waitForURL((u) => u.pathname === "/", { timeout: 60000 }),
    page.click('button[name="account"][value="demo-a"]'),
  ])
  await page
    .locator("main h1", { hasText: "통합 매출" })
    .waitFor({ timeout: 60000 })
  await ready(page)

  // ── 1 아침 확인 ──
  await cap(
    page,
    "① 아침 확인 — 어제 매출 · 광고비 · 광고 대비 매출 · 간이 손익을 전날과 견줍니다",
    6000,
  )
  await smooth(page, "매출 추이")
  await cap(page, "매출 추이 — 지난 기간과 겹쳐 봅니다", 4000)
  await smooth(page, "수집 상태")
  await cap(
    page,
    "수집 상태 — 마지막 성공 · 반영 기준 · 재시도 대기 · 끝내 실패를 숫자 옆에 늘 함께 보여 줍니다",
    5500,
  )
  await smooth(page, "채널별")
  await cap(
    page,
    "채널 · 매체마다 마지막 수집과 반영 기준\n매체 G는 UTC 날짜로 보고해 한국 날짜와 어긋나는 날을 「잠정」으로 표시합니다",
    6000,
  )
  log(`첫 화면: ${(await mainText(page)).slice(0, 600)}`)

  // ── 2 수집이 끊겼을 때 ──
  await go(page, O + "/reconnect")
  await cap(
    page,
    "② 수집이 끊겼을 때 — 판매자 센터에서 비밀을 다시 만들었는데\n우리 쪽 연결 정보는 옛 비밀 그대로인 상황을 만듭니다(모의몰 O)",
    5000,
  )
  await rotate(page)
  await cap(
    page,
    "새 비밀이 나왔지만 저장하지 않고 나갑니다 — 모의몰 O는 요청마다 비밀로 서명하므로 다음 수집부터 거절됩니다",
    4500,
  )
  await go(page, O)
  await cap(page, "「지금 수집」 — 이 연결 하나만 받습니다", 1500)
  await page.locator("main").getByRole("button", { name: "지금 수집" }).click()
  const s1 = await waitState(page, ["끝내 실패", "재시도 대기", "멈춤"])
  log(`모의몰 O 수집 뒤: ${s1} · ${(await mainText(page)).slice(0, 900)}`)
  await cap(
    page,
    "인증 거절은 다시 해도 같으므로 재시도로 미루지 않고 「끝내 실패」\n해결 안내가 「다시 연결」을 가리킵니다 · 같은 실패가 연속 3번이면 계정을 저절로 멈춥니다",
    6500,
  )
  await go(page, O + "?tab=history")
  const evLink = page.locator("main a[href*='/collect/jobs/']").first()
  await evLink.waitFor({ timeout: 15000 })
  const events = await evLink.getAttribute("href")
  log(`사건 링크: ${events} · ${(await mainText(page)).slice(0, 500)}`)
  await cap(
    page,
    "수집 기록 — 끝내 실패한 작업 줄에 오류와 「사건 보기」가 남습니다",
    4000,
  )
  await go(page, "/notifications")
  log(`알림: ${(await mainText(page)).slice(0, 500)}`)
  await cap(
    page,
    "알림함에 끝내 실패 알림 — 웹훅 받는 곳을 켜 두면 같은 알림이 한 번만 갑니다",
    5000,
  )
  await go(page, O + "/reconnect")
  await cap(
    page,
    "「다시 연결」 — 새 비밀을 넣고 시험 연결이 맞아야 저장됩니다",
    3000,
  )
  await rotate(page)
  await sleep(1500)
  await testAndSave(page, 2000)
  log(`다시 연결 뒤: ${page.url()} · ${(await mainText(page)).slice(0, 600)}`)
  await cap(
    page,
    "저장하면 끝내 실패한 작업을 다시 대기에 넣고, 멈춘 자리(커서)부터 이어 받습니다",
    3000,
  )
  let s2 = await waitState(
    page,
    ["정상", "끝내 실패", "재시도 대기"],
    90000,
  ).catch(() => "")
  if (s2 !== "정상") {
    log(`다시 연결 뒤 상태 ${s2} — 지금 수집을 누름`)
    await page
      .locator("main")
      .getByRole("button", { name: "지금 수집" })
      .click()
    s2 = await waitState(page, ["정상", "끝내 실패", "재시도 대기"])
  }
  log(`이어 받은 뒤: ${s2}`)
  if (events) {
    await go(page, events)
    log(`사건: ${(await mainText(page)).slice(0, 2500)}`)
    await cap(
      page,
      "작업 사건 — 인증 거절 → 다시 연결 → 이어 받아 끝\n실패에서 복구까지가 한 작업에 사건으로 남습니다",
      5000,
    )
    await page.mouse.wheel(0, 500)
    await sleep(3500)
  }

  // ── 3 다시 받아도 한 번 · 늦게 바뀐 금액 ──
  await go(page, "/collect/faults")
  await cap(
    page,
    "③ 다시 받아도 한 번 · 늦게 바뀐 금액 — 사고 스위치로\n「며칠 뒤 바뀌는 정산」(F07)을 모의몰 P에 켭니다 · 2–5일 전 주문 3건의 금액이 바뀝니다",
    4500,
  )
  await switchOn(page, "모의몰 P — F07 며칠 뒤 바뀌는 정산")
  await cap(
    page,
    "화면 스위치는 사고를 한 번 내면 저절로 꺼집니다(안 나도 30분 뒤 꺼짐)",
    3500,
  )
  await go(page, P)
  await page.locator("main").getByRole("button", { name: "지금 수집" }).click()
  await cap(
    page,
    "「지금 수집」 — 늦게 바뀐 금액을 잡으려고 지난 7일을 겹쳐 다시 받습니다",
    1500,
  )
  await sleep(4000)
  log(
    `모의몰 P 수집 뒤: ${await waitState(page, ["정상", "끝내 실패", "재시도 대기"])}`,
  )
  await go(page, "/collect")
  const row = page
    .locator("main table tbody tr")
    .filter({ hasText: "지금 수집 — 고객사 A" })
    .first()
  log(`수집 로그 첫 줄: ${(await row.innerText()).replace(/\s+/g, " ")}`)
  await row.evaluate((e) =>
    e.scrollIntoView({ behavior: "smooth", block: "center" }),
  )
  await cap(
    page,
    "수집 로그 — 같은 기간을 다시 받아 이미 있던 건은 「중복」으로 세고 원본에 다시 넣지 않습니다",
    5000,
  )
  await row.getByRole("button", { name: /행 메뉴/ }).click()
  await page.getByRole("menuitem", { name: "작업 상세" }).click()
  const drawer = page.getByRole("dialog", { name: /작업 상세/ })
  await drawer.waitFor({ timeout: 30000 })
  await ready(page)
  await sleep(1500)
  log(
    `작업 서랍: ${(await drawer.innerText()).replace(/\n+/g, " | ").slice(0, 2500)}`,
  )
  await drawer
    .locator("table")
    .last()
    .evaluate((e) => e.scrollIntoView({ behavior: "smooth", block: "start" }))
  await cap(
    page,
    "작업 상세 — 페이지마다 가져옴 · 새로 · 중복\n뒤쪽(2–5일 전)의 「새로」가 금액이 바뀐 건의 새 판 · 앞쪽은 그사이 들어온 새 주문\n나머지는 「중복」 — 집계에는 지금 판만 듭니다(판 규칙 — 재현 R-101 – R-103)",
    8000,
  )

  // ── 끝 ──
  await go(page, "/")
  await cap(
    page,
    "그 밖에 — 승인형 AI 에이전트 · 입금 대조 · 운영 지표 · 주문 30만 건 성능 기록\n자세한 것은 README에",
    5000,
  )
}

/** Playwright에 딸린 ffmpeg(가장 새 판) */
function ffmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG
  const base = join(homedir(), ".cache/ms-playwright")
  const dir = readdirSync(base)
    .filter((d) => d.startsWith("ffmpeg-"))
    .sort()
    .at(-1)
  if (!dir)
    throw new Error(
      `ffmpeg 없음 — ${base}/ffmpeg-* (pnpm exec playwright install ffmpeg) 또는 FFMPEG=<경로>`,
    )
  const bin = readdirSync(join(base, dir)).find((f) => f.startsWith("ffmpeg"))
  if (!bin) throw new Error(`ffmpeg 없음 — ${join(base, dir)}`)
  return join(base, dir, bin)
}

const browser = await chromium.launch()
/** @type {unknown} */
let failed = null
const raw = join(WORK, "raw.webm")
try {
  await restore(browser)
  const ctx = await browser.newContext({
    ...CTX,
    recordVideo: { dir: WORK, size: VIEW },
  })
  await ctx.addInitScript(CAPTION)
  const page = await ctx.newPage()
  try {
    await scenes(page)
  } catch (e) {
    failed = e
    log(`실패: ${e instanceof Error ? e.stack : e}`)
    await page.screenshot({ path: join(WORK, "fail.png") }).catch(() => {})
  } finally {
    const video = page.video()
    await ctx.close()
    if (video) renameSync(await video.path(), raw)
  }
} finally {
  await restore(browser).catch((e) => log(`되돌림 실패: ${e}`))
  await browser.close()
}
if (failed) process.exit(1)
log("인코딩: VP9 CRF 40")
execFileSync(
  ffmpeg(),
  [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-i",
    raw,
    "-c:v",
    "libvpx-vp9",
    "-b:v",
    "0",
    "-crf",
    "40",
    "-row-mt",
    "1",
    "-deadline",
    "good",
    "-cpu-used",
    "4",
    "-an",
    OUT,
  ],
  { stdio: "inherit" },
)
log(
  `영상: docs/readme/demo.webm · ${(statSync(OUT).size / 1024 / 1024).toFixed(1)}MB`,
)
