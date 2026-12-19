// 먼저 순서 8(8-G) SC-6 연결 — 실제 화면 동작(REQ-27 · REQ-34 · REQ-37 · REQ-40 · T-59 · T-69 · E36 · E37 · E38 · 협업 J-26)
// - 연결 상세: 지금 수집(이 연결만 — 그 트리거의 작업이 모두 이 계정) · 멈추기 → 멈춘 띠 → 다시 켜기 · 설정 탭 저절로 멈춤 기준 저장 ·
//   처음부터 다시 받기 확인 창
// - 파일로 넣는 곳: 연결 추가 → 만들기 → 상세(빈 상태) → 견본 파일 그대로 올리기 → 같은 파일 다시(이미 넣은 줄) → 틀린 줄 파일(넣기 막힘)
//   → 손 입력(칸 오류 · 넣기)
// - 다시 연결: 틀린 비밀 → 인증 거절 · 비밀 다시 만들기(모의 판매자 센터) → 시험 연결 맞음 → 저장 → 상세 「다시 연결했습니다」
// - 조회자: 바꾸는 동작 비활성 + 「관리자만 할 수 있습니다」 · 실제 화면 여덟 × 3폭 × 밝게 · 어둡게 판정 셋 0
// 상태 견본은 connections-previews.test.mjs
import { createHash } from "node:crypto"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import axe from "axe-core"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { accountId, q, resetQueue } from "../collect-kit.mjs"
import { checkPage } from "./render.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3951
const ADMIN_KEY = createHash("sha256").update(`${Math.random()}`).digest("hex")
const WIDTHS = [360, 768, 1280]
const SCHEMES = /** @type {const} */ (["light", "dark"])
/** screens.test.mjs와 같은 알려진 kriedombu-ui 결함(결정 D-006) — 이 규칙 · 이 요소만 건너뜀 */
const KNOWN = [
  {
    id: "label-content-name-mismatch",
    selector: 'button[data-slot="admin-user"]',
  },
  { id: "region", selector: ".kui-side-brand" },
]
const VIEWER = "관리자만 할 수 있습니다"
const DIALOG = '[role="alertdialog"], [role="dialog"]'
const TMP = mkdtempSync(join(tmpdir(), "sss-conn-"))
/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
/** 지금 수집 · 멈추기 · 다시 연결을 거는 API 연결(브랜드 첫째 · 모의몰 P) */
let API = ""
let BRAND = ""
/** 시험 앞 자격 증명(앱 · 모의 서버) — 끝나면 되돌린다(뒤 파일이 시드 비밀을 씀) */
/** @type {{ app: any, mock: any } | null} */ let saved = null
/** 만든 파일 곳 */
let FILE = ""

beforeAll(async () => {
  await clean()
  const [b] = await q(URL_A, "SELECT id FROM brand ORDER BY id LIMIT 1")
  BRAND = b.id
  API = await accountId(URL_A, BRAND, "mall-p")
  const [app] = await q(
    URL_A,
    "SELECT client_id, secret FROM source_credential WHERE account_id = $1::uuid",
    [API],
  )
  const [mock] = await q(
    URL_A,
    "SELECT secret_hash, hmac_secret FROM mock.account WHERE client_id = $1",
    [app.client_id],
  )
  saved = { app, mock }
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: {
      MOCK_ADMIN_KEY: ADMIN_KEY,
      MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
    },
  })
  browser = await puppeteer.launch({ headless: true })
})

afterAll(async () => {
  await browser?.close()
  srv?.stop()
  if (saved) {
    await q(
      URL_A,
      "UPDATE source_credential SET secret = $2 WHERE account_id = $1::uuid",
      [API, saved.app.secret],
    )
    await q(
      URL_A,
      "UPDATE mock.account SET secret_hash = $2, hmac_secret = $3 WHERE client_id = $1",
      [saved.app.client_id, saved.mock.secret_hash, saved.mock.hmac_secret],
    )
  }
  await clean()
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함
})

