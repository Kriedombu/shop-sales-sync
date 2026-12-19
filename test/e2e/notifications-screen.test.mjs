// 먼저 순서 8(8-H) SC-8 알림 — 실제 화면 동작(REQ-23 · REQ-28 · REQ-33 · REQ-40 · 결정 8-4 ① · E35)
// - 알림함: 안 읽은 수(옆 메뉴 「알림 N」 · 머리) → 줄을 누르면 그 연결로 가고 읽음(내 것만) → 메뉴 수 줄어듦 · 갈래 거르기 · 더 보기 · 모두 읽음
// - 알림 · 보고 설정: 모의 수신함 만들기 → 웹훅 켜짐 · 규칙 저장(바뀐 것만 기록) · 틀린 주소는 칸 오류(변경 0)
//   → 쌓인 알림이 지금 수집 끝에 웹훅으로 감 → 모의 수신함 화면(/mock-inbox/<키>)에서 목록 · 고른 웹훅 머리글 · 본문
// - 조회자: 알림함은 봄(읽음은 내 것만) · 설정은 「관리자만 볼 수 있습니다」 · 메뉴 「알림 · 보고(관리자만)」
// - 실제 화면 넷(알림함 · 설정 · 수신함 목록 · 고른 웹훅) × 3폭 × 밝게 · 어둡게 판정 셋 0
// 상태 견본은 notifications-previews.test.mjs
import { createHash, randomUUID } from "node:crypto"
import axe from "axe-core"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { accountId, q, resetQueue, resetSettings } from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { press } from "./press.mjs"
import { checkPage } from "./render.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const PORT = 3953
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
  // 좁은 폭에서 고른 웹훅을 보이면 kui ListDetailPage가 머리(h1)를 숨김(협업 K-9) — notifications-previews.test.mjs와 같음
  {
    id: "page-has-heading-one",
    selector: "html:has(.kui-list-detail[data-show-detail])",
  },
]
/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
/** 저절로 멈춤 알림이 가리키는 연결(브랜드 첫째 · 모의몰 P) */
let API = ""

beforeAll(async () => {
  await clean()
  const [b] = await q(URL_A, "SELECT id FROM brand ORDER BY id LIMIT 1")
  API = await accountId(URL_A, b.id, "mall-p")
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
  await clean()
  await resetQueue(URL_A) // 다음 파일이 빈 큐를 전제로 함
})

/** 알림 · 규칙 · 웹훅 · 모의 수신함 · 행동 기록을 처음대로(다음 파일이 빈 큐 · 기본 설정을 전제로 함) */
async function clean() {
  await resetQueue(URL_A)
  await resetSettings(URL_A)
  await q(
    URL_A,
    `DELETE FROM notification_read; DELETE FROM webhook_delivery; DELETE FROM notification;
     DELETE FROM webhook_endpoint; DELETE FROM mock.inbox; DELETE FROM mock.inbox_key;
     DELETE FROM operator_action WHERE kind LIKE 'notify.%' OR kind LIKE 'collect.%'`,
  )
}

/** 알림 한 줄을 쌓음(앱이 쌓는 꼴 그대로 — 켠 받는 곳마다 보낼 줄) */
async function note(
  /** @type {string} */ kind,
  /** @type {Record<string, unknown>} */ subject,
  /** @type {string} */ title,
) {
  const [r] = await q(
    URL_A,
    `INSERT INTO notification (kind, idem_key, subject, title, body, created_at)
     VALUES ($1::notification_kind, $2, $3::jsonb, $4, $5, clock_timestamp()) RETURNING id::text`,
    [
      kind,
      `e2e:${randomUUID()}`,
      JSON.stringify(subject),
      title,
      `${title} 본문`,
    ],
  )
  await q(
    URL_A,
    `INSERT INTO webhook_delivery (notification_id, endpoint_id)
     SELECT $1::bigint, e.id FROM webhook_endpoint e WHERE e.enabled`,
    [r.id],
  )
  return /** @type {string} */ (r.id)
}

