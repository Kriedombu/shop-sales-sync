// 브라우저 점검 목록(계획 browser-checklist.md 1 – 17 · 로그인 · 배포 뒤) — 점검마다 { id, engines?, run(t) }.
// t: kit(newCtx · newPage · login) · engine · rec(id, 판정, 글) · out(캡처 폴더) · data(prepare.mjs가 만든 ID) · url(점검 DB A) · devices.
// 판정: 통과 · 결함 · 관찰(사람 눈 · 엔진 흉내의 한계 — 종료 코드에 들지 않음) · 확인 못 함(점검이 돌지 못함 — 종료 코드 1).
// 기준(시간 · 폭)은 앞 회차 점검(백엔드 잎 docs/브라우저-점검-W7.md)과 같게 — 뒤로 · 앞으로 1.5초 · 스크롤 80px · 가로 넘침 1px
import { q } from "../../test/collect-kit.mjs"
import { writeFileSync } from "node:fs"
import { fmt, pathOf, rawGoto, short, squash, until } from "./kit.mjs"
import { shapeScan } from "./shape.mjs"

/** @typedef {ReturnType<import("./kit.mjs").kit> & { engine: string, base: string, out: string, rec: (id: string, v: import("./limits.mjs").Verdict, d: string) => void, devices: Record<string, any>, url: string, data: { conn: string, file: string, job: string, invite: string, inbox: string } }} T */

const BUSY = '[aria-busy="true"]'
const MOD = "ControlOrMeta"

/** 보이는 본문 제목 @param {import("playwright").Page} page */
const h1 = (page) => page.locator("main h1").filter({ visible: true }).first()
/** 불러오는 중이 보이는가 @param {import("playwright").Page} page */
const busy = async (page) =>
  (await page.locator(BUSY).filter({ visible: true }).count()) > 0

/** 자리 잡은 화면 — 불러오는 중이 없고 제목이 보임(want가 있으면 그 글을 담음). 걸린 ms 또는 null
 * @param {import("playwright").Page} page @param {string} [want] @param {number} [max] */
async function settle(page, want, max = 13000) {
  const t0 = Date.now()
  const ok = await until(
    async () => {
      if (await busy(page)) return false
      const t = squash(await h1(page).innerText({ timeout: 300 }))
      if (!t || (want && !t.includes(want))) return false
      // 수화가 끝남(React가 제목 요소에 붙음) — 수화 전 누름은 점검 14가 따로 잰다. WebKit은 수화가 늦어 앞서 섞였다(R-314)
      return h1(page).evaluate((e) =>
        Object.keys(e).some((k) => k.startsWith("__reactFiber$")),
      )
    },
    { timeout: max },
  )
  return ok ? Date.now() - t0 : null
}

/** 화면이 사람에게 하는 말 — 알림 · 상태 칸 · 알림 띠 · 창 · 오류 칸의 글만(옆 메뉴 「연결」 같은 글을 안내로 잡지 않게 — 1차 실행)
 * @param {import("playwright").Page} page */
async function notice(page) {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '[role="alert"], [role="status"], [role="alertdialog"], [role="dialog"], [data-slot*="toast"], [data-slot*="error"], [data-slot="banner"], .kui-toast, .kui-banner',
      ),
    ]
      .filter(
        (e) => e.getClientRects().length && !e.closest('[aria-busy="true"]'),
      )
      .map((e) =>
        (e instanceof HTMLElement ? e.innerText : "")
          .replace(/\s+/g, " ")
          .trim(),
      )
      .filter(Boolean)
      .join(" / "),
  )
}
const LOGIN_SAID =
  /로그인이 필요[^.。/]*|다시 로그인[^.。/]*|로그인해 주[^.。/]*/

/** 화면이 담은 상태 — 제목 · 고른 탭 · 눌린 단추 · 지금 쪽 · 칸 값 · 고르기 단추 글(주소가 담은 상태가 화면에 드러난 것)
 * @param {import("playwright").Page} page */
async function uiState(page) {
  return page.evaluate(() => {
    const vis = (/** @type {Element} */ e) => e.getClientRects().length > 0
    const txt = (/** @type {Element} */ e) =>
      (
        (e instanceof HTMLElement ? e.innerText : "") ||
        e.getAttribute("aria-label") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 30)
    const main = document.querySelector("main") ?? document.body
    const pick = (/** @type {string} */ sel) =>
      [...main.querySelectorAll(sel)].filter(vis).map(txt)
    return JSON.stringify({
      h1: pick("h1"),
      selected: pick(
        '[aria-selected="true"], [aria-current="page"], [aria-current="true"], [aria-pressed="true"], [aria-checked="true"]',
      ),
      values: [...main.querySelectorAll("input, textarea, select")]
        .filter(vis)
        .map((e) => /** @type {HTMLInputElement} */ (e).value),
      pickers: pick('button[aria-haspopup="listbox"]'),
    })
  })
}

/** 가로 넘침 — 문서 폭 넘침 · 넘친 요소(스크롤을 가진 칸 안은 뺌 — 넓은 표는 칸 안에서 스크롤) @param {import("playwright").Page} page */
async function overflow(page) {
  return page.evaluate(() => {
    const de = document.documentElement
    const over = de.scrollWidth - de.clientWidth
    /** @type {string[]} */
    const offenders = []
    const clipped = (/** @type {Element} */ el) => {
      for (
        let p = el.parentElement;
        p && p !== document.body;
        p = p.parentElement
      )
        if (getComputedStyle(p).overflowX !== "visible") return true
      return false
    }
    if (over > 1)
      for (const el of document.querySelectorAll("body *")) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 && r.right > de.clientWidth + 1 && !clipped(el)) {
          if (offenders.length >= 3) break
          const slot = el.getAttribute("data-slot")
          const he = /** @type {HTMLElement} */ (el)
          const txt = (he.innerText || "").replace(/\s+/g, " ").trim()
          offenders.push(
            `${el.tagName.toLowerCase()}${slot ? `[${slot}]` : ""}「${txt.slice(0, 16)}」`,
          )
        }
      }
    return { over, offenders }
  })
}

/** 로그인한 채 볼 화면(상세는 준비한 ID) @param {T["data"]} d */
const screens = (d) => [
  "/",
  "/collect",
  `/collect/jobs/${d.job}`,
  "/collect/faults",
  "/collect/metrics",
  "/connections",
  "/connections/new",
  "/connections/new/bank",
  `/connections/${d.conn}`,
  `/connections/${d.conn}?tab=history`,
  `/connections/${d.conn}?tab=settings`,
  `/connections/${d.conn}/reconnect`,
  `/connections/${d.file}/manual`,
  `/connections/${d.file}/upload`,
  "/notifications",
  "/recon",
  "/agent",
  "/settings/costs",
  "/settings/members",
  "/settings/notify",
]
/** 로그인 없이 보는 화면 @param {T["data"]} d */
const openScreens = (d) => [
  "/login",
  `/invite/${d.invite}`,
  `/mock-inbox/${d.inbox}`,
]

/** 트리거 기록 수(지금 수집 · 다시 받기) @param {string} url @param {string} kind */
const triggers = async (url, kind) =>
  Number(
    (
      await q(
        url,
        "SELECT count(*)::int AS n FROM trigger_log WHERE kind = $1",
        [kind],
      )
    )[0].n,
  )

/** 보일 때까지 기다린 뒤 있는가 — count()를 한 번 읽으면 제목보다 늦게 흘러 들어오는 목록을 「없음」으로 봤다(Firefox 대조 줄 링크 · R-323)
 * @param {import("playwright").Locator} loc @param {number} [timeout] */
async function present(loc, timeout = 5000) {
  return loc
    .waitFor({ state: "visible", timeout })
    .then(() => true)
    .catch(() => false)
}

/** 이름으로 단추 — 머리 동작이 「더보기」로 접혔으면 펼쳐서 메뉴 항목 @param {import("playwright").Page} page @param {RegExp} name */
async function action(page, name) {
  const b = page.getByRole("button", { name }).filter({ visible: true }).first()
  const more = page
    .getByRole("button", { name: "더보기" })
    .filter({ visible: true })
    .first()
  // 둘 중 하나가 보일 때까지 기다린 뒤 고름
  await present(b.or(more).filter({ visible: true }).first())
  const [hasB, hasMore] = [await b.count(), await more.count()] // 바로 위에서 기다림
  if (hasB) return b
  if (hasMore) {
    await more.click()
    const m = page
      .getByRole("menuitem", { name })
      .filter({ visible: true })
      .first()
    await m.waitFor({ timeout: 3000 })
    return m
  }
  throw new Error(`단추 없음: ${name}`)
}

/** 줄 메뉴(⋯)를 하나씩 열어 이름이 맞는 항목을 찾는다 — 항목과 돌아올 곳(그 줄의 메뉴 단추)
 * @param {import("playwright").Page} page @param {RegExp} name */
async function rowMenuItem(page, name) {
  const triggers = page
    .locator(
      'main button[aria-haspopup]:not([data-slot="page-more"]):not([disabled]):not([aria-disabled="true"])',
    )
    .filter({ visible: true })
  const n = await triggers.count()
  for (let i = 0; i < n; i++) {
    const back = triggers.filter({ visible: true }).nth(i)
    if (
      !(await back.click({ timeout: 3000 }).then(
        () => true,
        () => false,
      ))
    )
      continue
    const item = page
      .getByRole("menuitem", { name })
      .filter({ visible: true })
      .first()
    if (
      await item.waitFor({ timeout: 1500 }).then(
        () => true,
        () => false,
      )
    )
      return { item, back }
    await page.keyboard.press("Escape")
  }
  throw new Error(`줄 메뉴 항목 없음: ${name}`)
}

