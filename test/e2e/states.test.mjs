// T-45 상태 명세(docs/spec/screens.md 「상태 명세」) — 칸마다 그 상태가 화면에 보이는지
// - 견본: test/states-map.mjs의 견본 쪽을 모두 열어 글 · 자리 표시(busy) · 읽는 이름(aria)을 본다(그림 판정은 화면마다의 견본 시험)
// - 실제 화면: SC-1 로그인(기본 · 로딩 · 오류 · 성공) · 초대 받기(처리 중 · 누르는 사이 거둔 링크) ·
//   세션 만료 · 로그인 없음 → 그 화면 주소를 붙여 로그인으로(SC-2-SC-9 거절)
// 처리 중은 요청을 붙잡아(Puppeteer 요청 가로채기) 늦음을 주입해 본다 — 시간을 재고 기다리지 않는다
import { caseBudget } from "./budget.mjs"
import { createHash } from "node:crypto"
import { readdirSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"
import pg from "pg"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { STATE_MAP } from "../states-map.mjs"
import { openPage } from "./open-page.mjs"
import { press } from "./press.mjs"
import { login, loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const PORT = 3957
const ROOT = join(import.meta.dirname, "../..")
const ACCOUNTS = ["demo-a", "demo-a-viewer", "demo-b", "demo-b-viewer"]
const ENTERING = "들어가는 중"
/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser
/** @type {string} */ let base

/** @param {string} url @param {string} sql @param {unknown[]} [params] */
async function q(url, sql, params = []) {
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  try {
    return (await c.query(sql, params)).rows
  } finally {
    await c.end()
  }
}

/** 두 고객사 DB의 세션 · 담당자 수(변경 0건 확인용) */
async function counts() {
  const one = async (/** @type {string} */ url) =>
    (
      await q(
        url,
        "select (select count(*)::int from session) s, (select count(*)::int from operator) o",
      )
    )[0]
  return { a: await one(env.DATABASE_URL_A), b: await one(env.DATABASE_URL_B) }
}

beforeAll(async () => {
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: { LAYOUT_PREVIEW: "1" },
  })
  base = srv.base
  browser = await puppeteer.launch({ headless: true })
})

afterAll(async () => {
  await browser?.close()
  await srv?.stop()
})

/**
 * 폼 단추 기록기를 문서에 심는다 — 이동이 걸린 동안은 바깥(Puppeteer · CDP)의 평가가 끝나지 않으므로(8-J 잼: 요청을 붙잡든
 * 망을 늦추든 30초 시간 초과) 문서 안에서 바뀔 때마다 단추 상태를 sessionStorage(같은 탭의 이동 뒤에도 남음)에 적고,
 * 처음 「들어가는 중」이 보인 때에 다시 보내 본다(폼 제출 · 단추마다 누름 → 제출 사건마다 막혔는지). 도착한 뒤 formRecord로 읽는다
 * @param {import("puppeteer").Page} page
 */
const recordForm = (page) =>
  page.evaluate((entering) => {
    sessionStorage.removeItem("t45")
    /** @param {string} k @param {unknown} v */
    const rec = (k, v) => {
      const all = JSON.parse(sessionStorage.getItem("t45") ?? "[]")
      all.push([k, v])
      sessionStorage.setItem("t45", JSON.stringify(all))
    }
    // 처리 중 kui가 더하는 숨은 제출 단추는 뺀다
    const snap = () =>
      [...document.querySelectorAll("form button")]
        .filter((b) => !(/** @type {HTMLButtonElement} */ (b).hidden))
        .map((b) => ({
          text: /** @type {HTMLElement} */ (b).innerText.trim(),
          off:
            /** @type {HTMLButtonElement} */ (b).disabled ||
            b.getAttribute("aria-disabled") === "true",
        }))
    let tried = false
    new MutationObserver(() => {
      const now = snap()
      if (tried || !now.some((b) => b.text === entering)) return
      tried = true
      rec("pending", now)
      /** @type {boolean[]} */ const seen = []
      const on = (/** @type {Event} */ e) => seen.push(e.defaultPrevented)
      // React(문서 뿌리)의 듣개 뒤에 돌아 막힘을 그대로 본다
      document.addEventListener("submit", on)
      try {
        document.querySelector("form")?.requestSubmit()
        for (const b of document.querySelectorAll("form button"))
          /** @type {HTMLButtonElement} */ (b).click()
      } finally {
        document.removeEventListener("submit", on)
      }
      rec("again", seen)
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    })
  }, ENTERING)