async function fresh() {
  return openPage(await browser.createBrowserContext())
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

/** 체크박스 · 스위치를 이름 앞부분으로 찾아 마우스로 누르고, 켜짐이 바뀐 것을 확인 */
async function toggle(
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string} */ text,
) {
  const was = await page.evaluate((t) => {
    document
      .querySelectorAll("[data-e2e]")
      .forEach((e) => e.removeAttribute("data-e2e"))
    const input = [
      ...document.querySelectorAll(
        'input[type="checkbox"], input[role="switch"]',
      ),
    ].find((i) => (i.closest("label")?.textContent ?? "").trim().startsWith(t))
    const box = input?.closest("label")
    if (!input || !box) return null
    box.setAttribute("data-e2e", "1")
    return /** @type {HTMLInputElement} */ (input).checked
  }, text)
  expect(was, `켜고 끄는 칸 「${text}」`).not.toBeNull()
  await page.click("[data-e2e]")
  await page.waitForFunction(
    (w) =>
      /** @type {HTMLInputElement | null} */ (
        document.querySelector("[data-e2e] input")
      )?.checked === !w,
    {},
    was,
  )
}

/** 옆 메뉴 알림 항목 글(「알림」 · 「알림 3」) */
const navNote = (/** @type {import("puppeteer").Page} */ page) =>
  page.evaluate(
    () =>
      document
        .querySelector('nav a[href="/notifications"]')
        ?.textContent?.trim() ?? null,
  )

/** 사람마다 읽은 수 */
const reads = async (/** @type {string} */ who) =>
  (
    await q(
      URL_A,
      "SELECT count(*)::int AS n FROM notification_read WHERE operator_id = $1",
      [who],
    )
  )[0].n

/** 행동 기록(종류 → 줄 수) */
async function actions() {
  const r = await q(
    URL_A,
    "SELECT kind, count(*)::int AS n FROM operator_action WHERE kind LIKE 'notify.%' GROUP BY kind ORDER BY kind",
  )
  return Object.fromEntries(r.map((x) => [x.kind, x.n]))
}