async function clean() {
  await resetQueue(URL_A)
  await q(
    URL_A,
    `DELETE FROM source_account WHERE source_code IN ('file-sales', 'file-ad');
     DELETE FROM operator_action WHERE kind LIKE 'source.%' OR kind LIKE 'file.%'`,
  )
}

async function fresh() {
  return (await browser.createBrowserContext()).newPage()
}

async function login(
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string} */ account,
) {
  await page.goto(`${srv.base}/login`, { waitUntil: "networkidle0" })
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0" }),
    page.click(loginButton(account)),
  ])
}

async function frame(
  /** @type {import("puppeteer").Page} */ page,
  /** @type {number} */ width,
  /** @type {"light" | "dark"} */ scheme,
) {
  await page.setViewport({ width, height: 800 })
  await page.emulateMediaFeatures([
    { name: "prefers-color-scheme", value: scheme },
    { name: "prefers-reduced-motion", value: "reduce" },
  ])
}

/** 가로 스크롤 · axe · checkRender(screens.test.mjs와 같은 판정) */
async function judge(/** @type {import("puppeteer").Page} */ page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  )
  await page.evaluate(axe.source)
  const left = await page.evaluate(async (known) => {
    const r = await /** @type {any} */ (window).axe.run(document)
    /** @type {string[]} */ const out = []
    for (const v of r.violations)
      for (const n of v.nodes) {
        const el = document.querySelector(n.target.join(" "))
        if (!known.some((k) => k.id === v.id && el?.matches(k.selector)))
          out.push(`${v.id}: ${n.target.join(" ")}`)
      }
    return out
  }, KNOWN)
  const render = (await checkPage(page)).violations
  return { overflow, axe: left, render }
}

const textOf = (/** @type {import("puppeteer").Page} */ page) =>
  page.evaluate(() => document.body.innerText)

/** 글이 보일 때까지(고정 시간 기다림 없음) — 못 보면 그때 화면 글을 함께 냄 */
async function waitText(
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string | RegExp} */ t,
) {
  try {
    await (typeof t === "string"
      ? page.waitForFunction((x) => document.body.innerText.includes(x), {}, t)
      : page.waitForFunction(
          (src) => new RegExp(src).test(document.body.innerText),
          {},
          t.source,
        ))
  } catch (e) {
    const main = await page.evaluate(
      () => document.querySelector("main")?.innerText ?? "",
    )
    throw new Error(`「${t}」이 보이지 않음 — 화면: ${main.slice(0, 1200)}`, {
      cause: e,
    })
  }
}

/** 보이는 단추를 이름 앞부분으로(창 안이면 within) — 비활성이면 그 상태를 돌려줌 */
const buttonState = (
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string} */ name,
  /** @type {string} */ within = "body",
) =>
  page.evaluate(
    (n, w) => {
      const all = [
        ...(document.querySelector(w)?.querySelectorAll("button") ?? []),
      ].filter(
        (x) =>
          x.getClientRects().length > 0 && x.textContent?.trim().startsWith(n),
      )
      return all.map(
        (b) => b.disabled || b.getAttribute("aria-disabled") === "true",
      )
    },
    name,
    within,
  )

async function press(
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string} */ name,
  /** @type {string} */ within = "body",
) {
  const ok = await page.evaluate(
    (n, w) => {
      const all = [
        ...(document.querySelector(w)?.querySelectorAll("button") ?? []),
      ]
      const b = all.find(
        (x) =>
          x.getClientRects().length > 0 &&
          x.textContent?.trim().startsWith(n) &&
          !x.disabled &&
          x.getAttribute("aria-disabled") !== "true",
      )
      b?.click()
      return b ? true : all.map((x) => `[${x.textContent?.trim()}]`).join(" ")
    },
    name,
    within,
  )
  expect(ok, `단추 「${name}」`).toBe(true)
}