/** @param {import("puppeteer").Page} page */
async function formRecord(page) {
  /** @type {[string, any][]} */ const all = JSON.parse(
    (await page.evaluate(() => sessionStorage.getItem("t45"))) ?? "[]",
  )
  return Object.fromEntries(all)
}

/** 이 쪽에서 나간 POST 수(경로마다) @param {import("puppeteer").Page} page */
function countPosts(page) {
  /** @type {Record<string, number>} */ const n = {}
  page.on("request", (r) => {
    if (r.method() !== "POST") return
    const p = new URL(r.url()).pathname
    n[p] = (n[p] ?? 0) + 1
  })
  return n
}

/** 폼 단추마다 보이는 글 · 꺼짐(숨은 제출 단추 뺌) @param {import("puppeteer").Page} page */
const buttonsOf = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("form button")]
      .filter((b) => !(/** @type {HTMLButtonElement} */ (b).hidden))
      .map((b) => ({
        text: /** @type {HTMLElement} */ (b).innerText.trim(),
        off:
          /** @type {HTMLButtonElement} */ (b).disabled ||
          b.getAttribute("aria-disabled") === "true",
      })),
  )

/** @param {import("puppeteer").Page} page @param {() => boolean} ok */
const waitAt = (page, ok, timeout = 30000) =>
  page.waitForFunction(ok, { timeout, polling: 100 })

/** @param {import("puppeteer").Page} page */
const bodyText = (page) => page.evaluate(() => document.body.innerText)

/**
 * 견본 쪽(주소)마다 모은 기대 — 명세 칸 여럿이 같은 쪽을 볼 수 있음
 * @type {Map<string, { texts: Set<string>, busy: boolean, aria: Set<string>, cells: Set<string> }>}
 */
const PREVIEW_PAGES = new Map()
for (const [cell, c] of Object.entries(STATE_MAP))
  for (const p of c.previews ?? []) {
    const e = PREVIEW_PAGES.get(p.url) ?? {
      texts: new Set(),
      busy: false,
      aria: new Set(),
      cells: new Set(),
    }
    for (const t of p.texts ?? []) e.texts.add(t)
    for (const a of p.aria ?? []) e.aria.add(a)
    e.busy ||= Boolean(p.busy)
    e.cells.add(cell)
    PREVIEW_PAGES.set(p.url, e)
  }

describe("T-45 견본 — 명세 칸마다 그 상태", () => {
  it(
    "견본 쪽마다 글 · 자리 표시 · 읽는 이름(test/states-map.mjs)",
    caseBudget(PREVIEW_PAGES.size),
    async () => {
      expect(PREVIEW_PAGES.size).toBeGreaterThan(70)
      const ctx = await browser.createBrowserContext()
      const page = await openPage(ctx)
      await page.setViewport({ width: 1280, height: 800 })
      /** @type {string[]} */ const missing = []
      try {
        for (const [url, e] of PREVIEW_PAGES) {
          const res = await page.goto(`${base}/layout-preview${url}`, {
            waitUntil: "networkidle0",
          })
          const where = `${url} (${[...e.cells].join(" · ")})`
          if (res?.status() !== 200)
            missing.push(`${where}: 응답 ${res?.status()}`)
          const seen = await page.evaluate(
            (aria) => ({
              text: document.body.innerText,
              busy: Boolean(
                // 줄 모양 자리 · 답을 만드는 중인 말(AI 질문 서랍) · 처리 중 단추(승인 확인 창 「실행하는 중」)
                document.querySelector(
                  '[data-slot="skeleton-group"][aria-busy="true"], [data-slot="conversation-message"][aria-busy="true"], button[data-pending]',
                ),
              ),
              aria: aria.filter(
                (a) => !document.querySelector(`[aria-label="${a}"]`),
              ),
            }),
            [...e.aria],
          )
          if (seen.text.includes("잠시 문제가 생겼습니다"))
            missing.push(`${where}: 오류 화면`)
          for (const t of e.texts)
            if (!seen.text.includes(t)) missing.push(`${where}: 「${t}」`)
          if (e.busy && !seen.busy) missing.push(`${where}: 자리 표시 없음`)
          for (const a of seen.aria)
            missing.push(`${where}: 읽는 이름 「${a}」`)
        }
      } finally {
        await ctx.close()
      }
      expect(missing).toEqual([])
    },
  )
})

