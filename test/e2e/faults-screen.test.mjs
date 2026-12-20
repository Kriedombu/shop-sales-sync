// 먼저 순서 8(8-F) SC-5 사고 스위치 — 상태 견본(/layout-preview/collect/faults?state=) · 실제 화면 · 모든 화면 위 띠(T-43 · REQ-10)
// - 견본 일곱(기본 · 모두 꺼짐 · 로딩 · 오류 · 성공 · 조회자 · 띠) × 360 · 768 · 1280 × 밝게 · 어둡게 — 가로 스크롤 0 · axe 0 · checkRender 0
// - 실제 화면: 관리자가 칸을 눌러 켬 → 모의 서버 관리 주소에 그 고객사만 켜짐 → 다른 화면 위 띠 · 수집 로그 사람 행동 줄 →
//   「모두 끄기」 확인 창 → 띠 사라짐 · 조회자는 「관리자만 볼 수 있습니다」 · 메뉴 「사고 스위치(관리자만)」
// - 꺼진 Switch 대비(협업 K-4 · D-006 ③): kriedombu-ui가 고치기 전까지 밝게 3:1 미달을 알려진 것으로 잼 — 고쳐지면 빨강(알려진 것 지우기)
import { createHash } from "node:crypto"
import axe from "axe-core"
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { q } from "../collect-kit.mjs"
import { openPage } from "./open-page.mjs"
import { press } from "./press.mjs"
import { checkPage } from "./render.mjs"
import { loginButton, startServer } from "./server.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const URL_B = env.DATABASE_URL_B
const PORT = 3949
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
/** 곳 × 사고 표에서 스위치가 있는 칸(api.md 사고 손잡이 「어느 곳」 합) */
const SWITCHES = 47
const COLS = [
  "곳",
  "F01",
  "F02",
  "F03",
  "F04",
  "F05",
  "F06",
  "F07",
  "F08",
  "F09",
  "F10",
  "F11",
  "F12",
]
/** @type {Awaited<ReturnType<typeof startServer>>} */ let srv
/** @type {import("puppeteer").Browser} */ let browser

beforeAll(async () => {
  await clean()
  srv = await startServer({
    port: PORT,
    tenantEnv: env,
    extraEnv: {
      MOCK_ADMIN_KEY: ADMIN_KEY,
      MOCK_BASE_URL: `http://127.0.0.1:${PORT}`,
      LAYOUT_PREVIEW: "1",
    },
  })
  browser = await puppeteer.launch({ headless: true })
})

afterAll(async () => {
  await clean() // 다음 파일의 수집이 켜진 사고를 만나지 않게
  await browser?.close()
  srv?.stop()
})

async function clean() {
  await q(URL_A, "DELETE FROM mock.fault")
  await q(URL_B, "DELETE FROM mock.fault")
}

/** 관리 주소로 본 그 고객사의 켜진 스위치 */
async function onOf(/** @type {string} */ tenant) {
  const r = await fetch(`${srv.base}/mock/_admin/faults?tenant=${tenant}`, {
    headers: { Authorization: `Bearer ${ADMIN_KEY}` },
  })
  expect(r.status).toBe(200)
  const { faults } = /** @type {{ faults: any[] }} */ (await r.json())
  return faults.filter((f) => f.on).map((f) => `${f.source}:${f.fault}`)
}

async function turnOn(
  /** @type {string} */ source,
  /** @type {string} */ fault,
) {
  const r = await fetch(`${srv.base}/mock/_admin/faults`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ADMIN_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tenant: "a", source, fault, on: true }),
  })
  expect(r.status).toBe(200)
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

/** 표의 스위치(전체 · 켜짐) — 표는 넓은 칸 table과 좁은 칸 목록(ul)을 함께 그리고 CSS로 하나만 보이므로 보이는 것만 */
const switches = (/** @type {import("puppeteer").Page} */ page) =>
  page.$$eval('[aria-label="곳 × 사고 스위치"] [role="switch"]', (els) => {
    const shown = els.filter(
      (e) =>
        /** @type {HTMLElement} */ (e.closest(".kui-switch"))?.getClientRects()
          .length > 0,
    )
    return {
      all: shown.length,
      on: shown.filter((e) => /** @type {HTMLInputElement} */ (e).checked)
        .length,
    }
  })

