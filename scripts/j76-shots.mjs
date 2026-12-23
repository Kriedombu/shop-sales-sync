#!/usr/bin/env node
// J-76 실제 화면 판정 그림 — 단계 범위 ID 37(docs/화면-정리.md 「## 단계 범위」)의 실제 화면을 시안 B(팔레트 2) 그림과 짝지어 찍는다.
// 먼저 `pnpm build`(빌드는 하지 않음). 사용: node scripts/j76-shots.mjs → .shots/j76/(커밋하지 않음) · .shots/j76/results.json
// 실제 화면은 로컬 빌드(운영과 같은 코드)를 점검용 DB(sss_j76_a · sss_j76_b — 새로 만듦)로 띄워 찍는다. 공개 데모 데이터는 바꾸지 않는다.
// 데이터: 브라우저 점검 준비(scripts/browser-check/prepare.mjs — 매출 · 알림 · 초대 · 파일 곳 · 작업 · 모의 수신함) +
//   입금 대조(e2e recon-screen과 같은 꼴 — 사고 deposit_short · deposit_relabel 켜고 bank-k · settle-p 수집 뒤 끔) +
//   광고비 급증 줄(e2e agent와 같은 꼴 — 매체 G 캠페인 G1-01)
// 찍는 것: 기본 상태는 폭 360 · 768 · 1280 × 밝게 · 어둡게 + 고대비(강제 색상 · Chromium) 1280,
//   상태 8종은 상태 대조표(test/states-map.mjs)의 견본 쪽(LAYOUT_PREVIEW=1)을 1280 밝게. JPEG(품질 70 · 아티팩트 용량)
// 환경 변수: ONLY=<ID 앞부분, 쉼표>(예: SC-2,SC-11 — 도구 한 호출 10분 안에 끝나게 묶음으로 나눔) · STATES=0(상태 견본 건너뜀) · STATES=only(상태 견본만)
// 결과: .shots/j76/results-<묶음>.json
import { randomBytes } from "node:crypto"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { chromium } from "playwright"
import { enqueue } from "../lib/collect/queue.mjs"
import { runContext, runTenant } from "../lib/collect/run.mjs"
import { prepareLocal } from "./db/local.mjs"
import { prepareData } from "./browser-check/prepare.mjs"
import { fullShotPw } from "./lib/full-shot.mjs"
import { startServer } from "../test/e2e/server.mjs"
import { accountId, newDb, q, windowAgo } from "../test/collect-kit.mjs"
import { STATE_MAP } from "../test/states-map.mjs"