describe("T-45 SC-1 로그인 · 초대 받기(실제 화면)", () => {
  it("SC-1 기본 — 데모 계정 버튼 넷(고객사마다 관리자 · 조회자)", async () => {
    const ctx = await browser.createBrowserContext()
    try {
      const page = await openPage(ctx)
      await page.goto(`${base}/login`, { waitUntil: "networkidle0" })
      const shown = await page.evaluate(
        (sels) =>
          sels.map((s) =>
            /** @type {HTMLElement | null} */ (
              document.querySelector(s)
            )?.innerText.trim(),
          ),
        ACCOUNTS.map(loginButton),
      )
      expect(shown).toEqual([
        "관리자로 체험",
        "조회자로 체험",
        "관리자로 체험",
        "조회자로 체험",
      ])
      expect(await page.$$eval("form button", (b) => b.length)).toBe(4)
    } finally {
      await ctx.close()
    }
  })

  it("SC-1 로딩 — 누른 버튼만 「들어가는 중」 · 나머지 꺼짐 · 다시 보내도 막힘 · 요청 하나 → 성공: 통합 매출", async () => {
    const ctx = await browser.createBrowserContext()
    try {
      const page = await openPage(ctx)
      await page.goto(`${base}/login`, { waitUntil: "networkidle0" })
      await recordForm(page)
      const posts = countPosts(page)
      // 늦음 주입: 응답이 늦어도 처리 중이 보이고 다시 보내지 않는다(망 지연 3초)
      await page.emulateNetworkConditions({
        download: -1,
        upload: -1,
        latency: 3000,
      })
      await press(page, "관리자로 체험")
      // 로그인 화면을 벗어나거나 오류로 돌아올 때까지 — 어디에 닿았는지는 아래에서 단언
      await waitAt(
        page,
        () =>
          location.pathname !== "/login" ||
          new URLSearchParams(location.search).has("error"),
      )
      await page.emulateNetworkConditions(null)
      expect(new URL(page.url()).pathname).toBe("/")
      await page.waitForFunction(
        () => document.querySelector("h1")?.textContent?.includes("통합 매출"),
        { timeout: 30000 },
      )
      const r = await formRecord(page)
      // 누른 것(첫째 · demo-a)만 처리 중 글 · 다른 셋은 꺼짐
      expect(r.pending).toEqual([
        { text: ENTERING, off: true },
        { text: "조회자로 체험", off: true },
        { text: "관리자로 체험", off: true },
        { text: "조회자로 체험", off: true },
      ])
      // 다시 보내기 — 폼 제출은 막힘(꺼진 단추 · 처리 중 단추는 제출 사건을 내지 않음) · 나간 요청은 처음 하나
      expect(r.again.length).toBeGreaterThan(0)
      expect(r.again.every(Boolean)).toBe(true)
      expect(posts["/api/session"]).toBe(1)
    } finally {
      await ctx.close()
    }
  })

  it("SC-1 오류 — 거절된 로그인 → 「로그인하지 못했습니다 · 다시 시도하십시오.」 · 돌아올 주소 그대로 · 세션 0건 → 다시 누르면 들어감", async () => {
    const ctx = await browser.createBrowserContext()
    try {
      const page = await openPage(ctx)
      await page.goto(`${base}/login?next=%2Fcollect`, {
        waitUntil: "networkidle0",
      })
      expect(await bodyText(page)).not.toContain("로그인하지 못했습니다")
      const before = await counts()
      // 거절되는 계정 값으로 바꿔 누름(화면 폼 그대로 — Sec-Fetch-Mode: navigate)
      await page.evaluate((sel) => {
        const b = /** @type {HTMLButtonElement} */ (document.querySelector(sel))
        b.value = "nope"
      }, loginButton("demo-a"))
      await press(page, "관리자로 체험")
      await waitAt(page, () =>
        new URLSearchParams(location.search).has("error"),
      )
      expect(new URL(page.url()).pathname).toBe("/login")
      expect(new URL(page.url()).searchParams.get("next")).toBe("/collect")
      await page.waitForFunction(
        () => document.body.innerText.includes("다시 시도하십시오."),
        { timeout: 30000 },
      )
      const text = await bodyText(page)
      expect(text).toContain("로그인하지 못했습니다")
      expect(text).not.toContain('"code"')
      expect(await counts()).toEqual(before)
      // 다시 누르면 처리 중도 풀려 있고 돌아올 주소로 들어감
      expect((await buttonsOf(page)).map((b) => b.off)).toEqual([
        false,
        false,
        false,
        false,
      ])
      await press(page, "관리자로 체험")
      await waitAt(page, () => location.pathname === "/collect")
      expect((await counts()).a.s).toBe(before.a.s + 1)
    } finally {
      await ctx.close()
    }
  })

  it("초대 받기 — 「들어가기」 → 「들어가는 중」 · 연 뒤에 거둔 링크 → 같은 주소에서 E27 글 · 멤버 · 세션 0건 · 그 뒤 다시 들어가지 못함", async () => {
    const token = Buffer.from(
      crypto.getRandomValues(new Uint8Array(32)),
    ).toString("base64url")
    const hash = createHash("sha256").update(token).digest()
    await q(
      env.DATABASE_URL_A,
      `insert into invite (token_hash, display_name, role, created_by, expires_at)
       values ($1, '상태 시험 담당', 'viewer', 'demo-a', now() + interval '1 day')`,
      [hash],
    )
    const ctx = await browser.createBrowserContext()
    try {
      const page = await openPage(ctx)
      const path = `/invite/a.${token}`
      await page.goto(`${base}${path}`, { waitUntil: "networkidle0" })
      expect(await bodyText(page)).toContain("상태 시험 담당")
      // 화면을 연 뒤(누르기 전) 관리자가 거둠 — 들어가기 요청이 거절되는 경우
      await q(
        env.DATABASE_URL_A,
        "update invite set revoked_at = now() where token_hash = $1",
        [hash],
      )
      const before = await counts()
      await recordForm(page)
      const posts = countPosts(page)
      await press(page, "들어가기")
      await page.waitForFunction(
        () => document.body.innerText.includes("이 초대 링크는 쓸 수 없습니다"),
        { timeout: 30000 },
      )
      expect(new URL(page.url()).pathname).toBe(path)
      const r = await formRecord(page)
      expect(r.pending).toEqual([{ text: ENTERING, off: true }])
      expect(r.again.every(Boolean)).toBe(true)
      expect(posts["/api/session/invite"]).toBe(1)
      expect(await bodyText(page)).not.toContain('"code"')
      expect(await counts()).toEqual(before)
    } finally {
      await ctx.close()
      await q(env.DATABASE_URL_A, "delete from invite where token_hash = $1", [
        hash,
      ])
    }
  })
})