/** 글이 보일 때까지(고정 시간 기다림 없음) */
const waitText = (
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string} */ t,
) => page.waitForFunction((x) => document.body.innerText.includes(x), {}, t)

describe("SC-5 사고 스위치 (T-43 · REQ-10)", () => {
  it(
    "상태 견본 일곱 × 3폭 × 밝게 · 어둡게: 판정 셋 0 · 표 열 열셋 · 스위치 47칸",
    { timeout: 300000 },
    async () => {
      const page = await fresh()
      const ST = /** @type {[string, string][]} */ ([
        ["", "사고 스위치 2개가 켜져 있습니다"],
        ["off", "F12 수정 시각 같은데 내용 다름"],
        ["loading", "사고 스위치"],
        ["error", "스위치 상태를 불러오지 못했습니다"],
        ["success", "켰습니다. 30분 뒤 저절로 꺼집니다."],
        ["forbidden", "관리자만 볼 수 있습니다"],
        ["band", "사고 스위치 보기"],
      ])
      const out = []
      for (const scheme of SCHEMES)
        for (const width of WIDTHS)
          for (const [state, expectText] of ST) {
            await frame(page, width, scheme)
            await page.goto(
              `${srv.base}/layout-preview/collect/faults${state ? `?state=${state}` : ""}`,
              { waitUntil: "networkidle0" },
            )
            const text = await textOf(page)
            expect(
              text.includes(expectText),
              `${state} ${width} ${scheme}`,
            ).toBe(true)
            expect(text.includes("잠시 문제가 생겼습니다")).toBe(false)
            out.push({ state, width, scheme, ...(await judge(page)) })
          }
      expect(out).toHaveLength(SCHEMES.length * WIDTHS.length * ST.length)
      expect(
        out.filter((r) => r.overflow || r.axe.length || r.render.length),
      ).toEqual([])

      await frame(page, 1280, "light")
      await page.goto(`${srv.base}/layout-preview/collect/faults`, {
        waitUntil: "networkidle0",
      })
      expect(
        await page.$$eval('[aria-label="곳 × 사고 스위치"] thead th', (ths) =>
          ths.map((t) => t.textContent?.trim()),
        ),
      ).toEqual(COLS)
      expect(await switches(page)).toEqual({ all: SWITCHES, on: 2 })
      // 켜진 칸은 글로도(색만으로 알리지 않음) — 켜짐 · 남은 시간
      const t = await textOf(page)
      expect(t).toMatch(/켜짐\s*2[34]분 남음/)
      expect(t).toMatch(/켜짐\s*[67]분 남음/)
      // 모두 꺼짐: 「모두 끄기」 비활성 · 띠 · 경고 없음
      await page.goto(`${srv.base}/layout-preview/collect/faults?state=off`, {
        waitUntil: "networkidle0",
      })
      expect(await switches(page)).toEqual({ all: SWITCHES, on: 0 })
      expect(
        await page.$$eval("button", (bs) =>
          bs
            .filter((b) => b.textContent?.trim() === "모두 끄기")
            .map((b) => b.disabled),
        ),
      ).toEqual([true])
      expect(await textOf(page)).not.toContain("켜져 있습니다")
    },
  )

  it("꺼진 Switch 대비(협업 K-4): 밝게는 3:1 미달이 알려진 결함 · 어둡게는 손잡이/트랙 3:1 이상", async () => {
    const page = await fresh()
    const measure = () =>
      page.evaluate(() => {
        // 색 글(rgb · oklch · 색 이름 무엇이든)을 캔버스에 칠해 sRGB로 읽음 — 글에서 숫자를 뽑으면 oklch 등을 틀리게 읽는다
        const cv = document.createElement("canvas")
        cv.width = cv.height = 1
        const cx = /** @type {CanvasRenderingContext2D} */ (
          cv.getContext("2d", { willReadFrequently: true })
        )
        const rgb = (/** @type {string} */ c) => {
          cx.clearRect(0, 0, 1, 1)
          cx.fillStyle = "rgba(0, 0, 0, 0)"
          cx.fillStyle = c
          cx.fillRect(0, 0, 1, 1)
          const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data
          return { r, g, b, a: a / 255 }
        }
        /** 반투명 색을 바탕 위에 겹친 색 */
        const over = (
          /** @type {{r:number,g:number,b:number,a:number}} */ f,
          /** @type {{r:number,g:number,b:number,a:number}} */ b,
        ) => ({
          r: f.r * f.a + b.r * (1 - f.a),
          g: f.g * f.a + b.g * (1 - f.a),
          b: f.b * f.a + b.b * (1 - f.a),
          a: 1,
        })
        const lum = (/** @type {{r:number,g:number,b:number}} */ c) => {
          const f = (/** @type {number} */ v) => {
            const s = v / 255
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
          }
          return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
        }
        const ratio = (
          /** @type {{r:number,g:number,b:number}} */ x,
          /** @type {{r:number,g:number,b:number}} */ y,
        ) => {
          const [a, b] = [lum(x), lum(y)].sort((p, q) => q - p)
          return (a + 0.05) / (b + 0.05)
        }
        // 바탕: 위로 올라가며 반투명 층을 모아 겹침 · 불투명한 조상이 없으면 테마의 쪽 바탕(.kui-scope --page — 흰색이 아님)
        const bgOf = (/** @type {Element | null} */ el) => {
          const layers = []
          let base = null
          for (let e = el; e; e = e.parentElement) {
            const c = rgb(getComputedStyle(e).backgroundColor)
            if (c.a >= 1) {
              base = c
              break
            }
            if (c.a > 0) layers.push(c)
          }
          if (!base) {
            const scope = document.querySelector(".kui-scope")
            const page = scope
              ? getComputedStyle(scope).getPropertyValue("--page").trim()
              : ""
            if (!page) throw new Error("쪽 바탕(--page)을 찾지 못함")
            base = rgb(page)
          }
          return layers.reduceRight((acc, l) => over(l, acc), base)
        }
        const off = [...document.querySelectorAll(".kui-switch")].find(
          (s) =>
            !(
              /** @type {HTMLInputElement | null} */ (s.querySelector("input"))
                ?.checked
            ),
        )
        const track = off?.querySelector(".kui-switch-track")
        const thumb = off?.querySelector(".kui-switch-thumb")
        if (!track || !thumb) return null
        const ts = getComputedStyle(track)
        const bg = bgOf(track.parentElement)
        const trackC = over(rgb(ts.backgroundColor), bg)
        const border = parseFloat(ts.borderTopWidth)
        return {
          trackBg: ratio(trackC, bg),
          thumbTrack: ratio(
            over(rgb(getComputedStyle(thumb).backgroundColor), trackC),
            trackC,
          ),
          borderBg:
            border > 0 ? ratio(over(rgb(ts.borderTopColor), bg), bg) : 0,
        }
      })
    await frame(page, 1280, "light")
    await page.goto(`${srv.base}/layout-preview/collect/faults?state=off`, {
      waitUntil: "networkidle0",
    })
    const light = await measure()
    if (!light) throw new Error("꺼진 Switch를 찾지 못함")
    const best = Math.max(light.trackBg, light.thumbTrack, light.borderBg)
    // 알려진 결함 K-4 — 3 이상이 되면 kriedombu-ui가 고친 것: 이 줄과 협업 K-4를 닫는다
    expect(best, `K-4 고쳐짐? ${JSON.stringify(light)}`).toBeLessThan(3)
    await frame(page, 1280, "dark")
    await page.reload({ waitUntil: "networkidle0" })
    const dark = await measure()
    expect(dark?.thumbTrack ?? 0).toBeGreaterThanOrEqual(3)
  })

  it(
    "실제 화면: 칸을 눌러 켬 → 그 고객사만 · 다른 화면 위 띠 · 사람 행동 줄 → 모두 끄기 → 띠 사라짐",
    { timeout: 180000 },
    async () => {
      const page = await fresh()
      await frame(page, 1280, "light")
      await login(page, "demo-a")
      await page.goto(`${srv.base}/collect/faults`, {
        waitUntil: "networkidle0",
      })
      expect(await switches(page)).toEqual({ all: SWITCHES, on: 0 })
      // 칸 하나 켜기(화면 낭독기 이름 = 곳 — 사고)
      await page.evaluate(() =>
        /** @type {HTMLElement} */ (
          document.querySelector(
            '[aria-label="모의몰 P — F03 페이지 중간 실패"]',
          )
        ).click(),
      )
      await waitText(page, "켰습니다. 30분 뒤 저절로 꺼집니다.")
      await page.waitForFunction(
        () =>
          [
            ...document.querySelectorAll(
              '[aria-label="곳 × 사고 스위치"] [role="switch"]:checked',
            ),
          ].filter(
            (e) =>
              /** @type {HTMLElement} */ (
                e.closest(".kui-switch")
              )?.getClientRects().length > 0,
          ).length === 1,
      )
      expect(await onOf("a")).toEqual(["mall-p:fail_page"])
      expect(await onOf("b")).toEqual([]) // T-43 다른 고객사에는 영향 없음
      expect(await textOf(page)).toMatch(/켜짐\s*(30|29)분 남음/)

      // 다른 화면 위 띠(켠 수 · 가장 빨리 꺼지는 시각 · 이 화면 링크)
      await page.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      let t = await textOf(page)
      expect(t).toMatch(
        /사고 스위치 1개가 켜져 있습니다 · 가장 빨리 꺼지는 시각 오[전후] \d{1,2}:\d{2}/,
      )
      expect(
        await page.$$eval('a[href="/collect/faults"]', (as) =>
          as.map((a) => a.textContent?.trim()),
        ),
      ).toContain("사고 스위치 보기")
      // 수집 로그 사람 행동 줄
      expect(t).toContain("사고 스위치 켬 · F03 페이지 중간 실패 · 모의몰 P")

      // 판정 셋(켜진 칸이 있는 실제 화면) × 3폭 × 밝게 · 어둡게
      const out = []
      for (const scheme of SCHEMES)
        for (const width of WIDTHS) {
          await frame(page, width, scheme)
          await page.goto(`${srv.base}/collect/faults`, {
            waitUntil: "networkidle0",
          })
          out.push({ width, scheme, ...(await judge(page)) })
        }
      expect(
        out.filter((r) => r.overflow || r.axe.length || r.render.length),
      ).toEqual([])

      // 모두 끄기 → 확인 창 → 껐습니다
      await frame(page, 1280, "light")
      await page.goto(`${srv.base}/collect/faults`, {
        waitUntil: "networkidle0",
      })
      await press(page, "모두 끄기")
      await page.waitForSelector('[role="alertdialog"], [role="dialog"]')
      await press(page, "모두 끄기", '[role="alertdialog"], [role="dialog"]')
      await waitText(page, "켜진 스위치 1개를 껐습니다.")
      expect(await onOf("a")).toEqual([])
      await page.goto(`${srv.base}/collect`, { waitUntil: "networkidle0" })
      t = await textOf(page)
      expect(t).not.toContain("켜져 있습니다")
      expect(t).toContain("사고 스위치 모두 끔 · 1개")
      const log = await q(
        URL_A,
        "SELECT kind, detail FROM operator_action WHERE kind LIKE 'fault.%' ORDER BY id",
      )
      expect(log.map((r) => r.kind)).toEqual(["fault.set", "fault.clear"])
    },
  )

  it("모의 서버가 켠 스위치는 새로 연 다른 화면에도 띠 · 조회자는 화면 대신 「관리자만」 · 메뉴 「(관리자만)」", async () => {
    await turnOn("ad-g", "rate_limit")
    const page = await fresh()
    await frame(page, 768, "light")
    await login(page, "demo-a-viewer")
    let t = await textOf(page)
    // 본문 640 아래(768 + 옆 메뉴)는 띠가 짧은 글
    expect(t).toContain("사고 스위치 1개 켜짐")
    expect(t).toContain("사고 스위치(관리자만)")
    await page.goto(`${srv.base}/collect/faults`, { waitUntil: "networkidle0" })
    t = await textOf(page)
    expect(t).toContain("관리자만 볼 수 있습니다")
    expect(await switches(page)).toEqual({ all: 0, on: 0 })
    const r = await judge(page)
    expect(r).toEqual({ overflow: 0, axe: [], render: [] })
    await clean()
  })
})
