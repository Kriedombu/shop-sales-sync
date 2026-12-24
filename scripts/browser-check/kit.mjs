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

/** 감싸기 전 page.goto — 이동 중 주소창 이동을 일부러 재는 점검(11)만 쓴다 @type {WeakMap<import("playwright").Page, import("playwright").Page["goto"]>} */
const RAW_GOTO = new WeakMap()
/** 앞 이동의 화면 받기(RSC)를 기다리지 않고 바로 문서 이동
 * @param {import("playwright").Page} page @param {string} url @param {Parameters<import("playwright").Page["goto"]>[1]} [opts] */
export function rawGoto(page, url, opts) {
  const raw = RAW_GOTO.get(page)
  if (!raw) throw new Error("rawGoto: kit newPage로 만든 페이지가 아님")
  return raw(url, opts)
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
    // no-bc: BroadcastChannel을 지움 — 탭 알림(R-337)이 없는 브라우저처럼. 점검 「L 다른 탭에서 로그아웃」이 갈래 ②(행동 때 거절)로 가는지(R-338)
    if (inject.includes("no-bc"))
      await ctx.addInitScript(() => {
        delete (/** @type {any} */ (window).BroadcastChannel)
      })
    // drop-action: 서버 동작 요청(next-action 머리) · 화면 받기(rsc 머리)를 모두 끊음 — no-bc와 함께 로그인 안내가 나지 않는 앱 결함을 흉내(R-338 빨강 확인)
    if (inject.includes("drop-action"))
      await ctx.route("**/*", (route) => {
        const h = route.request().headers()
        return h["next-action"] || h["rsc"] ? route.abort() : route.continue()
      })
    // no-early: 수화 전 누름 재생(app/early-press.tsx)을 끔 — 점검 14 「늦게 붙음」이 빨강을 내는지
    if (inject.includes("no-early"))
      await ctx.addInitScript(() => {
        ;/** @type {any} */ (window).__sssEarly = "off"
      })
    // slow-drawer: 주소로 여는 서랍(?job= · ?run= · ?case=)의 화면 받기(RSC)를 6초 늦춤 — 열기 이동이 끝나기 전 Esc(R-320)
    if (inject.includes("slow-drawer"))
      await ctx.route(
        (u) => /[?&](job|run|case)=/.test(u.search),
        async (route) => {
          if (route.request().headers()["rsc"])
            await new Promise((r) => setTimeout(r, 6000))
          await route.continue().catch(() => {})
        },
      )
    // no-leave: 떠나는 중 끊긴 화면 받기 장치(app/leave-guard.tsx)를 끔 — 점검 11 「이동 중 주소창 이동」이 빨강을 내는지(R-322)
    if (inject.includes("no-leave"))
      await ctx.addInitScript(() => {
        ;/** @type {any} */ (window).__sssLeave = () => false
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
    // wrap · misalign: 단추 글을 좁혀 꺾고 · 첫 단추를 3px 내림 — 점검 18 「모양」이 빨강을 내는지(C-027)
    if (inject.includes("wrap") || inject.includes("misalign"))
      await ctx.addInitScript(
        (/** @type {{ wrap: boolean, misalign: boolean }} */ o) =>
          document.addEventListener("DOMContentLoaded", () => {
            const st = document.createElement("style")
            st.textContent =
              (o.wrap
                ? "main button { max-width: 3em !important; white-space: normal !important; }"
                : "") +
              (o.misalign
                ? "main button { position: relative !important; top: 3px !important; }"
                : "")
            document.head.append(st)
          }),
        {
          wrap: inject.includes("wrap"),
          misalign: inject.includes("misalign"),
        },
      )
    return ctx
  }

  /** 콘솔 오류 · 페이지 오류를 sink에 모은다(일부러 끊는 점검은 따로 sink를 준다)
   * @param {import("playwright").BrowserContext} ctx @param {string[]} [sink] */
  async function newPage(ctx, sink = errors) {
    const page = await ctx.newPage()
    page.on("console", async (m) => {
      if (m.type() !== "error") return
      const at = pathOf(page)
      let text = m.text()
      // 객체를 넘긴 console.error는 글이 「JSHandle@object」뿐 — 인자 값을 풀어 남김
      if (/JSHandle@/.test(text))
        text = (
          await Promise.all(
            m.args().map((a) =>
              a
                .evaluate((v) => {
                  if (v instanceof Error) return `${v.name}: ${v.message}`
                  try {
                    return JSON.stringify(v) ?? String(v)
                  } catch {
                    return String(v)
                  }
                })
                .catch(() => "?"),
            ),
          )
        ).join(" ")
      // 부른 자리(조각 이름:줄) — 앱 코드인지 프레임워크인지 가름
      const loc = m.location()
      const where = loc?.url
        ? ` @${loc.url.split("/").pop()?.split("?")[0]}:${loc.lineNumber}`
        : ""
      sink.push(`${at} — ${squash(text).slice(0, 220)}${where}`)
    })
    // 화면 받기(RSC)가 실패하면 그 사유를 표준 출력에 — 끊은 쪽(브라우저 취소 · 서버 · 중계)을 가름(R-322 조사)
    page.on("requestfailed", (r) => {
      if (r.headers()["rsc"])
        console.log(
          `RSCFAIL ${engine} ${new Date().toISOString().slice(11, 23)} ${pathOf(page)} → ${r
            .url()
            .replace(/^https?:\/\/[^/]+/, "")
            .slice(0, 90)} · ${r.failure()?.errorText}`,
        )
    })
    page.on("pageerror", (e) =>
      sink.push(`${pathOf(page)} — 페이지 오류 ${short(e)}`),
    )
    // goto는 앞 이동의 화면 받기(RSC · 미리 받기 뺌)가 끝난 뒤에 — Firefox는 문서 이동을 시작할 때 진행 중인 요청을 끊고,
    // Next는 그 실패를 받아 앞 주소로 문서째 이동해 이 goto를 덮는다(R-322). 그 결함은 점검 11이 rawGoto로 따로 잰다
    /** @type {Set<import("playwright").Request>} */
    const inflight = new Set()
    page.on("request", (r) => {
      const h = r.headers()
      if (h["rsc"] && !h["next-router-prefetch"]) inflight.add(r)
    })
    page.on("requestfinished", (r) => inflight.delete(r))
    page.on("requestfailed", (r) => inflight.delete(r))
    const raw = page.goto.bind(page)
    RAW_GOTO.set(page, raw)
    page.goto = async (url, opts) => {
      await until(async () => inflight.size === 0, {
        timeout: 15000,
        every: 50,
      })
      return raw(url, opts)
    }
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