const ROOT = join(import.meta.dirname, "..")
const OUT = join(ROOT, ".shots/j76")
const PORT = 3977
const WIDTHS = [360, 768, 1280]
const ONLY = (process.env.ONLY ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
const TARGETS = [
  { tenant: "a", db: "sss_j76_a", role: "sss_j76_a_app" },
  { tenant: "b", db: "sss_j76_b", role: "sss_j76_b_app" },
]
/** 같은 ID이거나 그 하위(SC-1 → SC-1 · SC-1.1, SC-11은 아님) */
const inGroup = (/** @type {string} */ id, /** @type {string} */ o) =>
  id === o || id.startsWith(`${o}.`)
const ADMIN_KEY = randomBytes(24).toString("hex")

/** @typedef {import("playwright").Page} Page */
/** @typedef {{ key: string, id: string, name: string, path: (d: Data) => string, act?: (p: Page, d: Data) => Promise<void>, anon?: boolean, viewport?: boolean, sian: string[], note?: string }} View */
/** @typedef {Awaited<ReturnType<typeof prepareData>> & { bank: string, mall: string, run: string, mismatch: string, missing: string, base: string }} Data */

/** 머리 동작 — 보이는 단추가 없으면 「더보기」 메뉴에서(좁은 폭) @param {Page} p @param {string} name */
async function trigger(p, name) {
  const direct = p
    .locator("main")
    .getByRole("button", { name, exact: true })
    .filter({ visible: true })
  if (await direct.count()) {
    await direct.first().click()
  } else {
    await p
      .locator("main")
      .getByRole("button", { name: "더보기", exact: true })
      .filter({ visible: true })
      .first()
      .click()
    await p.getByRole("menuitem", { name, exact: true }).first().click()
  }
}
/** @param {Page} p */
const dialog = (p) =>
  p
    .locator('[role="dialog"], [role="alertdialog"]')
    .filter({ visible: true })
    .last()
    .waitFor({ timeout: 20000 })
/** 화면이 다 그려질 때까지 @param {Page} p */
async function settle(p) {
  await p.waitForLoadState("networkidle").catch(() => {})
  await p
    .waitForFunction(
      () => !document.querySelector('[aria-busy="true"]'),
      null,
      {
        timeout: 20000,
      },
    )
    .catch(() => {})
  await p.evaluate(() => document.fonts.ready)
}

/** AI 서랍을 열고 급증을 물어 제안 카드가 보일 때까지 — 같은 창에서 이미 물었으면(앞 대화가 남음) 묻지 않음 @param {Page} p */
async function askSpike(p) {
  await trigger(p, "질문하기")
  await dialog(p)
  const ok = p.getByRole("button", { name: "승인", exact: true }).first()
  const ask = p
    .getByRole("button", { name: "광고비가 급증한 캠페인이 있습니까?" })
    .first()
  await Promise.race([
    ok.waitFor({ timeout: 20000 }),
    ask.waitFor({ timeout: 20000 }),
  ])
  if (!(await ok.isVisible())) await ask.click()
  await ok.waitFor({ timeout: 60000 })
  return ok
}

/** @type {View[]} */
const VIEWS = [
  {
    key: "sc1",
    id: "SC-1",
    name: "로그인",
    anon: true,
    path: () => "/login",
    sian: ["sian-login/p2-sc1-login-center"],
  },
  {
    key: "sc1-1",
    id: "SC-1.1",
    name: "초대 받기",
    anon: true,
    path: (d) => `/invite/${d.invite}`,
    sian: ["sian-w8/p2-sc1-invite"],
  },
  {
    key: "sc2",
    id: "SC-2",
    name: "통합 매출",
    path: () => "/",
    sian: ["palette/p2-sc2-sales"],
    note: "시안 그림은 D-023(밝은 모드 흰 본문) 전 판 — 본문이 미색",
  },
  {
    key: "sc2-1",
    id: "SC-2.1",
    name: "AI 질문 서랍",
    path: () => "/",
    viewport: true,
    act: async (p) => {
      await trigger(p, "질문하기")
      await dialog(p)
    },
    sian: ["sian-w8/p2-sc2-ask"],
  },
  {
    key: "sc2-2",
    id: "SC-2.2",
    name: "지표 칸 고르기",
    path: () => "/",
    viewport: true,
    act: async (p) => {
      await trigger(p, "지표 칸 고르기")
      await dialog(p)
    },
    sian: ["sian-w8/p2-sc2-tiles"],
  },
  {
    key: "sc2-3",
    id: "SC-2.3",
    name: "지표 정의",
    path: () => "/",
    viewport: true,
    act: async (p) => {
      await p
        .getByText("지표 정의", { exact: true })
        .first()
        .scrollIntoViewIfNeeded()
    },
    sian: ["sian-w8/p2-sc2-tiles"],
    note: "자리가 다름 — 시안은 지표 칸 고르기 창 안, 실제는 쪽 맨 아래 「기준」 절의 표(D-025)",
  },
  {
    key: "sc2-4",
    id: "SC-2.4",
    name: "제안 카드",
    path: () => "/",
    viewport: true,
    act: async (p) => {
      await askSpike(p)
    },
    sian: ["sian-w12/p2-sc2-proposal"],
  },
  {
    key: "sc2-5",
    id: "SC-2.5",
    name: "승인 확인 창",
    path: () => "/",
    viewport: true,
    act: async (p) => {
      await (await askSpike(p)).click()
      await p
        .getByRole("button", { name: "승인하고 실행" })
        .waitFor({ timeout: 20000 })
    },
    sian: ["sian-w12/p2-sc2-approve"],
  },
  {
    key: "sc3",
    id: "SC-3",
    name: "수집 로그",
    path: () => "/collect",
    sian: ["palette/p2-sc3-collect"],
    note: "시안 그림은 D-023 전 판",
  },
  {
    key: "sc3-1",
    id: "SC-3.1",
    name: "기간 다시 수집 창",
    path: () => "/collect",
    viewport: true,
    act: async (p) => {
      await trigger(p, "기간 다시 수집")
      await dialog(p)
    },
    sian: ["sian-w8/p2-sc3-recollect"],
  },
  {
    key: "sc3-2",
    id: "SC-3.2",
    name: "처음부터 다시 받기 창",
    path: () => "/collect",
    viewport: true,
    act: async (p) => {
      await trigger(p, "처음부터 다시 받기")
      await dialog(p)
    },
    sian: ["sian-w8/p2-sc3-resync"],
  },
  {
    key: "sc3-4",
    id: "SC-3.4",
    name: "수집 로그 내려받기",
    path: () => "/collect",
    viewport: true,
    act: async (p) => {
      await trigger(p, "내려받기")
      await dialog(p)
    },
    sian: ["sian-w8/p2-sc3-download"],
  },
  {
    key: "sc4",
    id: "SC-4",
    name: "작업 상세 서랍",
    path: (d) => `/collect?job=${d.job}`,
    viewport: true,
    act: async (p) => {
      await dialog(p)
    },
    sian: ["palette/p2-sc4-job"],
    note: "시안 그림은 D-023 전 판",
  },
  {
    key: "sc4-1",
    id: "SC-4.1",
    name: "사건 줄 전체 페이지",
    path: (d) => `/collect/jobs/${d.job}`,
    sian: ["sian-w8/p2-sc4-events"],
  },
  {
    key: "sc5",
    id: "SC-5",
    name: "사고 스위치",
    path: () => "/collect/faults",
    sian: ["sian-w8/p2-sc5-faults"],
    note: "꼴이 다름 — 시안은 세로 줄, 실제는 곳 × 사고 행렬(L1 · J-24)",
  },
  {
    key: "sc6",
    id: "SC-6",
    name: "연결 목록",
    path: () => "/connections",
    sian: ["palette/p2-sc6-connections"],
    note: "시안 그림은 D-023 전 판",
  },
  {
    key: "sc6-1",
    id: "SC-6.1",
    name: "연결 추가 — 곳 고르기",
    path: () => "/connections/new",
    sian: ["sian-w8/p2-sc6-add"],
  },
  {
    key: "sc6-1b",
    id: "SC-6.1",
    name: "연결 추가 — 인증 정보",
    path: (d) => `/connections/new?source=${d.mall}`,
    sian: ["sian-w8/p2-sc6-add-credentials"],
  },
  {
    key: "sc6-2",
    id: "SC-6.2",
    name: "연결 상세 — 개요 탭",
    path: (d) => `/connections/${d.conn}?tab=overview`,
    sian: ["palette/p2-sc6-connection", "sian-w8/p2-sc6-connection"],
  },
  {
    key: "sc6-3",
    id: "SC-6.3",
    name: "연결 상세 — 기록 탭",
    path: (d) => `/connections/${d.conn}?tab=history`,
    sian: ["sian-w8/p2-sc6-history"],
  },
  {
    key: "sc6-4",
    id: "SC-6.4",
    name: "연결 상세 — 설정 탭",
    path: (d) => `/connections/${d.conn}?tab=settings`,
    sian: ["sian-w8/p2-sc6-settings"],
  },
  {
    key: "sc6-4b",
    id: "SC-6.4",
    name: "다시 연결",
    path: (d) => `/connections/${d.conn}/reconnect`,
    sian: ["sian-w8/p2-sc6-add-credentials"],
    note: "다시 연결 전용 시안이 없어 연결 추가의 인증 정보 시안과 견줌",
  },
  {
    key: "sc6-5",
    id: "SC-6.5",
    name: "파일 올리기",
    path: (d) => `/connections/${d.file}/upload`,
    sian: ["sian-w8/p2-sc6-upload"],
  },
  {
    key: "sc6-6",
    id: "SC-6.6",
    name: "손 입력",
    path: (d) => `/connections/${d.file}/manual`,
    sian: ["sian-w8/p2-sc6-manual"],
  },
  {
    key: "sc6-7",
    id: "SC-6.7",
    name: "통장 연결 — 은행 고르기",
    path: () => "/connections/new/bank",
    sian: ["sian-w13/p2-sc6-bank-pick"],
  },
  {
    key: "sc6-7b",
    id: "SC-6.7",
    name: "통장 연결 — 빠른조회 로그인",
    path: () => "/connections/new/bank?step=auth",
    viewport: true,
    sian: ["sian-w13/p2-sc6-bank-auth"],
  },
  {
    key: "sc6-7c",
    id: "SC-6.7",
    name: "은행 계정 상세",
    path: (d) => `/connections/${d.bank}`,
    sian: ["sian-w13/p2-sc6-bank-list", "sian-w13/p2-sc6-bank"],
  },
  {
    key: "sc7",
    id: "SC-7",
    name: "비용 · 목표 — 판매 수수료",
    path: () => "/settings/costs",
    sian: ["sian-w7/p2-sc7-costs"],
  },
  {
    key: "sc7b",
    id: "SC-7",
    name: "비용 · 목표 — 목표",
    path: () => "/settings/costs?tab=targets",
    sian: ["sian-w7/p2-sc7-targets"],
  },
  {
    key: "sc8",
    id: "SC-8",
    name: "알림 · 보고 설정",
    path: () => "/settings/notify",
    sian: ["sian-w8/p2-sc8-settings"],
  },
  {
    key: "sc8-1",
    id: "SC-8.1",
    name: "알림함",
    path: () => "/notifications",
    sian: ["sian-w8/p2-sc8-inbox"],
  },
  {
    key: "sc8-2",
    id: "SC-8.2",
    name: "모의 수신함",
    anon: true,
    path: (d) => `/mock-inbox/${d.inbox}`,
    sian: ["sian-w8/p2-sc8-mock-inbox"],
  },
  {
    key: "sc9",
    id: "SC-9",
    name: "멤버 · 역할",
    path: () => "/settings/members",
    sian: ["sian-w7/p2-sc9-members"],
  },
  {
    key: "sc9b",
    id: "SC-9",
    name: "초대 창",
    path: () => "/settings/members",
    viewport: true,
    act: async (p) => {
      await trigger(p, "초대")
      await dialog(p)
    },
    sian: ["sian-w7/p2-sc9-invite"],
  },
  {
    key: "sc10",
    id: "SC-10",
    name: "에이전트 기록",
    path: () => "/agent",
    sian: ["sian-w12/p2-sc10-agent"],
  },
  {
    key: "sc10-1",
    id: "SC-10.1",
    name: "에이전트 기록 한 건",
    path: (d) => `/agent?run=${d.run}`,
    viewport: true,
    act: async (p) => {
      await dialog(p)
    },
    sian: ["sian-w12/p2-sc10-run"],
  },
  {
    key: "sc11",
    id: "SC-11",
    name: "입금 대조",
    path: () => "/recon",
    sian: ["sian-w13/p2-sc11-recon"],
  },
  {
    key: "sc11-1",
    id: "SC-11.1",
    name: "대조 한 건 서랍",
    path: (d) => `/recon?case=${d.mismatch}`,
    viewport: true,
    act: async (p) => {
      await dialog(p)
    },
    sian: ["sian-w13/p2-sc11-case"],
  },
  {
    key: "sc11-2",
    id: "SC-11.2",
    name: "처리 창",
    path: (d) => `/recon?case=${d.mismatch}&step=resolve`,
    viewport: true,
    act: async (p) => {
      await dialog(p)
    },
    sian: ["sian-w13/p2-sc11-resolve", "sian-w13/p2-sc11-undo"],
    note: "되돌리기 확인 창은 아래 상태 견본(SC-11.2)에",
  },
  {
    key: "sc11-3",
    id: "SC-11.3",
    name: "이어 붙이기 창",
    path: (d) => `/recon?case=${d.missing}&step=link`,
    viewport: true,
    act: async (p) => {
      await dialog(p)
    },
    sian: ["sian-w13/p2-sc11-link"],
  },
  {
    key: "sc12",
    id: "SC-12",
    name: "운영 지표",
    path: () => "/collect/metrics",
    sian: ["sian-w13/p2-sc12-metrics"],
  },
  // 데이터를 바꾸는 것은 뒤에: 실행 취소(남은 작업을 넣음) · 앱 껍데기 경고 띠(사고를 켬)
  {
    key: "sc3-3",
    id: "SC-3.3",
    name: "실행 취소 확인",
    path: () => "/collect",
    viewport: true,
    act: async (p) => {
      // 실행 줄 메뉴(e2e collect-actions와 같은 고르개) — 맨 위가 방금 넣은 남은 작업
      // 좁은 폭(360)은 표가 카드로 바뀜 → 읽는 이름 「<시각> 실행」이 든 메뉴 단추부터
      const named = p
        .locator('main button[aria-haspopup][aria-label*="실행"]')
        .filter({ visible: true })
      await (
        (await named.count())
          ? named
          : p
              .locator("main table tbody button[aria-haspopup]")
              .filter({ visible: true })
      )
        .first()
        .click()
      await p
        .locator('[role="menu"]')
        .getByText("실행 취소", { exact: true })
        .first()
        .click()
      await dialog(p)
    },
    sian: ["sian-w8/p2-sc3-cancel"],
  },
  {
    key: "sh1",
    id: "SH-1",
    name: "앱 껍데기(사고가 켜진 경고 띠)",
    path: () => "/collect",
    viewport: true,
    sian: ["palette/p2-sc3-collect"],
    note: "셸 시안은 화면마다의 시안 그림 안에 있음(옆 메뉴 · 머리말)",
  },
]

/** 사고 손잡이(이 앱의 모의 관리 주소) */
async function fault(
  /** @type {string} */ base,
  /** @type {string} */ source,
  /** @type {string} */ name,
  on = true,
) {
  const r = await fetch(`${base}/mock/_admin/faults`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ADMIN_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tenant: "a", source, fault: name, on }),
  })
  if (r.status !== 200)
    throw new Error(
      `사고 ${source} ${name} ${on} → ${r.status} ${await r.text()}`,
    )
}

