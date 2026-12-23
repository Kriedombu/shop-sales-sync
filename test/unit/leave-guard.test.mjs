// 떠나는 중 끊긴 화면 받기(lib/client/leave-guard.mjs · app/leave-guard.tsx) — 재현 R-322 · 브라우저 점검 11 「이동 중 주소창 이동」
// 인라인 스크립트를 가짜 window에서 실제로 돌려 본다(Node의 fetch 꼴 Response · ReadableStream을 그대로 씀)
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { LEAVE_GUARD } from "../../lib/client/leave-guard.mjs"

const ROOT = join(import.meta.dirname, "../..")
const RSC = { headers: { rsc: "1" } }
const PENDING = Symbol("끝나지 않음")

/** 가짜 window에 스크립트를 돌림 — fetch는 next()가 돌려주는 대로 */
function boot(/** @type {any} */ pre = {}) {
  /** @type {Record<string, Function>} */
  const on = {}
  /** @type {() => Promise<any>} */
  let next = () => Promise.resolve(new Response("ok"))
  const win = {
    ...pre,
    fetch: () => next(),
    addEventListener: (/** @type {string} */ k, /** @type {Function} */ f) =>
      (on[k] = f),
  }
  new Function("window", LEAVE_GUARD)(win)
  return {
    win,
    /** @param {() => Promise<any>} f */ set: (f) => (next = f),
    leave: (prevented = false) =>
      on.beforeunload({ defaultPrevented: prevented }),
    back: () => on.pageshow({}),
  }
}
/** 0.1초 안에 끝나는가 — 끝나지 않으면 PENDING */
const within = (/** @type {Promise<any>} */ p) =>
  Promise.race([
    p.then(
      (v) => ({ ok: v }),
      (e) => ({ err: e }),
    ),
    new Promise((r) => setTimeout(() => r(PENDING), 100)),
  ])
const fail = () => Promise.reject(new TypeError("NetworkError"))
/** 첫 조각 뒤 끊기는 본문 */
const broken = () =>
  Promise.resolve(
    new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode("0:"))
        },
        pull(c) {
          c.error(new TypeError("Error in input stream"))
        },
      }),
    ),
  )

describe("떠나는 중 끊긴 화면 받기(R-322)", () => {
  it("인라인 스크립트가 구문 오류 없이 읽히고 루트 레이아웃 <head>에서 JS 조각보다 먼저 돎", () => {
    expect(() => new Function(LEAVE_GUARD)).not.toThrow()
    const src = readFileSync(join(ROOT, "app/layout.tsx"), "utf8")
    const head = src.slice(src.indexOf("<head>"), src.indexOf("</head>"))
    expect(head).toContain("<RscLeaveGuard />")
  })
  it("떠나는 중이 아니면 실패를 그대로 넘김(오프라인 · 서버 오류 처리는 Next 그대로)", async () => {
    const g = boot()
    g.set(fail)
    expect(await within(g.win.fetch("/x", RSC))).toHaveProperty("err")
    g.set(broken)
    const r = await g.win.fetch("/x", RSC)
    expect(await within(r.text())).toHaveProperty("err")
  })
  it("떠나는 중이면 응답 전 실패 · 본문 도중 실패 모두 끝나지 않게 둠", async () => {
    const g = boot()
    g.leave()
    g.set(fail)
    expect(await within(g.win.fetch("/x", RSC))).toBe(PENDING)
    g.set(broken)
    const r = await g.win.fetch("/x", RSC)
    expect(await within(r.text())).toBe(PENDING)
  })
  it("미리 받기 · RSC가 아닌 요청은 손대지 않음", async () => {
    const g = boot()
    g.leave()
    g.set(fail)
    expect(
      await within(
        g.win.fetch("/x", {
          headers: { rsc: "1", "next-router-prefetch": "1" },
        }),
      ),
    ).toHaveProperty("err")
    expect(await within(g.win.fetch("/x"))).toHaveProperty("err")
    expect(
      await within(g.win.fetch("/x", { headers: new Headers({ a: "1" }) })),
    ).toHaveProperty("err")
  })
  it("beforeunload를 누가 막았거나(「떠나시겠습니까」) 돌아온 뒤(pageshow)면 떠나는 중이 아님", async () => {
    const g = boot()
    g.set(fail)
    g.leave(true)
    expect(await within(g.win.fetch("/x", RSC))).toHaveProperty("err")
    g.leave()
    g.back()
    expect(await within(g.win.fetch("/x", RSC))).toHaveProperty("err")
  })
  it("감싼 응답은 본문 · url · redirected · status · headers를 그대로", async () => {
    const g = boot()
    const src = new Response("0:{}", {
      status: 200,
      headers: { "content-type": "text/x-component" },
    })
    Object.defineProperty(src, "url", { value: "https://h/collect?_rsc=1" })
    Object.defineProperty(src, "redirected", { value: true })
    g.set(() => Promise.resolve(src))
    const r = await g.win.fetch("/x", { headers: new Headers({ rsc: "1" }) })
    expect(r).not.toBe(src)
    expect([r.url, r.redirected, r.status, r.ok]).toEqual([
      "https://h/collect?_rsc=1",
      true,
      200,
      true,
    ])
    expect(r.headers.get("content-type")).toBe("text/x-component")
    expect(await r.text()).toBe("0:{}")
  })
  it("끌 수 있음(위반 주입 BC_INJECT=no-leave) — window.__sssLeave가 있으면 fetch를 감싸지 않음", () => {
    const off = () => false
    const g = boot({ __sssLeave: off })
    expect(g.win.__sssLeave).toBe(off)
    const f = g.win.fetch
    g.set(fail)
    expect(g.win.fetch).toBe(f)
  })
})
