// 브라우저 점검 공용 도구 — 맥락(쪽 묶음) 만들기 · 로그인 · 오류 모으기 · 자리 잡기 · 넘침 재기 · 조건 기다리기.
// 고정 시간만 기다린 뒤 한 번 읽지 않는다(전역 규칙 · 재현 기록 원인 꼴) — until로 조건이 설 때까지 짧게 다시 본다

export const squash = (/** @type {unknown} */ s) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
export const short = (/** @type {any} */ e) =>
  squash(e?.message ?? e).slice(0, 180)
export const fmt = (/** @type {number | null} */ ms) =>
  ms === null ? "시간 넘음" : `${(ms / 1000).toFixed(1)}초`

/**
 * 조건이 설 때까지 다시 본다. 선 값(참) 또는 시간이 넘으면 null
 * @template T
 * @param {() => Promise<T>} fn @param {{ timeout?: number, every?: number }} [o]
 * @returns {Promise<T | null>}
 */
export async function until(fn, { timeout = 10000, every = 100 } = {}) {
  const end = Date.now() + timeout
  for (;;) {
    const v = await fn().catch(() => null)
    if (v) return v
    if (Date.now() > end) return null
    await new Promise((r) => setTimeout(r, every))
  }
}

/** 화면 경로(주소의 path + query) @param {import("playwright").Page} page */
export function pathOf(page) {
  try {
    const u = new URL(page.url())
    return u.pathname + u.search
  } catch {
    return page.url()
  }
}

/**
 * 점검 한 엔진의 맥락
 * @param {{ browser: import("playwright").Browser, base: string, engine: string, errors: string[] }} env
 */
export function kit({ browser, base, engine, errors }) {
  /** @param {import("playwright").BrowserContextOptions} [opts] */
  async function newCtx(opts = {}) {
    const ctx = await browser.newContext({
      baseURL: base,
      ignoreHTTPSErrors: true, // 실행마다 만든 자체 서명 인증서(tls-proxy.mjs)
      viewport: { width: 1280, height: 800 },
      locale: "ko-KR",
      timezoneId: "Asia/Seoul",
      ...opts,
    })
    // 위반 주입(브라우저 안에서 — 앱 코드는 고치지 않는다) — BC_INJECT
    const inject = process.env.BC_INJECT ?? ""
    if (inject.includes("scroll-top"))
      await ctx.addInitScript(() =>
        window.addEventListener("popstate", () =>
          setTimeout(() => window.scrollTo(0, 0), 300),
        ),
      )
    // no-markread: 알림 화면에서 부르는 서버 동작(읽음)을 끊음 — 읽은 뒤 다시 읽기가 뒤로 가기 스크롤을 흔드는지 가름(C5)
    if (inject.includes("no-markread"))
      await ctx.route(
        (u) => u.pathname === "/notifications",
        (route) =>
          route.request().method() === "POST" &&
          route.request().headers()["next-action"]
            ? route.abort()
            : route.continue(),
      )
    // no-early: 수화 전 누름 재생(app/early-press.tsx)을 끔 — 점검 14 「늦게 붙음」이 빨강을 내는지
    if (inject.includes("no-early"))
      await ctx.addInitScript(() => {
        ;/** @type {any} */ (window).__sssEarly = "off"
      })
    // no-ring: 초점 고리를 모두 지움 — 점검 7 「초점 표시」가 빨강을 내는지(분할 단추처럼 감싼 요소에 그리는 고리 포함)
    if (inject.includes("no-ring"))
      await ctx.addInitScript(() =>
        document.addEventListener("DOMContentLoaded", () => {
          const st = document.createElement("style")
          st.textContent =
            "*, *::before, *::after { outline: none !important; box-shadow: none !important; }"
          document.head.append(st)
        }),
      )
    return ctx
  }

  /** 콘솔 오류 · 페이지 오류를 sink에 모은다(일부러 끊는 점검은 따로 sink를 준다)
   * @param {import("playwright").BrowserContext} ctx @param {string[]} [sink] */
  async function newPage(ctx, sink = errors) {
    const page = await ctx.newPage()
    page.on("console", (m) => {
      if (m.type() === "error")
        sink.push(`${pathOf(page)} — ${squash(m.text()).slice(0, 220)}`)
    })
    page.on("pageerror", (e) =>
      sink.push(`${pathOf(page)} — 페이지 오류 ${short(e)}`),
    )
    return page
  }

  /** 체험 계정으로 로그인(쿠키가 맥락에 남는다 — 화면 로그인과 같은 API · Origin 확인을 지난다)
   * @param {import("playwright").BrowserContext} ctx @param {string} [account] */
  async function login(ctx, account = "demo-a") {
    const r = await ctx.request.post("/api/session", {
      headers: { Origin: base },
      form: { account },
      maxRedirects: 0,
    })
    if (r.status() >= 400) throw new Error(`로그인 ${r.status()}`)
    const ok = (await ctx.cookies()).some((c) => c.name === "__Host-sid")
    if (!ok) throw new Error(`로그인 뒤 세션 쿠키 없음(${engine})`)
  }

  return { newCtx, newPage, login }
}