/** 곳들을 받아 큐를 비움(e2e recon-screen과 같은 꼴) */
async function collect(
  /** @type {string} */ url,
  /** @type {string} */ base,
  /** @type {string[]} */ sources,
) {
  const db = newDb(url, "sss-j76")
  try {
    const ids = (
      await q(
        url,
        "SELECT id::text AS id FROM source_account WHERE source_code = ANY($1::text[])",
        [sources],
      )
    ).map((r) => /** @type {string} */ (r.id))
    await enqueue(db, {
      kind: "manual",
      requestId: `j76-${randomBytes(4).toString("hex")}`,
      accountIds: ids,
      window: windowAgo(62, -1),
    })
    for (let i = 0; i < 10; i++) {
      const out = await runTenant(
        runContext(db, "a", `j76-run-${i}`, {
          baseUrl: base,
          sleep: async () => {},
          afterRun: false,
        }),
      )
      if (out.waiting === 0) break
    }
  } finally {
    await db.$disconnect()
  }
}

/** 광고비 급증 줄(e2e agent와 같은 꼴) @param {string} url */
async function spike(url) {
  const g1 = await accountId(url, "b1", "ad-g")
  const y = new Date(Date.now() + 9 * 3600000 - 86400000)
    .toISOString()
    .slice(0, 10)
  await q(
    url,
    `DELETE FROM daily_group_total WHERE account_id = $1::uuid AND group_kind = 'campaign' AND group_key = 'G1-01' AND business_day BETWEEN $2::date - 7 AND $2::date`,
    [g1, y],
  )
  for (let i = 7; i >= 0; i--)
    await q(
      url,
      `INSERT INTO daily_group_total (account_id, business_day, group_kind, group_key, group_name, status, amount_won, item_count)
       VALUES ($1::uuid, $2::date - $3::int, 'campaign', 'G1-01', '겨울 신상 캠페인', 'normal', $4, 1)`,
      [g1, y, i, i === 0 ? 900000 : 300000],
    )
}