/** app/(app) 아래 화면 주소(동적 칸은 x) */
function appRoutes() {
  const dir = join(ROOT, "app", "(app)")
  /** @type {string[]} */ const out = []
  const walk = (/** @type {string} */ d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (f === "page.tsx") {
        const segs = relative(dir, d)
          .split(sep)
          .filter((s) => s && !/^\(.*\)$/.test(s))
          .map((s) => (/^\[.*\]$/.test(s) ? "x" : s))
        out.push(`/${segs.join("/")}`)
      }
    }
  }
  walk(dir)
  return out.sort()
}

describe("T-45 거절 — 세션 만료 · 로그인 없음(SC-2-SC-9)", () => {
  it("세션 만료 · 로그인 없음 → 그 화면 주소를 붙여 로그인으로 · 들어가면 그 화면", async () => {
    // 검색 칸도 그대로 돌아온다(통합 매출의 브랜드 · 기간)
    const routes = [...appRoutes(), "/?brand=b1", "/collect/faults?from=x"]
    expect(routes.length).toBeGreaterThanOrEqual(16)
    const s = /** @type {string} */ (
      (await login(base, "demo-a")).cookie?.value
    )
    await q(
      env.DATABASE_URL_A,
      "update session set expires_at = now() - interval '1 second' where token_hash = $1",
      [createHash("sha256").update(s.slice(2)).digest()],
    )
    /** @type {string[]} */ const wrong = []
    for (const path of routes)
      for (const [how, headers] of /** @type {const} */ ([
        ["만료", { Cookie: `__Host-sid=${s}` }],
        ["없음", {}],
      ])) {
        const res = await fetch(`${base}${path}`, {
          redirect: "manual",
          headers,
        })
        const want = `/login?next=${encodeURIComponent(path)}`
        const got = res.headers.get("location")
        if (![303, 307].includes(res.status) || got !== want)
          wrong.push(`${path} ${how}: ${res.status} ${got} (기대 ${want})`)
      }
    expect(wrong).toEqual([])
    // 브라우저: 로그인 없이 연 화면 → 로그인 → 그 화면으로 돌아옴
    const ctx = await browser.createBrowserContext()
    try {
      const page = await openPage(ctx)
      await page.goto(`${base}/settings/costs`, { waitUntil: "networkidle0" })
      expect(new URL(page.url()).pathname).toBe("/login")
      await press(page, "관리자로 체험")
      await waitAt(page, () => location.pathname === "/settings/costs")
    } finally {
      await ctx.close()
    }
  })
})