/** @type {{ id: string, engines?: string[], run: (t: T) => Promise<void> }[]} */
export const CHECKS = [
  // ── 1 뒤로 · 앞으로 ──
  {
    id: "1 뒤로·앞으로",
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const page = await t.newPage(ctx)
      /** @type {{ label: string, from: string, go: (p: import("playwright").Page) => Promise<void> }[]} */
      const legs = [
        {
          label: "통합 매출 → 수집 로그(옆 메뉴)",
          from: "/",
          go: (p) =>
            p
              .locator('nav a[href="/collect"]')
              .filter({ visible: true })
              .first()
              .click(),
        },
        {
          label: "수집 로그 → 연결(옆 메뉴)",
          from: "/collect",
          go: (p) =>
            p
              .locator('nav a[href="/connections"]')
              .filter({ visible: true })
              .first()
              .click(),
        },
        {
          label: "연결 → 연결 상세(행 링크)",
          from: "/connections",
          go: (p) =>
            p
              .locator("main table tbody a[href^='/connections/']")
              .filter({ visible: true })
              .first()
              .click(),
        },
        {
          label: "연결 상세 → 기록 탭",
          from: `/connections/${t.data.conn}`,
          go: (p) =>
            p
              .getByRole("tab", { name: /기록/ })
              .filter({ visible: true })
              .first()
              .click(),
        },
        {
          label: "알림 → 입금 대조(옆 메뉴)",
          from: "/notifications",
          go: (p) =>
            p
              .locator('nav a[href="/recon"]')
              .filter({ visible: true })
              .first()
              .click(),
        },
        {
          label: "비용 → 멤버(옆 메뉴)",
          from: "/settings/costs",
          go: (p) =>
            p
              .locator('nav a[href="/settings/members"]')
              .filter({ visible: true })
              .first()
              .click(),
        },
      ]
      for (const leg of legs) {
        try {
          await page.goto(leg.from)
          await settle(page)
          const fromH = squash(await h1(page).innerText())
          const before = page.url()
          await leg.go(page)
          await page.waitForURL((u) => u.href !== before, { timeout: 15000 })
          await settle(page)
          const toUrl = page.url()
          const toH = squash(await h1(page).innerText())
          await page.goBack()
          const back = await settle(page, fromH)
          const backUrl = page.url()
          await page.goForward()
          const fwd = await settle(page, toH)
          const ok =
            back !== null &&
            back <= 1500 &&
            fwd !== null &&
            fwd <= 1500 &&
            backUrl === before &&
            page.url() === toUrl
          t.rec(
            "1 뒤로·앞으로",
            ok ? "통과" : "결함",
            `${leg.label}: 뒤로 ${fmt(back)}${backUrl === before ? "" : `(주소 ${pathOf(page)})`} · 앞으로 ${fmt(fwd)}`,
          )
        } catch (e) {
          t.rec("1 뒤로·앞으로", "확인 못 함", `${leg.label}: ${short(e)}`)
        }
      }
      await ctx.close()
    },
  },

  // ── 2 새로고침 · 주소 직접 입력 ──
  {
    id: "2 새로고침",
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const page = await t.newPage(ctx)
      for (const u of [
        "/?from=2026-11-30&to=2026-12-02&brand=b1&group=week",
        "/collect?trigger=action",
        "/connections?page=2",
        `/connections/${t.data.conn}?tab=history`,
        "/notifications?filter=unread",
        "/recon?tab=all&period=d90",
        "/settings/costs?tab=cogs_rate",
        "/settings/members?role=viewer",
      ]) {
        await page.goto(u)
        await settle(page)
        const a = await uiState(page)
        await page.reload()
        await settle(page)
        const b = await uiState(page)
        const same = a === b && pathOf(page) === u
        t.rec(
          "2 새로고침",
          same ? "통과" : "결함",
          `${decodeURIComponent(u)}: ${same ? `새로고침 전과 같음(${a.length}자 상태)` : `다름(주소 ${pathOf(page)} · 전 ${a.slice(0, 120)} → 뒤 ${b.slice(0, 120)})`}`,
        )
      }
      await ctx.close()
    },
  },

  // ── 3 뒤로 왔을 때 스크롤 위치 ──
  {
    id: "3 스크롤 위치",
    async run(t) {
      const ctx = await t.newCtx({ viewport: { width: 1280, height: 600 } })
      await t.login(ctx)
      const page = await t.newPage(ctx)
      for (const s of [
        {
          label: "연결 목록 맨 아래 줄 → 상세",
          from: "/connections",
          want: "연결",
          link: "main table tbody a[href^='/connections/']",
        },
        {
          label: "알림 맨 아래 줄 → 수집 로그 작업 서랍",
          from: "/notifications",
          want: "알림",
          link: "main [data-note]",
        },
        {
          // 옮겨 간 화면이 다시 받으면(수집 중 3초 폴링 · 서버 동작 뒤 refresh) 라우터 캐시가 비어 돌아갈 화면을 서버에서 받는다 —
          // 그동안 WebKit은 짧은 화면에 되살림을 먼저 적용해 0px였다(C5 · R-318). 폴링 시점에 기대지 않게 한 번 부름
          label: "연결 목록 맨 아래 줄 → 상세 → 다시 받기 → 뒤로",
          from: "/connections",
          want: "연결",
          link: "main table tbody a[href^='/connections/']",
          refresh: true,
        },
      ]) {
        try {
          await page.goto(s.from)
          await settle(page, s.want)
          // 마지막 줄을 그 자리에서 찾아 굴림(그린 뒤 다시 그려지면 붙잡은 요소가 떨어진다 — 1차 실행 「not attached」)
          const last = page.locator(s.link).filter({ visible: true }).last()
          if (!(await present(last))) throw new Error(`링크 없음(${s.link})`)
          await page.evaluate((sel) => {
            const all = document.querySelectorAll(sel)
            all[all.length - 1]?.scrollIntoView({ block: "center" })
          }, s.link)
          const y0 = await until(
            async () => {
              const y = await page.evaluate(() => Math.round(scrollY))
              return y > 0 ? y : null
            },
            { timeout: 3000 },
          )
          if (!y0 || y0 < 100)
            throw new Error(`스크롤할 만큼 길지 않음(${y0 ?? 0}px)`)
          const before = page.url()
          // 누른 줄이 읽지 않은 알림이었나 — 읽음 처리 뒤 router.refresh()가 라우터 캐시를 비워 WebKit 스크롤이 0이 됐다(R-318)
          const unread = await last
            .evaluate((e) =>
              e.closest("[data-unread]")?.getAttribute("data-unread"),
            )
            .catch(() => null)
          const noteId = await last
            .evaluate((e) =>
              e.closest("[data-note]")?.getAttribute("data-note"),
            )
            .catch(() => null)
          /** 옆 메뉴 「알림 N」의 N(없으면 0) */
          const navCount = () =>
            page
              .locator('nav a[href="/notifications"]')
              .filter({ visible: true })
              .first()
              .innerText({ timeout: 2000 })
              // 「9+」처럼 상한을 넘은 수는 줄어도 글이 같다 — 그때는 재지 않음(null)
              .then((x) =>
                /\d\+/.test(x) ? null : Number(x.match(/\d+/)?.[0] ?? 0),
              )
              .catch(() => null)
          const n0 = await navCount()
          await last.click()
          await page.waitForURL((u) => u.href !== before, { timeout: 15000 })
          await settle(page)
          // 읽음 처리는 옮겨 간 뒤 끝난다 — 옆 메뉴 수가 줄 때까지 다시 봄
          const n1 =
            unread === "1" && n0
              ? ((await until(
                  async () => {
                    const n = await navCount()
                    return n !== null && n < n0 ? n : null
                  },
                  { timeout: 5000 },
                )) ?? (await navCount()))
              : n0
          if (s.refresh) {
            await page.evaluate(() =>
              /** @type {any} */ (window).next?.router?.refresh(),
            )
            await page.waitForLoadState("networkidle").catch(() => {})
            await settle(page)
          }
          const countBad =
            unread === "1" && n0 && !(n1 !== null && n1 < n0)
              ? ` · 옆 메뉴 알림 수가 그대로(${n0} → ${n1})`
              : ""
          await page.goBack()
          const ms = await settle(page, s.want)
          const why =
            ms == null
              ? await page
                  .evaluate((sel) => {
                    const h = [...document.querySelectorAll("main h1")].filter(
                      (e) => e.getClientRects().length,
                    )[0]
                    return `불러오는 중 ${[...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).length} · 제목 「${h ? h.textContent : ""}」 · React 붙음 ${h ? Object.keys(h).some((k) => k.startsWith("__reactFiber$")) : "?"} · 주소 ${location.pathname}${location.search}`
                  }, BUSY)
                  .catch((e) => short(e))
              : ""
          // 되살림은 그린 뒤에 일어날 수 있다 — 자리 잡을 때까지 다시 봄(고정 기다림 없음)
          const y1 =
            (await until(
              async () => {
                const y = await page.evaluate(() => Math.round(scrollY))
                return Math.abs(y - y0) < 80 ? y : null
              },
              { timeout: 3000 },
            )) ?? (await page.evaluate(() => Math.round(scrollY)))
          // 읽지 않은 알림을 눌렀다면 돌아온 뒤(캐시 화면 → 그 자리 다시 받기 · kui BackForwardRefresh) 그 줄이 읽음인가(R-318)
          let readBack = ""
          if (unread === "1" && noteId) {
            await until(
              () =>
                page.evaluate(
                  () =>
                    !document.documentElement.hasAttribute(
                      "data-kui-back-refresh",
                    ),
                ),
              { timeout: 5000 },
            )
            const now = await until(
              () =>
                page.evaluate(
                  (id) =>
                    document
                      .querySelector(`[data-note="${id}"]`)
                      ?.closest("[data-unread]")
                      ?.getAttribute("data-unread") === "0" || null,
                  noteId,
                ),
              { timeout: 5000 },
            )
            readBack = now ? "" : " · 돌아온 뒤 누른 줄이 아직 읽지 않음"
          }
          // 뒤로 간 곳이 떠나온 화면인가 — 아니면 스크롤 수치는 엉뚱한 화면의 것(C5 · R-317: 서랍 닫기가 수집 로그로 다시 push)
          const back = await page.evaluate(() => location.pathname)
          const home = new URL(s.from, page.url()).pathname
          t.rec(
            "3 스크롤 위치",
            back === home && Math.abs(y1 - y0) < 80 && !readBack && !countBad
              ? "통과"
              : "결함",
            `${s.label}: ${y0}px에서 이동 → 뒤로 ${y1}px(자리 잡기 ${fmt(ms)}${why ? ` — ${why}` : ""})${back === home ? "" : ` · 뒤로 간 곳이 ${back}(떠나온 화면 ${home} 아님)`}${unread == null ? "" : ` · 누른 줄 읽지 않음 ${unread === "1"}`}${readBack}${countBad}`,
          )
        } catch (e) {
          t.rec("3 스크롤 위치", "확인 못 함", `${s.label}: ${short(e)}`)
        }
      }
      await ctx.close()
    },
  },

  // ── 4 새 탭으로 열기 ──
  {
    id: "4 새 탭",
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const page = await t.newPage(ctx)
      for (const s of [
        {
          label: "Ctrl/⌘ + 연결 행 링크",
          from: "/connections",
          link: "main table tbody a[href^='/connections/']",
          how: "mod",
        },
        {
          label: "가운데 단추 + 연결 행 링크",
          from: "/connections",
          link: "main table tbody a[href^='/connections/']",
          how: "middle",
        },
        {
          label: "Ctrl/⌘ + 알림 줄",
          from: "/notifications",
          link: "main a[data-note], main [data-note] a",
          how: "mod",
        },
        {
          label: "Ctrl/⌘ + 옆 메뉴",
          from: "/",
          link: 'nav a[href="/collect"]',
          how: "mod",
        },
      ]) {
        try {
          await page.goto(s.from)
          await settle(page)
          const target = page.locator(s.link).filter({ visible: true }).first()
          if (!(await present(target))) throw new Error(`링크 없음(${s.link})`)
          const opened = ctx
            .waitForEvent("page", { timeout: 5000 })
            .catch(() => null)
          if (s.how === "mod") await target.click({ modifiers: [MOD] })
          else await target.click({ button: "middle" })
          const np = await opened
          const stayed = await until(
            async () => pathOf(page) === s.from || null,
            { timeout: 1500 },
          )
          const engineLimit = t.engine === "webkit" && s.how === "middle"
          t.rec(
            "4 새 탭",
            np && stayed ? "통과" : engineLimit ? "관찰" : "결함",
            `${s.label}: 새 탭 ${np ? "열림" : "안 열림"} · 원래 탭 ${stayed ? "그대로" : `이동(${pathOf(page)})`}${engineLimit && !np ? " — WebKit 흉내의 가운데 단추 한계로 보임(실제 사파리는 사람 확인)" : ""}`,
          )
          if (np) await np.close()
        } catch (e) {
          t.rec("4 새 탭", "확인 못 함", `${s.label}: ${short(e)}`)
        }
      }
      await ctx.close()
    },
  },

  // ── 6 두 번 누르기 ──
  {
    id: "6 두 번 누르기",
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const page = await t.newPage(ctx)
      // 지금 수집(창 없음) — 두 번 눌러도 트리거 한 번
      await page.goto("/collect")
      await settle(page, "수집 로그")
      const n0 = await triggers(t.url, "manual")
      await page
        .getByRole("button", { name: "지금 수집" })
        .filter({ visible: true })
        .first()
        .dblclick()
      await until(async () => (await triggers(t.url, "manual")) > n0, {
        timeout: 10000,
      })
      // 두 번째 요청이 늦게 들어오는지 — 처리 표시가 끝날 때까지 본 뒤 센다
      await until(
        async () => !(await page.locator("button[data-pending]").count()),
        { timeout: 15000 },
      )
      const n1 = (await triggers(t.url, "manual")) - n0
      t.rec(
        "6 두 번 누르기",
        n1 === 1 ? "통과" : "결함",
        `수집 로그 「지금 수집」 더블클릭 → 수동 수집 기록 ${n1}건`,
      )
      // 확인 창 확인 단추(처음부터 다시 받기 — 수집 로그 머리 동작) — 두 번 눌러도 한 번
      await page.goto("/collect")
      await settle(page, "수집 로그")
      const r0 = await triggers(t.url, "resync")
      await (await action(page, /처음부터 다시 받기/)).click()
      const dlg = page.getByRole("alertdialog")
      await dlg.waitFor({ timeout: 5000 })
      await dlg.locator('[data-slot="confirm-action"]').dblclick()
      await until(async () => (await triggers(t.url, "resync")) > r0, {
        timeout: 15000,
      })
      await until(async () => !(await dlg.isVisible()), { timeout: 15000 })
      const r1 = (await triggers(t.url, "resync")) - r0
      t.rec(
        "6 두 번 누르기",
        r1 === 1 ? "통과" : "결함",
        `수집 로그 「처음부터 다시 받기」 확인 단추 더블클릭 → 다시 받기 기록 ${r1}건`,
      )
      await ctx.close()
    },
  },

  // ── 7 키보드만으로 ──
  {
    id: "7 키보드",
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const page = await t.newPage(ctx)
      // Tab 순서 · 초점 표시 — 초점이 있을 때와 뺐을 때를 같은 자리에서 찍어 픽셀이 다른지(앞 회차 꼴)
      for (const s of ["/", "/collect", `/connections/${t.data.conn}`]) {
        await page.goto(s)
        await settle(page)
        await page
          .locator("body")
          .click({ position: { x: 1, y: 1 } })
          .catch(() => {})
        /** @type {{ tag: string, name: string, ring: boolean | null }[]} */
        const seq = []
        for (let i = 0; i < 40; i++) {
          await page.keyboard.press("Tab")
          const f = await page.evaluate(() => {
            const el = /** @type {HTMLElement | null} */ (
              document.activeElement
            )
            if (!el || el === document.body) return null
            // 고리를 그리는 곳까지 — kui · react-aria는 숨긴 진짜 칸(분할 단추 라디오) 대신 감싼 요소에
            // data-focus-visible을 붙여 고리를 그린다. 초점 요소 상자만 찍으면 고리가 밖이라 「변화 없음」이 됐다(C9)
            const rs = [
              el,
              ...document.querySelectorAll('[data-focus-visible="true"]'),
            ]
              .map((e) => e.getBoundingClientRect())
              .filter((x) => x.width > 0 && x.height > 0)
            const x0 = Math.min(...rs.map((x) => x.left))
            const y0 = Math.min(...rs.map((x) => x.top))
            const r = {
              x: x0,
              y: y0,
              width: Math.max(...rs.map((x) => x.right)) - x0,
              height: Math.max(...rs.map((x) => x.bottom)) - y0,
            }
            return {
              tag: el.tagName.toLowerCase(),
              name: (el.getAttribute("aria-label") || el.innerText || "")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 24),
              box: { x: r.x, y: r.y, w: r.width, h: r.height },
            }
          })
          if (!f) continue
          let ring = null
          if (
            t.engine !== "webkit" &&
            f.box.w > 0 &&
            f.box.h > 0 &&
            f.box.y >= 0 &&
            f.box.y + f.box.h < 800
          ) {
            const clip = {
              x: Math.max(0, f.box.x - 6),
              y: Math.max(0, f.box.y - 6),
              width: Math.min(1280 - Math.max(0, f.box.x - 6), f.box.w + 12),
              height: f.box.h + 12,
            }
            const on = await until(
              async () => page.screenshot({ clip, animations: "disabled" }),
              { timeout: 2000 },
            )
            await page.evaluate(() =>
              /** @type {HTMLElement | null} */ (
                document.activeElement
              )?.blur(),
            )
            const off = await page
              .screenshot({ clip, animations: "disabled" })
              .catch(() => null)
            ring = on && off ? !on.equals(off) : null
            // 뺀 초점을 같은 요소로 되돌림(다음 Tab이 이어지게)
            await page.keyboard.press("Shift+Tab")
            await page.keyboard.press("Tab")
          }
          seq.push({ tag: f.tag, name: f.name, ring })
        }
        const uniq = [...new Map(seq.map((f) => [f.tag + f.name, f])).values()]
        const noRing = uniq.filter((f) => f.ring === false)
        t.rec(
          "7 키보드 — Tab · 초점 표시",
          t.engine === "webkit"
            ? "관찰"
            : uniq.length >= 5 && !noRing.length
              ? "통과"
              : "결함",
          `${s}: ${t.engine === "webkit" ? "(WebKit 기본은 Tab이 링크를 건너뜀 — 표시 비교는 하지 않음) " : ""}Tab 40번에 초점 ${uniq.length}곳 · 초점이 와도 화면이 그대로인 곳 ${noRing.length}${
            noRing.length
              ? ` (${noRing
                  .slice(0, 4)
                  .map((f) => `${f.tag}「${f.name}」`)
                  .join(", ")})`
              : ""
          }`,
        )
      }
      // 확인 창(alertdialog) — 열면 초점이 창 안 · Tab이 창 안 · Esc · 닫힌 뒤 초점이 연 단추로
      /** @param {string} label @param {() => Promise<import("playwright").Locator | { item: import("playwright").Locator, back: import("playwright").Locator }>} open @param {string} role @param {string} close */
      const dialogCheck = async (label, open, role, close) => {
        const got = await open()
        // 연 것이 메뉴 항목이면(「더보기」로 접힌 보조 동작 · 줄 메뉴) 항목은 메뉴와 함께 사라진다 —
        // 돌아올 곳은 메뉴를 연 단추(WAI-ARIA APG: 연 요소가 없으면 논리상 가까운 곳). 역할은 열기 전에 읽는다
        const opener0 = "item" in got ? got.item : got
        const viaMenu = (await opener0.getAttribute("role")) === "menuitem"
        const opener =
          "back" in got
            ? got.back
            : viaMenu
              ? page
                  .getByRole("button", { name: "더보기" })
                  .filter({ visible: true })
                  .first()
              : opener0
        await opener0.focus()
        // Enter 직전 실제 초점 — WebKit은 표 줄 링크에 초점을 주면 kui 표(react-aria 격자)가 초점을 줄(tr)로 옮긴다.
        // 메뉴가 아니면 연 위치는 이 요소(링크 · 그 줄)
        const focused = await page.evaluateHandle(() => document.activeElement)
        const focusedTag = await focused.evaluate((f) =>
          f
            ? `${f.tagName.toLowerCase()}${f.getAttribute("role") ? `[role=${f.getAttribute("role")}]` : ""}`
            : "없음",
        )
        await page.keyboard.press("Enter")
        const dlg = page
          .getByRole(/** @type {any} */ (role))
          .filter({ visible: true })
          .first()
        const shown = await dlg
          .waitFor({ timeout: 5000 })
          .then(() => true)
          .catch(() => false)
        if (!shown) {
          t.rec(
            "7 키보드 — 창",
            "확인 못 함",
            `${label}: Enter 뒤 5초 안에 창이 안 열림(주소 ${pathOf(page)})`,
          )
          return
        }
        const inside0 = await until(
          () => dlg.evaluate((d) => d.contains(document.activeElement)),
          { timeout: 2000 },
        )
        // 열림 움직임이 끝난 뒤 — 가둠 · 되돌림은 여기서 잰다
        await until(
          () =>
            dlg.evaluate((d) =>
              d
                .getAnimations({ subtree: true })
                .every((x) => x.playState !== "running"),
            ),
          { timeout: 3000 },
        )
        let trapped = true
        let escaped = ""
        for (let i = 0; i < 10; i++) {
          await page.keyboard.press("Tab")
          const out = await dlg.evaluate((d) => {
            const a = document.activeElement
            if (d.contains(a)) return ""
            if (!a || a === document.body) return "body"
            const name = (a.getAttribute("aria-label") || a.textContent || "")
              .replace(/\s+/g, " ")
              .slice(0, 24)
            return `${a.tagName.toLowerCase()}${a.getAttribute("role") ? `[role=${a.getAttribute("role")}]` : ""}「${name}」${a.closest("[role=dialog],[role=alertdialog]") ? "(다른 창 안)" : ""}`
          })
          if (out && trapped) escaped = ` → Tab ${i + 1}번째에 ${out}`
          if (out) trapped = false
        }
        // Esc 직전 상태 — 초점이 창 안 풍선 · 펼친 것에 있으면 Esc는 그것부터 닫는다(APG)
        const preEsc = await page
          .evaluate(() => {
            const a = document.activeElement
            const vis = (/** @type {Element} */ e) =>
              e.getClientRects().length > 0
            const tips = [
              ...document.querySelectorAll(
                '[role="tooltip"], [role="listbox"], [role="menu"], [data-slot*="popover"]',
              ),
            ].filter(vis).length
            const name = (a?.getAttribute("aria-label") || a?.textContent || "")
              .replace(/\s+/g, " ")
              .slice(0, 20)
            return {
              tips,
              text: `Esc 직전 초점 ${a ? a.tagName.toLowerCase() : "-"}「${name}」 · 떠 있는 풍선 · 펼침 ${tips}`,
            }
          })
          .catch(() => ({ tips: 0, text: "" }))
        // 풍선 · 펼친 것이 떠 있으면 Esc 한 번은 그것을 닫는다(APG — 가장 안쪽부터) — 먼저 닫고 창의 Esc를 잰다
        if (preEsc.tips) await page.keyboard.press("Escape")
        await page.keyboard.press("Escape")
        const escClosed = !!(await until(async () => !(await dlg.isVisible()), {
          timeout: 2000,
        }))
        // 닫힌 뒤 받는 중인 이동이 끝나도 닫혀 있나 — 여는 이동이 늦게 끝나 서랍이 다시 뜨던 것(R-320)
        let reopened = false
        if (escClosed) {
          await page.waitForLoadState("networkidle").catch(() => {})
          reopened = !!(await until(
            async () => (await dlg.isVisible()) || null,
            {
              timeout: 1000,
            },
          ))
        }
        if (!escClosed || reopened)
          await dlg
            .getByRole("button", { name: close })
            .filter({ visible: true })
            .first()
            .click()
        await until(async () => !(await dlg.isVisible()), { timeout: 3000 })
        const back = await until(
          async () =>
            (await opener.evaluate(
              (o) =>
                o === document.activeElement ||
                o.contains(document.activeElement),
            )) ||
            (!viaMenu &&
              !("back" in got) &&
              (await focused.evaluate(
                (f) =>
                  !!f && f !== document.body && f === document.activeElement,
              ))),
          { timeout: 2000 },
        )
        const landed = back
          ? ""
          : ` → 초점이 간 곳 ${await page.evaluate(() => {
              const a = document.activeElement
              if (!a || a === document.body) return "body"
              const name = (
                a.getAttribute("aria-label") ||
                (a instanceof HTMLElement ? a.innerText : "") ||
                ""
              )
                .replace(/\s+/g, " ")
                .slice(0, 30)
              return `${a.tagName.toLowerCase()}${a.getAttribute("role") ? `[role=${a.getAttribute("role")}]` : ""}「${name}」`
            })}`
        t.rec(
          "7 키보드 — 창",
          inside0 && trapped && escClosed && !reopened && back
            ? "통과"
            : "결함",
          `${label}: 연 것 ${viaMenu ? "메뉴 항목" : "단추 · 링크"}(Enter 직전 초점 ${focusedTag}) · 열면 초점이 창 안 ${!!inside0} · Tab이 창 안 ${trapped}${escaped} · Esc로 닫힘 ${escClosed}${escClosed || !preEsc.text ? "" : ` 〔${preEsc.text}〕`}${reopened ? " · 닫힌 뒤 다시 뜸" : ""} · 닫힌 뒤 초점이 연 단추 ${!!back}${landed}`,
        )
        // 열자마자 Tab — 따로 한 번 더 연다(같은 열기에서 재면 Tab이 옮긴 초점을 react-aria가 돌아올 곳으로 잡아 되돌림 결과까지 바뀐다 · R-313)
        // 창은 보이는데 초점이 아직 창 밖인 틈(약 0.03 – 0.14초)에 누른 Tab이 어디로 가는가 — kui 몫(협업 요청 K-20)
        const again = await open()
        const item = "item" in again ? again.item : again
        await item.focus()
        await page.keyboard.press("Enter")
        if (
          await dlg.waitFor({ timeout: 5000 }).then(
            () => true,
            () => false,
          )
        ) {
          await page.keyboard.press("Tab")
          const early = await dlg.evaluate((d) => {
            const a = document.activeElement
            return d.contains(a)
              ? ""
              : `${a?.tagName.toLowerCase() ?? "body"}「${(a?.getAttribute("aria-label") || a?.textContent || "").replace(/\s+/g, " ").slice(0, 20)}」`
          })
          t.rec(
            "7 키보드 — 열자마자 Tab",
            early ? "결함" : "통과",
            `${label}: ${early ? `창이 보인 뒤 초점이 들어가기 전 Tab이 창 밖 ${early}로` : "창 안"}`,
          )
          await page.waitForTimeout(600)
          await page.keyboard.press("Escape")
          if (
            !(await until(async () => !(await dlg.isVisible()), {
              timeout: 1500,
            }))
          )
            await dlg
              .getByRole("button", { name: close })
              .filter({ visible: true })
              .first()
              .click()
          await until(async () => !(await dlg.isVisible()), { timeout: 3000 })
        }
      }
      await page.goto("/collect")
      await settle(page, "수집 로그")
      await dialogCheck(
        "확인 창 「처음부터 다시 받기」",
        () => action(page, /처음부터 다시 받기/),
        "alertdialog",
        "취소",
      )
      await page.goto("/settings/members")
      await settle(page, "멤버")
      await dialogCheck(
        "입력 창 「멤버 초대」",
        async () =>
          page
            .getByRole("button", { name: /^초대/ })
            .filter({ visible: true })
            .first(),
        "dialog",
        "취소",
      )
      await page.goto("/")
      await settle(page, "통합 매출")
      await dialogCheck(
        "서랍 「질문하기」",
        () => action(page, /질문하기/),
        "dialog",
        "닫기",
      )
      // 줄 링크로 여는 서랍(주소 ?case= · ?run=) — 닫으면 그 줄 링크로(수집 로그 ?job=은 줄 메뉴 — 아래 「작업 상세」)
      for (const [from, title, key] of [
        // 전체 탭 — 앞 점검의 「지금 수집」이 입금을 받아 대조가 다시 계산되면 기본 탭(확인 필요)이 빌 수 있다(Firefox 전체 실행 · R-321)
        ["/recon?tab=all&period=d90", "입금 대조", "case"],
        ["/agent", "에이전트 기록", "run"],
      ]) {
        await page.goto(from)
        await settle(page, title)
        const row = page
          .locator(`main a[href*="${key}="]`)
          .filter({ visible: true })
          .first()
        if (!(await present(row))) {
          t.rec(
            "7 키보드 — 창",
            "확인 못 함",
            `서랍 ${from}${from.includes("?") ? "&" : "?"}${key}=: 여는 줄 링크 없음 — ${await page
              .evaluate(() => {
                const vis = (/** @type {Element} */ e) =>
                  e.getClientRects().length > 0
                const links = [...document.querySelectorAll("main a[href]")]
                  .filter(vis)
                  .map((a) => a.getAttribute("href"))
                const rows = [
                  ...document.querySelectorAll(
                    "main tbody tr, main [role=row]",
                  ),
                ].filter(vis).length
                const h = [...document.querySelectorAll("main h1")].filter(
                  vis,
                )[0]
                return `주소 ${location.pathname}${location.search} · 제목 「${h?.textContent ?? ""}」 · 보이는 줄 ${rows} · 링크 ${links.length}(${links.slice(0, 4).join(" ")})`
              })
              .catch((e) => short(e))}`,
          )
          continue
        }
        await dialogCheck(
          `서랍 ${from}${from.includes("?") ? "&" : "?"}${key}= (줄 링크)`,
          async () => row,
          "dialog",
          "닫기",
        )
      }
      // 메뉴 항목으로 여는 창 · 서랍 — 넓은 폭 「더보기」 · 줄 메뉴(재현 R-313 · 앱 전체 10곳의 꼴마다 하나)
      await page.goto("/collect")
      await settle(page, "수집 로그")
      await dialogCheck(
        "입력 창 「내려받기」(더보기)",
        () => action(page, /^내려받기/),
        "dialog",
        "취소",
      )
      await dialogCheck(
        "서랍 「작업 상세」(줄 메뉴)",
        () => rowMenuItem(page, /작업 상세/),
        "dialog",
        "닫기",
      )
      await page.goto("/settings/members")
      await settle(page, "멤버")
      await dialogCheck(
        "확인 창 「초대 거두기」(줄 메뉴)",
        () => rowMenuItem(page, /초대 거두기/),
        "alertdialog",
        "취소",
      )
      await page.setViewportSize({ width: 390, height: 800 })
      await page.goto("/collect")
      await settle(page, "수집 로그")
      await dialogCheck(
        "확인 창 「처음부터 다시 받기」(좁은 폭 더보기)",
        () => action(page, /처음부터 다시 받기/),
        "alertdialog",
        "취소",
      )
      await ctx.close()
    },
  },

  // ── 9 오래 열어 둔 화면 — 세션 끝남 ──
  {
    id: "9 세션 끝남",
    async run(t) {
      for (const s of [
        {
          label: "수집 로그 「지금 수집」",
          from: "/collect",
          act: (/** @type {import("playwright").Page} */ p) =>
            p
              .getByRole("button", { name: "지금 수집" })
              .filter({ visible: true })
              .first()
              .click(),
        },
        {
          label: "알림 설정 「저장」",
          from: "/settings/notify",
          act: (/** @type {import("playwright").Page} */ p) =>
            p
              .locator("#notify-form")
              .getByRole("button", { name: "저장" })
              .click(),
        },
        {
          label: "멤버 「초대」 → 「링크 만들기」",
          from: "/settings/members",
          act: async (/** @type {import("playwright").Page} */ p) => {
            await p
              .getByRole("button", { name: /^초대/ })
              .filter({ visible: true })
              .first()
              .click()
            const d = p.getByRole("dialog").filter({ visible: true }).first()
            await d.waitFor({ timeout: 5000 })
            const name = d
              .getByRole("textbox")
              .filter({ visible: true })
              .first()
            if (await name.count()) await name.fill("세션 점검") // count-ok: 창이 열린 뒤 — 이름 칸은 있을 수도 없을 수도
            await d.getByRole("button", { name: /링크 만들기/ }).click()
          },
        },
      ]) {
        const ctx = await t.newCtx()
        try {
          await t.login(ctx)
          const page = await t.newPage(ctx, [])
          await page.goto(s.from)
          await settle(page)
          await ctx.clearCookies()
          await s.act(page)
          const said = await until(
            async () => {
              if (new URL(page.url()).pathname === "/login")
                return "로그인 화면으로 감"
              const m = (await notice(page)).match(LOGIN_SAID)
              return m ? `「${m[0].slice(0, 50)}」` : null
            },
            { timeout: 10000 },
          )
          if (!said)
            await page
              .screenshot({
                path: `${t.out}/${t.engine}-session-${s.from.replace(/\W+/g, "-")}.png`,
              })
              .catch(() => {})
          t.rec(
            "9 세션 끝남",
            said ? "통과" : "결함",
            `${s.label} 직전에 세션이 끝남 → ${
              said ??
              `로그인 안내 없음(본문 「${squash(
                await page
                  .locator("main")
                  .innerText()
                  .catch(() => ""),
              ).slice(0, 50)}」)`
            }`,
          )
        } catch (e) {
          t.rec("9 세션 끝남", "확인 못 함", `${s.label}: ${short(e)}`)
        } finally {
          await ctx.close()
        }
      }
    },
  },

  // ── 10 시계 · 시간대가 다른 브라우저(서버 UTC · 실제 날짜 · 브라우저 2027-01-01 00:30 서울) ──
  {
    id: "10 시계 차이",
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      /** @type {string[]} */
      const own = []
      const page = await t.newPage(ctx, own)
      await page.clock.install({ time: new Date("2027-01-01T00:30:00+09:00") })
      for (const s of [
        "/",
        "/collect",
        "/notifications",
        `/collect/jobs/${t.data.job}`,
      ]) {
        await page.goto(s)
        await settle(page)
      }
      t.rec(
        "10 시계 차이",
        own.length ? "결함" : "통과",
        `브라우저 시계 2027-01-01 00:30(서울) · 서버 실제 날짜(UTC): 화면 넷 콘솔 · 페이지 오류 ${own.length}${own.length ? ` (「${own[0].slice(0, 140)}」)` : ""}`,
      )
      await ctx.close()
    },
  },

  // ── 11 오프라인 · 요청 하나만 끊기 · 느린 연결 ──
  {
    id: "11 오프라인 — 링크 이동",
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const page = await t.newPage(ctx, [])
      await page.goto("/")
      await settle(page, "통합 매출")
      await ctx.setOffline(true)
      await page
        .locator('nav a[href="/collect"]')
        .filter({ visible: true })
        .first()
        .click()
        .catch(() => {})
      // 관찰 — 3초 · 10초 뒤 무엇이 보이는가(앞 회차 꼴)
      const look = async () =>
        `${pathOf(page)} · 불러오는 중 ${await busy(page).catch(() => false)} · 제목 「${squash(
          await h1(page)
            .innerText({ timeout: 500 })
            .catch(() => ""),
        )}」`
      await page.waitForTimeout(3000)
      const s3 = await look()
      await page
        .screenshot({ path: `${t.out}/${t.engine}-offline-nav-3s.png` })
        .catch(() => {})
      await page.waitForTimeout(7000)
      const s10 = await look()
      await ctx.setOffline(false)
      t.rec(
        "11 오프라인 — 링크 이동",
        "관찰",
        `옆 메뉴 「수집 로그」를 끊긴 채 누름 → 3초 뒤 ${s3} / 10초 뒤 ${s10}`,
      )
      await ctx.close()
    },
  },
  {
    id: "11 오프라인 — 처리",
    async run(t) {
      /** @param {string} label @param {"offline" | "abort"} how @param {string} from @param {(p: import("playwright").Page) => Promise<import("playwright").Locator | void>} act @param {() => Promise<number>} count */
      const one = async (label, how, from, act, count) => {
        const ctx = await t.newCtx()
        try {
          await t.login(ctx)
          const page = await t.newPage(ctx, [])
          await page.goto(from)
          await settle(page)
          const c0 = await count()
          let aborted = 0
          if (how === "offline") await ctx.setOffline(true)
          else
            await page.route("**/*", (r) => {
              const isAction =
                r.request().method() === "POST" &&
                !!r.request().headers()["next-action"]
              if (isAction && aborted === 0) {
                aborted++
                return r.abort("connectionreset")
              }
              return r.continue()
            })
          const dlg = await act(page)
          // 화면이 무엇을 말하는가 — 연결 · 보내지 못함 안내 / 오류 화면 / 아무 말 없음
          const said = await until(
            async () => {
              const body = squash(await page.locator("body").innerText())
              if (/잠시 문제가 생겼습니다/.test(body))
                return { kind: "오류 화면", text: "잠시 문제가 생겼습니다" }
              const m = (await notice(page)).match(
                /[^./]*(닿지 못|연결이|연결을|네트워크|인터넷|보내지 못|처리하지 못|다시 시도)[^./]*/,
              )
              return m ? { kind: "안내", text: m[0].slice(0, 60) } : null
            },
            { timeout: 10000 },
          )
          const dlgGone = dlg
            ? !(await dlg.isVisible().catch(() => false))
            : null
          await page
            .screenshot({
              path: `${t.out}/${t.engine}-${how}-${label.replace(/[^가-힣a-z0-9]+/gi, "-")}.png`,
            })
            .catch(() => {})
          if (how === "offline") await ctx.setOffline(false)
          else await page.unroute("**/*")
          const ok =
            said?.kind === "안내" &&
            (dlg
              ? true
              : squash(
                  await h1(page)
                    .innerText()
                    .catch(() => ""),
                ).length > 0)
          t.rec(
            `11 ${how === "offline" ? "오프라인" : "요청 하나 끊김"} — 처리`,
            ok ? "통과" : "결함",
            `${label}: ${said ? `${said.kind} 「${said.text}」` : "아무 안내 없음"}${dlg ? ` · 창 ${dlgGone ? "닫힘" : "그대로"}` : ""} · 생긴 기록 ${(await count()) - c0}`,
          )
        } catch (e) {
          t.rec(
            `11 ${how === "offline" ? "오프라인" : "요청 하나 끊김"} — 처리`,
            "확인 못 함",
            `${label}: ${short(e)}`,
          )
        } finally {
          await ctx.close()
        }
      }
      for (const how of /** @type {const} */ (["offline", "abort"])) {
        await one(
          "수집 로그 「지금 수집」",
          how,
          "/collect",
          async (p) => {
            await p
              .getByRole("button", { name: "지금 수집" })
              .filter({ visible: true })
              .first()
              .click()
          },
          () => triggers(t.url, "manual"),
        )
        await one(
          "확인 창 「처음부터 다시 받기」",
          how,
          "/collect",
          async (p) => {
            await (await action(p, /처음부터 다시 받기/)).click()
            const dlg = p.getByRole("alertdialog")
            await dlg.waitFor({ timeout: 5000 })
            await dlg.locator('[data-slot="confirm-action"]').click()
            return dlg
          },
          () => triggers(t.url, "resync"),
        )
        await one(
          "알림 「모두 읽음 처리」",
          how,
          "/notifications",
          async (p) => {
            await (await action(p, /모두 읽음/)).click()
          },
          async () =>
            Number(
              (
                await q(
                  t.url,
                  "SELECT count(*)::int AS n FROM notification_read",
                )
              )[0].n,
            ),
        )
      }
    },
  },
  {
    id: "11 느린 연결",
    engines: ["chromium"],
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const page = await t.newPage(ctx)
      const cdp = await ctx.newCDPSession(page)
      await cdp.send("Network.enable")
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 400,
        downloadThroughput: (400 * 1024) / 8,
        uploadThroughput: (400 * 1024) / 8,
      })
      const t0 = Date.now()
      await page.goto("/", { waitUntil: "commit", timeout: 90000 })
      const first = await settle(page, "통합 매출", 90000)
      const all = Date.now() - t0
      let saw = false
      const t1 = Date.now()
      await page
        .locator('nav a[href="/collect"]')
        .filter({ visible: true })
        .first()
        .click()
      const nav = await until(
        async () => {
          if (await busy(page)) saw = true
          return (
            new URL(page.url()).pathname === "/collect" &&
            (await settle(page, "수집 로그", 150)) !== null
          )
        },
        { timeout: 90000, every: 50 },
      )
      t.rec(
        "11 느린 연결",
        "관찰",
        `약 400kbps · 지연 400ms: 통합 매출 첫 화면 ${fmt(all)}(글이 보이기까지 ${fmt(first)}) · 수집 로그로 이동 ${nav ? fmt(Date.now() - t1) : "시간 넘음"} · 이동 중 불러오는 중 ${saw ? "보임" : "안 보임"}`,
      )
      await ctx.close()
    },
  },

  // 화면 이동(RSC)이 아직 오는 중에 사람이 주소창으로 다른 곳에 감 — 간 곳에 닿아야 한다(R-322).
  // Firefox · WebKit은 문서 이동을 시작할 때 진행 중인 요청을 끊고, Next는 그 실패를 「앞 주소로 문서 이동」으로 받아
  // 사람의 이동을 덮는다 · 본문 도중이면 오류 경계까지 간다 — app/leave-guard.tsx가 막는다(끄기 주입 no-leave)
  ...[
    { label: "응답 전", body: false },
    { label: "본문 도중", body: true },
  ].map((v) => ({
    id: `11 느린 연결 — 이동 중 주소창 이동(${v.label})`,
    /** @param {T} t */
    async run(t) {
      const id = `11 느린 연결 — 이동 중 주소창 이동(${v.label})`
      const ctx = await t.newCtx()
      await t.login(ctx)
      const errs = /** @type {string[]} */ ([])
      const page = await t.newPage(ctx, errs) // 이 사례의 콘솔 오류는 따로 셈 — 판정에 넣음
      await page.goto("/")
      await settle(page, "통합 매출")
      // 수집 로그로 가는 화면 받기(미리 받기 뺌)를 4초 붙잡음 — 응답 전(route에서) · 본문 도중(중계가 첫 조각 뒤)
      let held = false
      await ctx.route(
        (u) => u.pathname === "/collect",
        async (route) => {
          const h = route.request().headers()
          if (!h["rsc"] || h["next-router-prefetch"])
            return route.continue().catch(() => {})
          held = true
          if (v.body)
            return route
              .continue({ headers: { ...h, "x-bc-slow-body": "4000" } })
              .catch(() => {})
          await new Promise((r) => setTimeout(r, 4000))
          await route.continue().catch(() => {})
        },
      )
      await page
        .locator('nav a[href="/collect"]')
        .filter({ visible: true })
        .first()
        .click()
      await until(async () => held, { timeout: 5000, every: 50 })
      if (!held) {
        t.rec(id, "확인 못 함", "수집 로그로 가는 화면 받기(RSC)가 보이지 않음")
        await ctx.close()
        return
      }
      if (v.body) await page.waitForTimeout(500) // 첫 조각이 닿을 틈
      const go = await rawGoto(page, "/agent").then(
        () => "",
        (e) => short(e).slice(0, 80),
      )
      await page.waitForTimeout(5000) // 붙잡은 응답이 풀린 뒤까지
      const end = pathOf(page)
      const ok = end === "/agent" && !go && !errs.length
      t.rec(
        id,
        ok ? "통과" : "결함",
        `수집 로그로 가는 중 주소창 /agent → 끝난 곳 ${end}${go ? ` · 이동 오류 ${go}` : ""}${errs.length ? ` · 콘솔 오류 ${errs.length}: ${errs.slice(0, 2).join(" | ").slice(0, 200)}` : ""}`,
      )
      await ctx.close()
    },
  })),

  // ── 12 좁은 폭 · 확대 · 글자만 크게 ──
  ...[
    { label: "폭 320", opts: { viewport: { width: 320, height: 800 } } },
    {
      label: "폭 640(1280 창을 200% 확대)",
      opts: { viewport: { width: 640, height: 800 } },
    },
    { label: "글자 200%(1280)", opts: {}, big: true },
  ].map((m) => ({
    id: `12 ${m.label}`,
    /** @param {T} t */
    async run(t) {
      const ctx = await t.newCtx(m.opts)
      if (m.big)
        await ctx.addInitScript(() => {
          document.addEventListener("DOMContentLoaded", () => {
            document.documentElement.style.fontSize = "200%"
          })
        })
      await t.login(ctx)
      const page = await t.newPage(ctx)
      const bad = []
      const list = [
        ...screens(t.data),
        ...openScreens(t.data).filter((s) => s !== "/login"),
      ]
      for (const s of list) {
        await page.goto(s)
        await settle(page)
        const o = await overflow(page)
        if (o.over > 1) bad.push(`${s} ${o.over}px(${o.offenders.join(", ")})`)
      }
      t.rec(
        `12 ${m.label}`,
        bad.length ? "결함" : "통과",
        bad.length
          ? `가로로 넘침 ${bad.length}곳: ${bad.join(" / ")}`
          : `화면 ${list.length}곳 가로 넘침 없음`,
      )
      await ctx.close()
    },
  })),

  // ── 18 모양 — 꺾임 · 같은 줄 세로 가운데 · 같은 목적지(이월 장부 C-027 · 넘침은 12) ──
  {
    id: "18 모양",
    /** @param {T} t */
    async run(t) {
      /** @type {string[]} */
      const wraps = []
      /** @type {string[]} */
      const misaligned = []
      /** @type {string[]} */
      const rows = []
      const list = [...screens(t.data), ...openScreens(t.data)]
      for (const width of [360, 768, 1280]) {
        const ctx = await t.newCtx({ viewport: { width, height: 800 } })
        await t.login(ctx)
        const page = await t.newPage(ctx)
        for (const s of list) {
          await page.goto(s)
          await settle(page)
          const r = await page.evaluate(shapeScan)
          if (r.wraps.length)
            wraps.push(`${s} @${width} ${r.wraps.slice(0, 3).join(", ")}`)
          if (r.misaligned.length)
            misaligned.push(
              `${s} @${width} ${r.misaligned.slice(0, 3).join(", ")}`,
            )
          if (width === 1280)
            for (const g of r.targets)
              rows.push(`| ${s} | ${g.href} | ${g.shapes.join("<br>")} |`)
        }
        await ctx.close()
      }
      t.rec(
        "18 모양 — 한 줄이어야 할 것이 꺾임",
        wraps.length ? "결함" : "통과",
        wraps.length
          ? `꺾임 ${wraps.length}곳: ${wraps.slice(0, 6).join(" / ")}`
          : `화면 ${list.length}곳 × 폭 셋 꺾임 없음`,
      )
      t.rec(
        "18 모양 — 같은 줄 세로 가운데 1px",
        misaligned.length ? "결함" : "통과",
        misaligned.length
          ? `어긋남 ${misaligned.length}곳: ${misaligned.slice(0, 6).join(" / ")}`
          : `화면 ${list.length}곳 × 폭 셋 어긋남 없음`,
      )
      const file = `same-target-${t.engine}.md`
      writeFileSync(
        `${t.out}/${file}`,
        `# 같은 목적지 목록(${t.engine} · 폭 1280 · 사람 판정 — 이월 장부 C-027)\n\n| 화면 | 목적지 | 모양(태그[슬롯]「글」 @자리) |\n| ---- | ---- | ---- |\n${rows.join("\n")}\n`,
      )
      t.rec(
        "18 모양 — 같은 목적지 목록",
        "관찰",
        `${rows.length}묶음 — ${file}(사람 판정)`,
      )
    },
  },

  // ── 13 다크 모드 · 고대비 · 움직임 줄이기 ──
  {
    id: "13 다크 · 고대비",
    async run(t) {
      const shots = []
      for (const mode of [
        { label: "dark", opts: { colorScheme: /** @type {const} */ ("dark") } },
        ...(t.engine === "chromium"
          ? [
              {
                label: "forced",
                opts: { forcedColors: /** @type {const} */ ("active") },
              },
            ]
          : []),
      ]) {
        const ctx = await t.newCtx(mode.opts)
        await t.login(ctx)
        const page = await t.newPage(ctx)
        for (const [name, u] of [
          ["sales", "/"],
          ["collect", "/collect"],
          ["connections", "/connections"],
          ["detail", `/connections/${t.data.conn}`],
        ]) {
          await page.goto(u)
          await settle(page)
          const f = `${t.engine}-${mode.label}-${name}.png`
          await page.screenshot({ path: `${t.out}/${f}` })
          shots.push(f)
        }
        const bg = await page.evaluate(
          () => getComputedStyle(document.body).backgroundColor,
        )
        shots.push(`${mode.label} 바탕 ${bg}`)
        await ctx.close()
      }
      t.rec(
        "13 다크 · 고대비",
        "관찰",
        `캡처(사람 눈 — H-22): ${shots.join(" · ")}`,
      )
    },
  },
  {
    id: "13 움직임 줄이기",
    async run(t) {
      const ctx = await t.newCtx({ reducedMotion: "reduce" })
      await t.login(ctx)
      const page = await t.newPage(ctx)
      /** @type {string[]} */
      const moving = []
      /** @param {string} label */
      const sample = async (label) => {
        const a = await page.evaluate(() =>
          document
            .getAnimations()
            .map((x) => {
              const tm =
                /** @type {any} */ (x.effect)?.getComputedTiming?.() ?? {}
              const target = /** @type {any} */ (x.effect)?.target
              return {
                d: Number(tm.duration) || 0,
                it: tm.iterations,
                name:
                  /** @type {any} */ (x).animationName ??
                  /** @type {any} */ (x).transitionProperty ??
                  "",
                el: target
                  ? `${target.tagName?.toLowerCase()}.${String(target.className).split(" ")[0]}`
                  : "",
              }
            })
            .filter((x) => x.d > 10),
        )
        for (const x of a)
          moving.push(
            `${label}: ${x.el} ${x.name} ${Math.round(x.d)}ms${x.it === Infinity ? " 반복" : ""}`,
          )
      }
      await page.goto("/")
      await settle(page)
      await sample("통합 매출")
      await (await action(page, /질문하기/)).click()
      await page
        .getByRole("dialog")
        .filter({ visible: true })
        .first()
        .waitFor({ timeout: 5000 })
      await sample("질문 서랍 열 때")
      await page.goto("/collect")
      await settle(page, "수집 로그")
      await (await action(page, /처음부터 다시 받기/)).click()
      await page.getByRole("alertdialog").waitFor({ timeout: 5000 })
      await sample("확인 창 열 때")
      const uniq = [...new Set(moving)]
      t.rec(
        "13 움직임 줄이기",
        uniq.length ? "결함" : "통과",
        uniq.length
          ? `움직임 줄이기에서 10ms 넘게 도는 애니메이션 ${uniq.length}: ${uniq.slice(0, 5).join(" | ")}`
          : "움직임 줄이기에서 도는 애니메이션 없음(통합 매출 · 서랍 · 확인 창)",
      )
      await ctx.close()
    },
  },

  // ── 14 자바스크립트 꺼짐 · 늦게 붙음 ──
  {
    id: "14 자바스크립트 꺼짐",
    async run(t) {
      const ctx = await t.newCtx({ javaScriptEnabled: false })
      const page = await t.newPage(ctx)
      // 로그인부터 진짜 HTML 폼으로
      await page.goto("/login")
      await page
        .locator('button[type="submit"][name="account"][value="demo-a"]')
        .click()
      const loggedIn = await until(
        async () => new URL(page.url()).pathname !== "/login" || null,
        { timeout: 10000 },
      )
      const bad = []
      for (const s of screens(t.data)) {
        await page.goto(s)
        const title = squash(
          await h1(page)
            .innerText({ timeout: 3000 })
            .catch(() => ""),
        )
        const stuck = await busy(page).catch(() => false)
        if (!title || stuck)
          bad.push(
            `${s}(제목 「${title}」${stuck ? " · 불러오는 중에 멈춤" : ""})`,
          )
      }
      await page.goto("/connections")
      await page
        .locator("main table tbody a[href^='/connections/']")
        .filter({ visible: true })
        .first()
        .click()
        .catch(() => {})
      const linkOk = !!(await until(
        async () =>
          /^\/connections\/[0-9a-f-]{36}/.test(new URL(page.url()).pathname) ||
          null,
        { timeout: 10000 },
      ))
      // 셸의 <noscript> 안내(C6 · H-24 판정 전 기본안)가 보이나
      await page.goto("/")
      // getByText는 <noscript> 안 글을 건너뛴다(script · style과 같은 취급) — CSS로 찾아 글을 견줌
      const told = await page
        .locator("noscript [data-slot='banner']")
        .filter({ visible: true, hasText: "자바스크립트가 꺼져 있어" })
        .count()
        .then((n) => n > 0)
        .catch(() => false)
      t.rec(
        "14 자바스크립트 꺼짐",
        loggedIn && !bad.length && linkOk ? "통과" : "결함",
        `로그인(HTML 폼) ${loggedIn ? "됨" : "안 됨"} · ${bad.length ? `내용이 안 보임 ${bad.length}곳: ${bad.join(" / ")}` : `화면 ${screens(t.data).length}곳 내용 보임`} · 연결 행 링크 이동 ${linkOk ? "됨" : "안 됨"} · JS 필요 안내 보임 ${told}`,
      )
      await ctx.close()
    },
  },
  {
    id: "14 늦게 붙음",
    async run(t) {
      /**
       * JS 조각을 붙잡아 두고(act가 release를 부를 때까지 · 늦어도 15초) 그 사이에 act가 누르거나 적는다.
       * 고정 3초 늦춤은 엔진마다 누르는 시점이 달라 Firefox · WebKit은 React가 이미 듣는 뒤에 눌렀다(C7)
       * @param {string} label @param {string} from
       * @param {(p: import("playwright").Page, release: () => void) => Promise<string>} act
       */
      const one = async (label, from, act) => {
        const ctx = await t.newCtx({ viewport: { width: 360, height: 800 } })
        await t.login(ctx)
        /** @type {() => void} */
        let release = () => {}
        const gate = new Promise((r) => {
          release = () => r(undefined)
          setTimeout(r, 15000)
        })
        // 로컬은 /_next/static/chunks/, Vercel은 /_next/static/immutable/chunks/(앞 회차 R14) · JS만 —
        // 같은 폴더의 CSS를 붙잡으면 그리기가 막혀 요소가 보이지 않는다
        await ctx.route(
          /\/_next\/static\/(immutable\/)?chunks\/.*\.js(\?|$)/,
          async (route) => {
            await gate
            await route.continue().catch(() => {})
          },
        )
        const page = await t.newPage(ctx)
        // 조각을 붙잡으면 엔진에 따라 DOMContentLoaded가 오지 않는다 — 응답이 시작되면 넘어가고 요소를 기다림
        await page.goto(from, { waitUntil: "commit" })
        const res = await act(page, release)
        release()
        t.rec(
          "14 늦게 붙음",
          res.startsWith("결함")
            ? "결함"
            : res.startsWith("확인 못 함")
              ? "확인 못 함"
              : "통과",
          `${label}: ${res.replace(/^(결함|통과|확인 못 함) /, "")}`,
        )
        await ctx.close()
      }
      /** React가 문서에 이벤트를 걸었나 · 요소가 수화됐나 @param {import("playwright").Locator} el */
      const reactAt = (el) =>
        el
          .evaluate((e) => ({
            listening: Object.keys(document).some((k) =>
              k.startsWith("_reactListening"),
            ),
            hydrated: Object.keys(e).some((k) => k.startsWith("__react")),
          }))
          .catch(() => null)
      await one(
        "연결 목록 검색 칸에 수화 전 입력",
        "/connections",
        async (p, release) => {
          const box = p
            .getByRole("searchbox")
            .or(p.locator('main input[type="search"], main input[type="text"]'))
            .filter({ visible: true })
            .first()
          await box.waitFor({ timeout: 10000 })
          const at = await reactAt(box)
          if (!at || at.listening)
            return `확인 못 함 적기 전에 React가 이미 들음(${JSON.stringify(at)})`
          await box.fill("모의").catch(() => box.type("모의"))
          release()
          // 수화가 끝날 때까지(늦춘 조각이 모두 온 뒤 React가 칸에 붙음 — 칸에 __react 속성이 생김) — 값이 남는지
          const hydrated = await until(
            () =>
              box.evaluate((el) =>
                Object.keys(el).some((k) => k.startsWith("__react")),
              ),
            { timeout: 20000 },
          )
          await p.waitForLoadState("networkidle").catch(() => {})
          const v = await box.inputValue().catch(() => "")
          return `${v === "모의" ? "통과" : "결함"} 붙은 뒤 칸의 값 「${v}」${hydrated ? "" : " (수화 확인 못 함)"}`
        },
      )
      await one(
        "수집 로그 「지금 수집」 수화 전 누름",
        "/collect",
        async (p, release) => {
          const n0 = await triggers(t.url, "manual")
          const btn = p
            .getByRole("button", { name: "지금 수집" })
            .filter({ visible: true })
            .first()
          await btn.waitFor({ timeout: 10000 })
          const at = await reactAt(btn)
          if (!at || at.listening)
            return `확인 못 함 누르기 전에 React가 이미 들음(${JSON.stringify(at)})`
          // 누름이 되었는지도 남긴다 — 누름 자체가 안 된 것(점검 몫)과 누름이 버려진 것(앱 몫)을 가름
          const clicked = await btn
            .click({ timeout: 2000 })
            .then(() => "됨")
            .catch((e) => `안 됨(${String(e.message).split("\n")[0]})`)
          const state = `React가 실리기 전 누름 ${clicked}`
          release()
          await p.waitForLoadState("networkidle").catch(() => {})
          const got = await until(
            async () => (await triggers(t.url, "manual")) > n0 || null,
            { timeout: 8000 },
          )
          if (got)
            return `통과 붙은 뒤 처리됨(수동 수집 기록 늘어남) · ${state}`
          await btn.click().catch(() => {})
          const second = await until(
            async () => (await triggers(t.url, "manual")) > n0 || null,
            { timeout: 8000 },
          )
          return `결함 아무 일 없음 · ${state} · 다시 누르면 ${second ? "처리됨" : "그래도 안 됨"}`
        },
      )
      await one(
        "멤버 「초대」 수화 전 누름(창을 여는 단추)",
        "/settings/members",
        async (p, release) => {
          const btn = p
            .getByRole("button", { name: "초대", exact: true })
            .filter({ visible: true })
            .first()
          await btn.waitFor({ timeout: 10000 })
          const at = await reactAt(btn)
          if (!at || at.listening)
            return `확인 못 함 누르기 전에 React가 이미 들음(${JSON.stringify(at)})`
          const clicked = await btn
            .click({ timeout: 2000 })
            .then(() => "됨")
            .catch((e) => `안 됨(${String(e.message).split("\n")[0]})`)
          release()
          const opened = await p
            .getByRole("dialog")
            .filter({ visible: true })
            .first()
            .waitFor({ timeout: 10000 })
            .then(() => true)
            .catch(() => false)
          return `${opened ? "통과 붙은 뒤 창이 열림" : "결함 붙은 뒤에도 창이 안 열림"} · React가 실리기 전 누름 ${clicked}`
        },
      )
    },
  },

  // ── 16 아이폰 사파리(WebKit + iPhone 13 흉내) — 입력 칸 글자 크기 · 폭 ──
  {
    id: "16 아이폰",
    engines: ["webkit"],
    async run(t) {
      const ctx = await t.newCtx({ ...t.devices["iPhone 13"] })
      await t.login(ctx)
      const page = await t.newPage(ctx)
      /** @type {{ s: string, name: string, size: number }[]} */
      const found = []
      const over = []
      for (const s of [
        "/",
        "/collect",
        "/connections",
        "/connections/new?source=file-sales",
        `/connections/${t.data.conn}/reconnect`,
        `/connections/${t.data.file}/manual`,
        "/settings/costs",
        "/settings/members",
        "/settings/notify",
        "/recon",
      ]) {
        await page.goto(s)
        await settle(page)
        const sizes = await page.evaluate(() =>
          [...document.querySelectorAll("input, select, textarea")]
            .filter(
              (e) =>
                e.getClientRects().length &&
                !["hidden", "radio", "checkbox", "range", "file"].includes(
                  /** @type {HTMLInputElement} */ (e).type,
                ),
            )
            .map((e) => ({
              name:
                e.getAttribute("aria-label") ||
                e.getAttribute("placeholder") ||
                /** @type {HTMLInputElement} */ (e).name ||
                /** @type {HTMLInputElement} */ (e).type,
              size: parseFloat(getComputedStyle(e).fontSize),
            })),
        )
        for (const z of sizes) found.push({ s, ...z })
        const o = await overflow(page)
        if (o.over > 1) over.push(`${s} ${o.over}px`)
      }
      const small = found.filter((f) => f.size < 16)
      const bySize = [...new Set(small.map((f) => `${f.size}px`))].join(" · ")
      t.rec(
        "16 아이폰 입력 칸",
        small.length ? "결함" : "통과",
        found.length
          ? `보이는 칸 ${found.length} 가운데 16px 미만 ${small.length}(${bySize || "—"}) — 누르면 확대됨: ${small
              .slice(0, 6)
              .map((f) => `${f.s} 「${f.name}」 ${f.size}px`)
              .join(" · ")}`
          : "보이는 입력 칸 없음",
      )
      t.rec(
        "16 아이폰 폭",
        over.length ? "결함" : "통과",
        over.length
          ? `가로 넘침: ${over.join(" / ")}`
          : "화면 열 곳 가로 넘침 없음",
      )
      await ctx.close()
    },
  },

  // ── 로그인을 붙였을 때 ──
  {
    id: "L 로그아웃 뒤 뒤로",
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const page = await t.newPage(ctx)
      await page.goto("/collect")
      await settle(page, "수집 로그")
      await page.locator('button[data-slot="admin-user"]').click()
      await page.getByRole("menuitem", { name: "로그아웃" }).click()
      await page.waitForURL(/\/login/, { timeout: 10000 })
      await page.goBack()
      const seen = await until(
        async () => {
          const p = new URL(page.url()).pathname
          if (p === "/login") return "로그인 화면"
          const t2 = squash(await h1(page).innerText({ timeout: 300 }))
          return t2 ? `「${t2}」 화면(${p})` : null
        },
        { timeout: 8000 },
      )
      const leaked = !!seen && !/로그인/.test(seen)
      t.rec(
        "L 로그아웃 뒤 뒤로",
        leaked ? "결함" : "통과",
        `로그아웃 → 뒤로 → ${seen ?? "빈 화면"}`,
      )
      await ctx.close()
    },
  },
  {
    id: "L 다른 탭에서 로그아웃",
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const a = await t.newPage(ctx, [])
      await a.goto("/collect")
      await settle(a, "수집 로그")
      const b = await t.newPage(ctx)
      await b.goto("/")
      await settle(b)
      await b.locator('button[data-slot="admin-user"]').click()
      await b.getByRole("menuitem", { name: "로그아웃" }).click()
      await b.waitForURL(/\/login/, { timeout: 10000 })
      await a.bringToFront()
      // 갈래 둘(R-338): ① 탭 알림(R-337 — BroadcastChannel)을 받은 첫 탭은 누르기 전에 로그인 화면으로 감
      // ② 알림이 없는 브라우저(BroadcastChannel 없음)는 옛 화면이 남음 → 「지금 수집」을 눌러 행동 때 거절(R-312)을 봄
      const run = a
        .getByRole("button", { name: "지금 수집" })
        .filter({ visible: true })
        .first()
      const first = await until(
        async () => {
          if (new URL(a.url()).pathname === "/login") return "login"
          if (await run.isVisible().catch(() => false)) return "screen"
          return null
        },
        { timeout: 10000 },
      )
      if (first === "screen") {
        // 알림이 늦게 와 누르기 직전에 로그인으로 갈 수 있음 — 그때도 갈래 ①
        await run.click({ timeout: 5000 }).catch(() => {})
      }
      const said = await until(
        async () => {
          if (new URL(a.url()).pathname === "/login")
            return "로그인 화면으로 감"
          const m = (await notice(a)).match(LOGIN_SAID)
          return m ? `「${m[0].slice(0, 50)}」` : null
        },
        { timeout: 10000 },
      )
      t.rec(
        "L 다른 탭에서 로그아웃",
        said ? "통과" : "결함",
        first === "screen"
          ? `다른 탭에서 로그아웃한 뒤 첫 탭에 옛 화면이 남음(탭 알림 없음) → 「지금 수집」 → ${said ?? "로그인 안내 없음"}`
          : first === "login"
            ? `다른 탭에서 로그아웃한 뒤 첫 탭이 누르기 전에 ${said ?? "로그인 안내 없음"}(탭 알림)`
            : `다른 탭에서 로그아웃한 뒤 첫 탭이 10초 동안 로그인 화면도 옛 화면도 아님 → ${said ?? "로그인 안내 없음"}`,
      )
      await ctx.close()
    },
  },
  {
    id: "L 자동 완성 칸",
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const page = await t.newPage(ctx)
      const got = []
      for (const s of [
        `/connections/${t.data.conn}/reconnect`,
        "/connections/new/bank?step=auth",
      ]) {
        await page.goto(s)
        await settle(page)
        got.push(
          ...(await page.evaluate(
            (s2) =>
              [...document.querySelectorAll('input[type="password"]')].map(
                (e) =>
                  `${s2} 비밀번호 칸 autocomplete=「${e.getAttribute("autocomplete") ?? "없음"}」`,
              ),
            s,
          )),
        )
      }
      t.rec(
        "L 자동 완성 칸",
        "관찰",
        got.length
          ? got.join(" · ")
          : "비밀번호 칸 없음(로그인은 체험 계정 단추 · 소셜 로그인 없음 — 소셜 왕복 · 시크릿 창 항목은 해당 없음)",
      )
      await ctx.close()
    },
  },

  // ── 배포 뒤(W7)에 더하는 것 — 로컬 HTTPS에서 같은 꼴로(공개 주소 읽기 확인은 BC_PUBLIC) ──
  {
    id: "D 낡은 코드 조각",
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const page = await t.newPage(ctx, [])
      await page.goto("/")
      await settle(page, "통합 매출")
      // 새로 배포한 것처럼 — 아직 받지 않은 JS 조각은 404(옛 빌드 번호의 조각이 사라짐)
      const seen = new Set()
      for (const r of await page.evaluate(() =>
        performance.getEntriesByType("resource").map((e) => e.name),
      ))
        seen.add(new URL(r).pathname)
      let gone = 0
      // 문서를 새로 받으면(전체 새로고침) 새 빌드의 조각이 있는 것처럼 막기를 푼다 — 막힌 채면 새로고침해도 못 서서
      // 앱이 잘 받아도 결함으로 보임(1차 실행)
      let fresh = false
      // 새 서버는 RSC 응답에 새 배포 ID를 싣는다(Next 16.5 fetch-server-response.js:159 — x-nextjs-deployment-id ·
      // 다르면 전체 이동(doMpaNavigation)). 같은 빌드로 도는 이 서버의 응답에 다른 ID를 붙여 그 상황을 흉내 낸다
      let rsc = 0
      await ctx.route("**/*", async (route) => {
        const req = route.request()
        if (req.isNavigationRequest() && req.frame() === page.mainFrame())
          fresh = true
        if (!fresh && req.headers()["rsc"] === "1") {
          rsc++
          const res = await route.fetch()
          return route.fulfill({
            response: res,
            headers: {
              ...res.headers(),
              "x-nextjs-deployment-id": "browser-check-new-deploy",
            },
          })
        }
        const path = new URL(req.url()).pathname
        if (
          !fresh &&
          /\/_next\/static\/(immutable\/)?chunks\//.test(path) &&
          !seen.has(path)
        ) {
          gone++
          return route.fulfill({ status: 404, body: "not found" })
        }
        return route.continue()
      })
      await page
        .locator('nav a[href="/settings/costs"]')
        .filter({ visible: true })
        .first()
        .click()
      const ok = await settle(page, "비용", 15000)
      const body = squash(
        await page
          .locator("body")
          .innerText()
          .catch(() => ""),
      )
      t.rec(
        "D 낡은 코드 조각",
        ok !== null ? "통과" : "결함",
        `옛 조각을 404로 둔 채 「비용 · 목표」로 이동 → ${ok !== null ? `화면이 섬(${fmt(ok)})` : `안 섬(${pathOf(page)} · 「${body.slice(0, 50)}」)`} · 404로 돌린 조각 ${gone} · 새 배포 ID를 붙인 RSC 응답 ${rsc} · 문서를 새로 받음 ${fresh}`,
      )
      await ctx.close()
    },
  },
  {
    id: "D 캐시 · 쿠키 · 혼합 콘텐츠",
    engines: ["chromium"],
    async run(t) {
      const ctx = await t.newCtx()
      await t.login(ctx)
      const c = (await ctx.cookies()).find((x) => x.name === "__Host-sid")
      const cookieOk =
        !!c &&
        c.secure &&
        c.httpOnly &&
        c.sameSite === "Lax" &&
        c.path === "/" &&
        !c.domain.startsWith(".")
      t.rec(
        "D 세션 쿠키 속성",
        cookieOk ? "통과" : "결함",
        c
          ? `__Host-sid Secure ${c.secure} · HttpOnly ${c.httpOnly} · SameSite ${c.sameSite} · Path ${c.path} · Domain ${c.domain}`
          : "세션 쿠키 없음",
      )
      const cache = []
      for (const s of [
        "/",
        "/collect",
        `/connections/${t.data.conn}`,
        "/settings/members",
      ]) {
        const r = await ctx.request.get(s, { maxRedirects: 0 })
        const cc = r.headers()["cache-control"] ?? "없음"
        const shared =
          /public|s-maxage/.test(cc) || !/private|no-store/.test(cc)
        if (shared) cache.push(`${s} 「${cc}」`)
      }
      t.rec(
        "D 로그인 화면 캐시",
        cache.length ? "결함" : "통과",
        cache.length
          ? `남의 캐시에 남을 수 있는 머리글: ${cache.join(" · ")}`
          : "로그인한 화면 넷 모두 private · no-store 꼴",
      )
      const page = await t.newPage(ctx)
      /** @type {string[]} */
      const mixed = []
      page.on("request", (r) => {
        if (r.url().startsWith("http://")) mixed.push(r.url().slice(0, 80))
      })
      for (const s of screens(t.data).slice(0, 8)) {
        await page.goto(s)
        await settle(page)
      }
      t.rec(
        "D 혼합 콘텐츠",
        mixed.length ? "결함" : "통과",
        mixed.length
          ? `https 화면에서 http 요청 ${mixed.length}: ${mixed.slice(0, 3).join(" · ")}`
          : "https 화면 여덟에서 http 요청 0",
      )
      await ctx.close()
    },
  },
]