describe("SC-8 알림 실제 화면 (8-H)", () => {
  it(
    "알림함: 메뉴 수 → 줄 누르면 그 연결로 · 읽음(내 것만) · 메뉴 수 줄어듦 · 거르기 · 더 보기 · 모두 읽음",
    { timeout: 300000 },
    async () => {
      const job = randomUUID()
      await note(
        "job_failed_final",
        { job, account: API },
        "수집 끝내 실패 — e2e 하나",
      )
      const paused = await note(
        "source_auto_paused",
        { account: API, job },
        "연결 저절로 멈춤 — e2e 둘",
      )
      await note(
        "report_daily",
        { from: "2026-12-17", to: "2026-12-17" },
        "일간 보고 — e2e 셋",
      )
      const page = await fresh()
      await frame(page, 1280, "light")
      await login(page, "demo-a")
      await page.goto(`${srv.base}/notifications`, {
        waitUntil: "networkidle0",
      })
      await waitText(page, "안 읽은 알림 3개")
      expect(await navNote(page)).toBe("알림 3")
      // 저절로 멈춤 줄 → 그 연결 상세 · 읽음 한 줄 · 메뉴 「알림 2」
      await Promise.all([
        page.waitForFunction(
          (p) => location.pathname === p,
          {},
          `/connections/${API}`,
        ),
        page.click(`[data-note="${paused}"] a`),
      ])
      await waitText(page, "연결 상세")
      await page.waitForFunction(
        () =>
          document
            .querySelector('nav a[href="/notifications"]')
            ?.textContent?.trim() === "알림 2",
      )
      expect(await reads("demo-a")).toBe(1)
      expect(await reads("demo-a-viewer")).toBe(0)
      // 갈래 거르기(주소) · 안 읽음 갈래
      await page.goto(`${srv.base}/notifications?filter=fail`, {
        waitUntil: "networkidle0",
      })
      expect(await page.$$eval("[data-note]", (x) => x.length)).toBe(2)
      await page.goto(`${srv.base}/notifications?filter=unread`, {
        waitUntil: "networkidle0",
      })
      expect(
        await page.$$eval("[data-note]", (x) =>
          x.map((e) => e.getAttribute("data-unread")),
        ),
      ).toEqual(["1", "1"])
      // 더 보기 — 20개를 더 쌓으면 23개 중 15개 → 누르면 23개
      for (let i = 0; i < 20; i++)
        await note(
          "report_weekly",
          { from: "2026-12-08", to: "2026-12-14" },
          `주간 보고 — e2e ${i}`,
        )
      await page.goto(`${srv.base}/notifications`, {
        waitUntil: "networkidle0",
      })
      expect(await page.$$eval("[data-note]", (x) => x.length)).toBe(15)
      await waitText(page, "더 보기(23개 중 15개 보임)")
      await page.click('a[href="/notifications?shown=30"]')
      await page.waitForFunction(
        () => document.querySelectorAll("[data-note]").length === 23,
      )
      // 모두 읽음 → 내 것 23 · 메뉴 「알림」 · 단추 꺼짐 · 조회자는 0 그대로
      await press(page, "모두 읽음으로 표시")
      await waitText(page, "모두 읽음으로 표시했습니다")
      await waitText(page, "안 읽은 알림 0개")
      expect(await reads("demo-a")).toBe(23)
      expect(await reads("demo-a-viewer")).toBe(0)
      expect(await navNote(page)).toBe("알림")
      expect(await buttonState(page, "모두 읽음으로 표시")).toEqual([true])
    },
  )

  it(
    "설정: 모의 수신함 만들기 → 규칙 저장(바뀐 것만 기록) · 틀린 주소 거절 → 지금 수집 끝에 웹훅 → 수신함 화면",
    { timeout: 400000 },
    async () => {
      const page = await fresh()
      await frame(page, 1280, "light")
      await login(page, "demo-a")
      await page.goto(`${srv.base}/settings/notify`, {
        waitUntil: "networkidle0",
      })
      await waitText(page, "모의 수신함을 만들면 웹훅을 볼 수 있습니다")
      await press(page, "모의 수신함 만들기")
      await waitText(page, "모의 수신함을 만들고 웹훅을 켰습니다")
      const [hook] = await q(URL_A, "SELECT url, enabled FROM webhook_endpoint")
      expect(hook.enabled).toBe(true)
      expect(hook.url).toMatch(
        new RegExp(`^${srv.base}/mock/inbox/a-[A-Za-z0-9_-]{22}$`),
      )
      const key = hook.url.split("/mock/inbox/")[1]
      expect(await actions()).toEqual({ "notify.webhook": 1 })
      await waitText(page, "켜짐 — 수집이 끝날 때마다 보냅니다")

      // 규칙 둘을 바꿔 저장 → 규칙 기록 둘(웹훅은 그대로라 기록 없음)
      await toggle(page, "어제 보고")
      await fill(page, "앞 7일 평균보다 몇 % 넘게 바뀌면", "50")
      await press(page, "저장")
      await waitText(page, "저장했습니다")
      expect(
        await q(
          URL_A,
          "SELECT kind::text, enabled, params FROM notification_rule WHERE kind IN ('anomaly', 'report_daily') ORDER BY kind::text",
        ),
      ).toEqual([
        {
          kind: "anomaly",
          enabled: false,
          params: { metric: "sales", pct: 50 },
        },
        { kind: "report_daily", enabled: true, params: { hour: 7 } },
      ])
      expect(await actions()).toEqual({ "notify.rule": 2, "notify.webhook": 1 })
      // 같은 값 다시 저장 → 기록 늘지 않음(8-H jsonb 키 순서 결함의 화면 몫)
      await press(page, "저장")
      await waitText(page, "저장했습니다")
      expect(await actions()).toEqual({ "notify.rule": 2, "notify.webhook": 1 })

      // 틀린 주소 → 칸 오류 · 변경 0
      await fill(page, "웹훅 주소", "https://example.com/hook")
      await press(page, "저장")
      await waitText(page, "고칠 칸 1개")
      await waitText(page, "이 데모의 모의 수신함 주소만 넣을 수 있습니다")
      expect((await q(URL_A, "SELECT url FROM webhook_endpoint"))[0].url).toBe(
        hook.url,
      )
      expect(await actions()).toEqual({ "notify.rule": 2, "notify.webhook": 1 })

      // 쌓인 알림 → 지금 수집 끝(after-run)에 웹훅으로 → 보냄
      const id = await note(
        "job_failed_final",
        { job: randomUUID(), account: API, error_type: "auth" },
        "수집 끝내 실패 — e2e 웹훅",
      )
      await page.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      await press(page, "지금 수집")
      const end = Date.now() + 300000
      for (;;) {
        const [d] = await q(
          URL_A,
          "SELECT status::text AS status FROM webhook_delivery WHERE notification_id = $1::bigint",
          [id],
        )
        if (d?.status === "sent") break
        if (Date.now() > end) throw new Error(`웹훅이 가지 않음(${d?.status})`)
        await new Promise((r) => setTimeout(r, 500))
      }

      // 모의 수신함 화면 — 목록 · 고른 웹훅
      await page.goto(`${srv.base}/mock-inbox/${key}`, {
        waitUntil: "networkidle0",
      })
      await waitText(page, "수집 끝내 실패 — e2e 웹훅")
      await waitText(page, hook.url)
      const [got] = await q(URL_A, "SELECT id::text FROM mock.inbox")
      await page.click(`a[href="?id=${got.id}"]`)
      await waitText(page, "idempotency-key")
      await waitText(page, '"error_type": "auth"')
      // 받는 주소를 그냥 열면 JSON(웹훅 받이 · 앱 서버가 읽는 꼴)
      const raw = await fetch(hook.url, {
        headers: { Accept: "application/json" },
      })
      expect(raw.status).toBe(200)
      expect((await raw.json()).items).toHaveLength(1)
      // 모르는 키 · 꼴이 다른 키
      await page.goto(`${srv.base}/mock-inbox/a-${"x".repeat(22)}`, {
        waitUntil: "networkidle0",
      })
      await waitText(page, "찾을 수 없습니다 — 주소의 수신함 키를 확인하세요")
    },
  )

  it(
    "조회자: 알림함은 봄 · 읽음은 내 것만 · 설정은 관리자만 · 실제 화면 넷 × 3폭 × 밝게 · 어둡게",
    { timeout: 400000 },
    async () => {
      const viewer = await fresh()
      await frame(viewer, 1280, "light")
      await login(viewer, "demo-a-viewer")
      await viewer.goto(`${srv.base}/notifications`, {
        waitUntil: "networkidle0",
      })
      await waitText(viewer, "조회자도 알림을 봅니다")
      expect(await textOf(viewer)).not.toContain("알림 설정")
      const before = await reads("demo-a-viewer")
      await press(viewer, "모두 읽음으로 표시")
      await waitText(viewer, "모두 읽음으로 표시했습니다")
      expect(await reads("demo-a-viewer")).toBeGreaterThan(before)
      expect(
        await viewer.evaluate(() =>
          document
            .querySelector('nav a[href="/settings/notify"]')
            ?.textContent?.trim(),
        ),
      ).toBe("알림 · 보고(관리자만)")
      await viewer.goto(`${srv.base}/settings/notify`, {
        waitUntil: "networkidle0",
      })
      await waitText(viewer, "관리자만 볼 수 있습니다")
      expect(await viewer.$("#notify-form")).toBeNull()

      const [hook] = await q(URL_A, "SELECT url FROM webhook_endpoint")
      const key = hook.url.split("/mock/inbox/")[1]
      const [item] = await q(URL_A, "SELECT id::text FROM mock.inbox LIMIT 1")
      const ctx = await browser.createBrowserContext()
      const first = await openPage(ctx)
      await login(first, "demo-a")
      const pages = [first, await openPage(ctx), await openPage(ctx)]
      const out = []
      for (const scheme of SCHEMES)
        for (const [path, text] of [
          ["/notifications", "안 읽은 알림"],
          ["/settings/notify", "받는 곳"],
          [`/mock-inbox/${key}`, "수집 끝내 실패 — e2e 웹훅"],
          [`/mock-inbox/${key}?id=${item.id}`, "idempotency-key"],
        ])
          out.push(
            ...(await Promise.all(
              pages.map(async (page, i) => {
                await frame(page, WIDTHS[i], scheme)
                await page.goto(`${srv.base}${path}`, {
                  waitUntil: "networkidle0",
                })
                const t = await textOf(page)
                return {
                  path,
                  width: WIDTHS[i],
                  scheme,
                  text:
                    t.includes(text) && !t.includes("잠시 문제가 생겼습니다"),
                  ...(t.includes(text) ? {} : { seen: t.slice(0, 300) }),
                  ...(await judge(page)),
                }
              }),
            )),
          )
      await ctx.close()
      expect(out).toHaveLength(SCHEMES.length * WIDTHS.length * 4)
      expect(
        out.filter(
          (r) => !r.text || r.overflow || r.axe.length || r.render.length,
        ),
      ).toEqual([])
    },
  )
})