async function main() {
  // 묶음으로 나눠 돌림(ONLY) — 그때는 앞 묶음 그림을 지우지 않고 결과를 묶음마다 따로 남김
  if (!ONLY.length && process.env.STATES !== "only")
    rmSync(OUT, { recursive: true, force: true })
  mkdirSync(OUT, { recursive: true })
  const TAG =
    (process.env.STATES === "only" ? "states-" : "") + (ONLY.join("_") || "all")
  const env = await prepareLocal({ targets: TARGETS, fresh: true })
  const url = env.DATABASE_URL_A
  const srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: {
      MOCK_ADMIN_KEY: ADMIN_KEY,
      MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
      LAYOUT_PREVIEW: "1",
      TZ: "UTC",
    },
  })
  const browser = await chromium.launch()
  /** @type {{ views: any[], states: any[], errors: string[] }} */
  const results = { views: [], states: [], errors: [] }
  /** @param {import("playwright").BrowserContext} ctx @param {string} account */
  const login = async (ctx, account = "demo-a") => {
    const p = await ctx.newPage()
    await p.goto(`${srv.base}/login`, { waitUntil: "networkidle" })
    await Promise.all([
      p.waitForURL((u) => u.pathname === "/", { timeout: 60000 }),
      p.click(`button[name="account"][value="${account}"]`),
    ])
    await p.close()
  }
  try {
    const base = await prepareData({ url, browser, base: srv.base, login })
    await fault(srv.base, "bank-k", "deposit_short")
    await fault(srv.base, "bank-k", "deposit_relabel")
    await collect(url, srv.base, ["bank-k"])
    await collect(url, srv.base, ["settle-p"])
    await fault(srv.base, "bank-k", "deposit_short", false)
    await fault(srv.base, "bank-k", "deposit_relabel", false)
    await spike(url)
    const one = async (/** @type {string} */ sql) => {
      const [r] = await q(url, sql)
      return r ? String(Object.values(r)[0]) : ""
    }
    /** @type {Data} */
    const d = {
      ...base,
      base: srv.base,
      bank: await one(
        "SELECT id::text FROM source_account WHERE source_code = 'bank-k' LIMIT 1",
      ),
      mall: await one(
        "SELECT code FROM source WHERE code LIKE 'mall-%' ORDER BY code LIMIT 1",
      ),
      run: await one(
        "SELECT id::text FROM agent_run ORDER BY started_at LIMIT 1",
      ),
      mismatch: await one(
        "SELECT id::text FROM recon_case WHERE status = 'amount_diff' ORDER BY id LIMIT 1",
      ),
      missing: await one(
        "SELECT id::text FROM recon_case WHERE status IN ('missing', 'no_statement') ORDER BY status, id LIMIT 1",
      ),
    }
    console.log(`준비: ${JSON.stringify({ ...d, invite: "…", inbox: "…" })}`)

    const views = (process.env.STATES === "only" ? [] : VIEWS).filter(
      (v) => !ONLY.length || ONLY.some((o) => inGroup(v.id, o)),
    )
    for (const v of views) {
      if (v.key === "sh1") await fault(srv.base, "bank-k", "deposit_short")
      if (v.key === "sc3-3") {
        const db = newDb(url, "sss-j76-q")
        const ids = (
          await q(
            url,
            "SELECT id::text AS id FROM source_account WHERE brand_id IS NOT NULL LIMIT 3",
          )
        ).map((r) => String(r.id))
        await enqueue(db, {
          kind: "manual",
          requestId: "j76-cancel",
          accountIds: ids,
          window: windowAgo(3, -1),
        }).finally(() => db.$disconnect())
      }
      const modes = [
        {
          tag: "light",
          opts: { colorScheme: /** @type {const} */ ("light") },
          widths: WIDTHS,
        },
        {
          tag: "dark",
          opts: { colorScheme: /** @type {const} */ ("dark") },
          widths: WIDTHS,
        },
        {
          tag: "forced",
          opts: { forcedColors: /** @type {const} */ ("active") },
          widths: [1280],
        },
      ]
      for (const m of modes) {
        // 제안 카드 · 승인 창: 창마다 새로 묻게 앞 질문을 지움(대기 제안이 남으면 같은 급증에 새 카드가 안 나옴)
        if (v.key === "sc2-4" || v.key === "sc2-5")
          await q(
            url,
            "DELETE FROM agent_run WHERE question LIKE '광고비가 급증%'",
          )
        const ctx = await browser.newContext({
          ...m.opts,
          locale: "ko-KR",
          timezoneId: "Asia/Seoul",
          reducedMotion: "reduce",
        })
        if (!v.anon) await login(ctx)
        const p = await ctx.newPage()
        for (const w of m.widths) {
          const file = `${v.key}-${m.tag}-${w}.jpg`
          try {
            await p.setViewportSize({ width: w, height: 900 })
            await p.goto(srv.base + v.path(d), {
              waitUntil: "domcontentloaded",
            })
            await settle(p)
            if (v.act) await v.act(p, d)
            await settle(p)
            const shot = /** @type {const} */ ({
              path: join(OUT, file),
              type: "jpeg",
              quality: 70,
            })
            if (v.viewport) await p.screenshot(shot)
            else await fullShotPw(p, shot)
            results.views.push({
              key: v.key,
              id: v.id,
              name: v.name,
              mode: m.tag,
              width: w,
              file,
              sian: v.sian,
              note: v.note,
            })
          } catch (e) {
            // 실패한 그때 화면(원인 찾기) — 아티팩트에는 넣지 않음
            await p
              .screenshot({
                path: join(OUT, `ERR-${file}`),
                type: "jpeg",
                quality: 60,
              })
              .catch(() => {})
            results.errors.push(
              `${file}: ${String(e).split("\n").slice(0, 3).join(" / ")}`,
            )
            console.log(`✗ ${file}: ${String(e).split("\n")[0]}`)
          }
        }
        await ctx.close()
      }
      console.log(`✓ ${v.id} ${v.name}`)
    }
    await fault(srv.base, "bank-k", "deposit_short", false)

    if (process.env.STATES !== "0") {
      const ctx = await browser.newContext({
        locale: "ko-KR",
        timezoneId: "Asia/Seoul",
        reducedMotion: "reduce",
      })
      const p = await ctx.newPage()
      await p.setViewportSize({ width: 1280, height: 900 })
      let n = 0
      for (const [cell, c] of Object.entries(STATE_MAP)) {
        const id = cell.split(" ")[0]
        if (ONLY.length && !ONLY.some((o) => inGroup(id, o))) continue
        for (const pv of c.previews ?? []) {
          const file = `state-${id}-${String(++n).padStart(3, "0")}.jpg`
          try {
            await p.goto(`${srv.base}/layout-preview${pv.url}`, {
              waitUntil: "domcontentloaded",
            })
            await settle(p)
            await fullShotPw(p, {
              path: join(OUT, file),
              type: "jpeg",
              quality: 70,
            })
            results.states.push({ cell, id, url: pv.url, file })
          } catch (e) {
            results.errors.push(
              `${cell} ${pv.url}: ${String(e).split("\n")[0]}`,
            )
          }
        }
      }
      await ctx.close()
      console.log(`✓ 상태 견본 ${results.states.length}`)
    }
  } finally {
    writeFileSync(
      join(OUT, `results-${TAG}.json`),
      JSON.stringify(results, null, 1),
    )
    await browser.close()
    await srv.stop()
  }
  console.log(
    `그림 ${results.views.length} · 상태 ${results.states.length} · 실패 ${results.errors.length}`,
  )
  process.exitCode = results.errors.length ? 1 : 0
}

await main()