/** 보이는 입력 칸을 이름(라벨 앞부분)으로 찾아 값을 바꿈 */
async function fill(
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string} */ label,
  /** @type {string} */ value,
) {
  const found = await page.evaluate((l) => {
    const nameOf = (/** @type {HTMLInputElement} */ i) =>
      [
        i.getAttribute("aria-label") ?? "",
        ...[...(i.labels ?? [])].map((x) => x.textContent ?? ""),
        ...(i.getAttribute("aria-labelledby") ?? "")
          .split(" ")
          .map((id) => document.getElementById(id)?.textContent ?? ""),
      ]
        .join(" ")
        .trim()
    document
      .querySelectorAll("[data-e2e]")
      .forEach((e) => e.removeAttribute("data-e2e"))
    const hit = [...document.querySelectorAll("input")].find(
      (i) => i.getClientRects().length > 0 && nameOf(i).startsWith(l),
    )
    hit?.setAttribute("data-e2e", "1")
    return !!hit
  }, label)
  expect(found, `칸 「${label}」`).toBe(true)
  await page.click("[data-e2e]", { count: 3 })
  await page.keyboard.press("Backspace")
  if (value) await page.type("[data-e2e]", value)
  // 수량 칸(NumberField)은 칸을 떠날 때 값이 들어간다
  await page.keyboard.press("Tab")
}

/** 이 연결의 큐가 빌 때까지(after()로 도는 수집) */
async function drained(/** @type {string} */ acc) {
  const end = Date.now() + 240000
  for (;;) {
    const [r] = await q(
      URL_A,
      "SELECT count(*)::int AS n FROM collect_job WHERE account_id = $1::uuid AND status IN ('queued', 'running')",
      [acc],
    )
    if (r.n === 0) return
    if (Date.now() > end) throw new Error(`큐가 비지 않음(${r.n})`)
    await new Promise((res) => setTimeout(res, 300))
  }
}

/** 파일 고르기 칸에 파일을 넣음 */
async function choose(
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string} */ name,
  /** @type {Buffer | string} */ body,
) {
  const path = join(TMP, name)
  writeFileSync(path, body)
  const input = await page.$('input[type="file"]')
  if (!input) throw new Error("파일 칸 없음")
  await /** @type {import("puppeteer").ElementHandle<HTMLInputElement>} */ (
    input
  ).uploadFile(path)
}

describe("SC-6 연결 실제 화면 (8-G)", () => {
  it(
    "연결 상세: 지금 수집(이 연결만) · 멈추기 → 띠 → 다시 켜기 · 저절로 멈춤 기준 저장 · 처음부터 다시 받기",
    { timeout: 300000 },
    async () => {
      const page = await fresh()
      await frame(page, 1280, "light")
      await login(page, "demo-a")
      await page.goto(`${srv.base}/connections/${API}`, {
        waitUntil: "networkidle0",
      })
      await press(page, "지금 수집")
      await waitText(page, "수집을 시작했습니다")
      const trig = await q(
        URL_A,
        `SELECT DISTINCT j.account_id::text AS acc FROM collect_job j JOIN trigger_log t ON t.id = j.trigger_id
         WHERE t.kind = 'manual'`,
      )
      expect(trig.map((r) => r.acc)).toEqual([API])
      await drained(API)

      await page.reload({ waitUntil: "networkidle0" })
      await press(page, "멈추기")
      await waitText(page, "멈췄습니다")
      await waitText(page, "멈춘 연결입니다 —")
      let [acc] = await q(
        URL_A,
        "SELECT paused_at IS NOT NULL AS paused, pause_reason FROM source_account WHERE id = $1::uuid",
        [API],
      )
      expect(acc).toEqual({ paused: true, pause_reason: "manual" })
      // 멈춘 연결은 머리의 주 동작이 「다시 켜기」(지금 수집 없음)
      expect(await buttonState(page, "지금 수집")).toEqual([])
      await press(page, "다시 켜기")
      await waitText(page, "다시 켰습니다")
      ;[acc] = await q(
        URL_A,
        "SELECT paused_at IS NOT NULL AS paused, pause_reason FROM source_account WHERE id = $1::uuid",
        [API],
      )
      expect(acc).toEqual({ paused: false, pause_reason: null })

      // 설정 탭 — 저절로 멈춤 기준(1-10)
      await page.goto(`${srv.base}/connections/${API}?tab=settings`, {
        waitUntil: "networkidle0",
      })
      await fill(page, "연속 실패 횟수", "5")
      await press(page, "저장")
      await waitText(page, "연속 5번 끝내 실패하면 저절로 멈춥니다.")
      const [th] = await q(
        URL_A,
        "SELECT auto_pause_threshold AS n FROM source_account WHERE id = $1::uuid",
        [API],
      )
      expect(th.n).toBe(5)

      // 처음부터 다시 받기 — 확인 창 → 이 곳 · 이 브랜드의 작업
      await press(page, "처음부터 다시 받기")
      await page.waitForSelector(DIALOG)
      await press(page, "다시 받기", DIALOG)
      await waitText(page, "처음부터 다시 받기를 시작했습니다")
      const rs = await q(
        URL_A,
        `SELECT DISTINCT j.account_id::text AS acc FROM collect_job j JOIN trigger_log t ON t.id = j.trigger_id
         WHERE t.kind = 'resync'`,
      )
      expect(rs.map((r) => r.acc)).toEqual([API])
      await drained(API)
      const kinds = await q(
        URL_A,
        "SELECT kind FROM operator_action WHERE kind LIKE 'source.%' ORDER BY id",
      )
      // 지금 수집 · 다시 받기는 트리거 기록(trigger_log)에 — 사람 행동 줄은 바꾼 것만
      expect(kinds.map((r) => r.kind)).toEqual([
        "source.pause",
        "source.resume",
        "source.threshold",
      ])
    },
  )

  it(
    "파일로 넣는 곳: 만들기 → 견본 파일 그대로 → 같은 파일 다시 → 틀린 줄 → 손 입력",
    { timeout: 240000 },
    async () => {
      const page = await fresh()
      await frame(page, 1280, "light")
      await login(page, "demo-a")
      await page.goto(`${srv.base}/connections/new?source=file-sales`, {
        waitUntil: "networkidle0",
      })
      await fill(page, "연결 이름", "시험 행사 매출")
      // 클라이언트 이동(router.push)은 주소가 먼저 바뀌고 내용은 뒤에 온다 — 결과 글을 기다림
      await press(page, "만들기")
      await waitText(page, "파일로 넣는 곳을 만들었습니다")
      const m = page.url().match(/\/connections\/([0-9a-f-]{36})\?done=added/)
      expect(m, page.url()).not.toBeNull()
      FILE = /** @type {RegExpMatchArray} */ (m)[1]
      let t = await textOf(page)
      expect(t).toContain("파일로 넣는 곳을 만들었습니다")
      expect(t).toContain("아직 넣은 줄이 없습니다")
      // 같은 브랜드 · 같은 종류를 또 만들면 「이미 있음」
      await page.goto(`${srv.base}/connections/new?source=file-sales`, {
        waitUntil: "networkidle0",
      })
      await fill(page, "연결 이름", "시험 행사 매출 2")
      await press(page, "만들기")
      await waitText(page, "이 브랜드에는 이 종류의 파일 곳이 이미 있습니다")

      // 견본 파일(로그인한 쪽에서 받음) 그대로 올리기
      await page.goto(`${srv.base}/connections/${FILE}/upload`, {
        waitUntil: "networkidle0",
      })
      const sample = Buffer.from(
        await page.evaluate(async () => {
          const r = await fetch("/api/sample/sales?format=csv")
          return [...new Uint8Array(await r.arrayBuffer())]
        }),
      )
      const lines = sample.toString("utf8").trim().split(/\r?\n/)
      const n = lines.length - 1
      expect(n).toBeGreaterThan(0)
      await choose(page, "sample-sales.csv", sample)
      await waitText(page, `넣을 줄 ${n} · 틀린 줄 0`)
      await press(page, "넣기")
      await waitText(page, `${n}줄을 넣었습니다(이미 넣은 줄 0건)`)
      // 같은 파일 다시 — 한 번만 반영
      await page.reload({ waitUntil: "networkidle0" })
      await choose(page, "sample-sales.csv", sample)
      await waitText(page, `넣을 줄 ${n} · 틀린 줄 0`)
      await press(page, "넣기")
      await waitText(page, `0줄을 넣었습니다(이미 넣은 줄 ${n}건)`)
      // 틀린 줄(E36 · E37) — 줄 번호 · 칸 · 까닭 · 넣기 막힘
      await page.reload({ waitUntil: "networkidle0" })
      await choose(
        page,
        "bad.csv",
        `${lines[0]}\n${lines[1]}\n12/15,행사,abc,1\n`,
      )
      await waitText(page, "틀린 줄 1개 — 고친 뒤 다시 올리세요")
      t = await textOf(page)
      expect(t).toContain("날짜는 YYYY-MM-DD 꼴로 적으세요")
      expect(t).toContain("금액은 숫자만 적으세요")
      expect(await buttonState(page, "넣기")).toEqual([true])

      // 손 입력 — 숫자 칸 오류는 칸 아래 · 고쳐서 넣기
      await page.goto(`${srv.base}/connections/${FILE}/manual`, {
        waitUntil: "networkidle0",
      })
      await fill(page, "1줄 줄 키", "시험-손-1")
      await fill(page, "1줄 금액", "만이천")
      await press(page, "넣기")
      await waitText(page, "틀린 칸 1개")
      await fill(page, "1줄 금액", "12,000")
      await fill(page, "1줄 주문 수", "3")
      await press(page, "넣기")
      await waitText(page, "1줄을 넣었습니다(이미 넣은 줄 0건)")
      const log = await q(
        URL_A,
        "SELECT kind FROM operator_action WHERE kind LIKE 'file.%' OR kind = 'source.connect' ORDER BY id",
      )
      expect(log.map((r) => r.kind)).toEqual([
        "source.connect",
        "file.upload",
        "file.upload",
        "file.rows",
      ])
      // 상세 개요는 빈 상태가 아님 · 목록에 파일 곳
      await page.goto(`${srv.base}/connections/${FILE}`, {
        waitUntil: "networkidle0",
      })
      expect(await textOf(page)).not.toContain("아직 넣은 줄이 없습니다")
      await page.goto(`${srv.base}/connections?kind=file`, {
        waitUntil: "networkidle0",
      })
      expect(await textOf(page)).toContain("시험 행사 매출")
    },
  )

  it(
    "다시 연결: 틀린 비밀 → 인증 거절 · 비밀 다시 만들기 → 시험 연결 맞음 → 저장 → 상세",
    { timeout: 180000 },
    async () => {
      const page = await fresh()
      await frame(page, 1280, "light")
      await login(page, "demo-a")
      await page.goto(`${srv.base}/connections/${API}/reconnect`, {
        waitUntil: "networkidle0",
      })
      // 시험 전에는 저장이 막힘
      expect(await buttonState(page, "저장")).toEqual([true])
      await fill(page, "클라이언트 비밀", "wrong-secret")
      await press(page, "시험 연결")
      await waitText(page, "자격이 틀립니다")
      expect(await buttonState(page, "저장")).toEqual([true])

      await press(page, "비밀 다시 만들기")
      await page.waitForSelector(DIALOG)
      await press(page, "비밀 다시 만들기", DIALOG)
      await waitText(page, "새 비밀을 칸에 넣었습니다")
      const secret = await page.evaluate(
        () =>
          /** @type {HTMLInputElement | undefined} */ (
            [
              ...document.querySelectorAll('input[type="password"], input'),
            ].find(
              (i) => /** @type {HTMLInputElement} */ (i).value.length === 48,
            )
          )?.value,
      )
      expect(secret).toMatch(/^[0-9a-f]{48}$/)
      await press(page, "시험 연결")
      await waitText(page, "맞습니다 — 연결할 수 있습니다")
      await press(page, "저장")
      await waitText(page, "다시 연결했습니다")
      expect(page.url()).toContain(`/connections/${API}?done=reconnected`)
      expect(await textOf(page)).toContain("다시 연결했습니다")
      const [cred] = await q(
        URL_A,
        "SELECT secret FROM source_credential WHERE account_id = $1::uuid",
        [API],
      )
      expect(cred.secret).toBe(secret)
      // 설정 탭은 끝 4자만
      await page.goto(`${srv.base}/connections/${API}?tab=settings`, {
        waitUntil: "networkidle0",
      })
      const t = await textOf(page)
      expect(t).toContain(`•••• ${String(secret).slice(-4)}`)
      expect(t).not.toContain(String(secret))
      const log = await q(
        URL_A,
        "SELECT kind, detail FROM operator_action WHERE kind IN ('source.secret', 'source.reconnect') ORDER BY id",
      )
      expect(log.map((r) => r.kind)).toEqual([
        "source.secret",
        "source.reconnect",
      ])
      expect(JSON.stringify(log)).not.toContain(String(secret))
    },
  )

  it(
    "조회자: 바꾸는 동작 비활성 + 「관리자만」 · 실제 화면 여덟 × 3폭 × 밝게 · 어둡게 판정 셋 0",
    { timeout: 400000 },
    async () => {
      const viewer = await fresh()
      await frame(viewer, 1280, "light")
      await login(viewer, "demo-a-viewer")
      await viewer.goto(`${srv.base}/connections/${API}`, {
        waitUntil: "networkidle0",
      })
      expect(await textOf(viewer)).toContain(VIEWER)
      expect(await buttonState(viewer, "지금 수집")).toEqual([true])
      expect(await buttonState(viewer, "멈추기")).toEqual([true])
      await viewer.goto(`${srv.base}/connections/${FILE}/manual`, {
        waitUntil: "networkidle0",
      })
      expect(await textOf(viewer)).toContain(VIEWER)
      expect(await buttonState(viewer, "넣기")).toEqual([])
      expect(await buttonState(viewer, "줄 더하기")).toEqual([true])

      const ctx = await browser.createBrowserContext()
      const first = await ctx.newPage()
      await login(first, "demo-a")
      const pages = [first, await ctx.newPage(), await ctx.newPage()]
      const PATHS = [
        "/connections",
        `/connections/${API}`,
        `/connections/${API}?tab=history`,
        `/connections/${API}?tab=settings`,
        "/connections/new",
        `/connections/${API}/reconnect`,
        `/connections/${FILE}/upload`,
        `/connections/${FILE}/manual`,
      ]
      const out = []
      for (const scheme of SCHEMES)
        for (const path of PATHS)
          out.push(
            ...(await Promise.all(
              pages.map(async (page, i) => {
                await frame(page, WIDTHS[i], scheme)
                await page.goto(`${srv.base}${path}`, {
                  waitUntil: "networkidle0",
                })
                expect(await textOf(page)).not.toContain(
                  "잠시 문제가 생겼습니다",
                )
                return {
                  path,
                  width: WIDTHS[i],
                  scheme,
                  ...(await judge(page)),
                }
              }),
            )),
          )
      await ctx.close()
      expect(out).toHaveLength(SCHEMES.length * WIDTHS.length * PATHS.length)
      expect(
        out.filter((r) => r.overflow || r.axe.length || r.render.length),
      ).toEqual([])
    },
  )
})
