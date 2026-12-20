// 먼저 순서 9 재현 기록에서 드러난 빈틈(걷어내도 빨강이 없던 막는 장치)을 DB 없이 직접 시험한다 — R-101 · R-102 · R-103 · R-104
// - 같은 페이지 중복(F06): 그 기간의 첫 페이지 서명 견줌 · 두 번 연속이면 duplicate_page · 다른 기간으로 넘어가면 첫 서명을 비움
// - 기간을 주지 않은 작업은 오늘을 넣어 지난 7일(며칠 뒤 바뀌는 정산 F07을 겹쳐 받음)
// - 모의몰 L 증분은 마지막 반영 − 5분부터(경계에서 바뀐 줄을 놓치지 않음)
// - 인증 만료(F01): 갱신은 한 번만 · 갱신 뒤에도 401이면 auth_expired(끝내 실패 아님) · 인증 없는 곳의 401은 auth_invalid(끝내 실패)
import { createServer } from "node:http"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { CollectError } from "../../lib/collect/errors.mjs"
import { send } from "../../lib/collect/http.mjs"
import { jobWindow, RESYNC_DAYS } from "../../lib/collect/queue.mjs"
import { fetchChecked, nextCursor } from "../../lib/collect/run.mjs"
import { ADAPTERS, signature } from "../../lib/collect/sources.mjs"

const DAY = 86400000
const A = ["a1", "a2"]
const B = ["b1", "b2"]
const C = ["c1", "c2"]

/** 차례로 페이지를 주는 가짜 곳 */
function fakeAdapter(/** @type {string[][]} */ pages) {
  let calls = 0
  return {
    get calls() {
      return calls
    },
    adapter: /** @type {any} */ ({
      page: async () => {
        const ids = pages[Math.min(calls++, pages.length - 1)]
        return { ids, rows: [], next: null, notes: [] }
      },
    }),
  }
}

describe("같은 페이지 중복(F06) — R-101", () => {
  const cursor = { page: 3, prev_sig: signature(B), first_sig: signature(A) }

  it("그 기간의 첫 페이지를 다시 주면(바로 앞 페이지와는 다름) 넣지 않고 한 번 더 요청 · 진짜 페이지를 받음", async () => {
    const f = fakeAdapter([A, C])
    const page = await fetchChecked(/** @type {any} */ ({}), f.adapter, cursor)
    expect(page.ids).toEqual(C)
    expect(f.calls).toBe(2)
  })

  it("바로 앞 페이지를 다시 주면 한 번 더 요청", async () => {
    const f = fakeAdapter([B, C])
    const page = await fetchChecked(/** @type {any} */ ({}), f.adapter, cursor)
    expect(page.ids).toEqual(C)
    expect(f.calls).toBe(2)
  })

  it("다시 요청해도 또 같으면 duplicate_page로 실패 — 커서를 넘기지 않음(재시도 대기)", async () => {
    for (const again of [A, B]) {
      const f = fakeAdapter([again, again, C])
      const err = await fetchChecked(
        /** @type {any} */ ({}),
        f.adapter,
        cursor,
      ).catch((e) => e)
      expect(err).toBeInstanceOf(CollectError)
      expect(err.type).toBe("duplicate_page")
      expect(err.final).toBe(false)
      expect(f.calls).toBe(2)
    }
  })

  it("다음 커서: 같은 기간이면 첫 페이지 서명을 이어 가고 · 다른 기간으로 넘어가면 비움", () => {
    const first = nextCursor(
      { from: "2026-12-01", page: 1 },
      { ids: A, next: { from: "2026-12-01", page: 2 } },
    )
    expect(first).toMatchObject({
      prev_sig: signature(A),
      first_sig: signature(A),
    })
    const second = nextCursor(/** @type {any} */ (first), {
      ids: B,
      next: { from: "2026-12-01", page: 3 },
    })
    expect(second).toMatchObject({
      prev_sig: signature(B),
      first_sig: signature(A),
    })
    const moved = nextCursor(/** @type {any} */ (second), {
      ids: C,
      next: { from: "2026-12-05", page: 1 },
    })
    expect(moved).toMatchObject({ prev_sig: signature(C), first_sig: null })
    expect(nextCursor({ page: 1 }, { ids: A, next: null })).toBeNull()
  })
})

describe("겹쳐 받는 기간 — R-102 · R-103", () => {
  const now = Date.parse("2026-12-20T03:00:00Z") // 한국 12:00

  it("예약 · 지금 수집: 오늘을 넣어 지난 7일 — 5일 전 바뀐 정산도 다시 받음", () => {
    for (const kind of ["cron", "manual"]) {
      const w = jobWindow(kind, now)
      expect((w.to.getTime() - w.from.getTime()) / DAY).toBe(7)
      expect(w.from.toISOString()).toBe("2026-12-13T15:00:00.000Z") // 한국 12-14 00:00
      expect(w.to.toISOString()).toBe("2026-12-20T15:00:00.000Z") // 한국 12-21 00:00(오늘 포함)
    }
  })

  it("다시 맞추기(resync)는 RESYNC_DAYS일", () => {
    const w = jobWindow("resync", now)
    expect((w.to.getTime() - w.from.getTime()) / DAY).toBe(RESYNC_DAYS)
  })

  it("모의몰 L 증분: 마지막 반영 − 5분부터 · 기간 다시 수집은 기간 처음부터", () => {
    const mark = Date.parse("2026-12-20T02:00:00Z")
    const from = new Date("2026-12-10T15:00:00Z")
    const account = /** @type {any} */ ({
      watermark: { updated_ms: mark },
    })
    const job = (/** @type {string} */ kind) =>
      /** @type {any} */ ({ kind, window_from: from })
    expect(ADAPTERS["mall-l"].start(job("cron"), account, now)).toMatchObject({
      since: mark - 5 * 60_000,
      max: mark,
    })
    expect(
      ADAPTERS["mall-l"].start(job("recollect"), account, now),
    ).toMatchObject({ since: from.getTime() })
    expect(
      ADAPTERS["mall-l"].start(job("cron"), /** @type {any} */ ({}), now),
    ).toMatchObject({ since: from.getTime() })
  })
})

describe("인증 만료(F01) — R-104", () => {
  /** @type {import("node:http").Server} */
  let server
  let base = ""
  /** @type {Record<string, number>} */
  const hits = {}
  /** @type {string[]} */
  const tokens = []

  beforeAll(async () => {
    server = createServer((req, res) => {
      const path = String(req.url)
      hits[path] = (hits[path] ?? 0) + 1
      tokens.push(String(req.headers.authorization ?? ""))
      const ok =
        path === "/once" && hits[path] > 1
          ? true
          : path === "/open" || path === "/fine"
      res.writeHead(ok ? 200 : 401, { "Content-Type": "application/json" })
      res.end(JSON.stringify(ok ? { ok: true } : { error: "token_expired" }))
    })
    await new Promise((r) => server.listen(0, "127.0.0.1", () => r(null)))
    const addr = /** @type {import("node:net").AddressInfo} */ (
      server.address()
    )
    base = `http://127.0.0.1:${addr.port}`
  })
  afterAll(() => new Promise((r) => server.close(() => r(null))))

  const ctx = () => ({
    baseUrl: base,
    timeoutMs: 5000,
    remainingMs: () => 60_000,
    sleep: async () => {},
    notes: /** @type {string[]} */ ([]),
  })
  const auth = () => {
    const a = {
      renews: 0,
      token: async () => "old",
      renew: async () => {
        a.renews++
        return "new"
      },
    }
    return a
  }
  const make =
    (/** @type {string} */ path) => (/** @type {string | null} */ t) => ({
      path,
      init: { headers: { Authorization: `Bearer ${t}` } },
    })

  it("한 번 만료: 토큰을 한 번 새로 받아 같은 요청 · 페이지 표시 auth_expired", async () => {
    const a = auth()
    tokens.length = 0
    const r = await send(ctx(), a, make("/once"))
    expect(r.status).toBe(200)
    expect(r.notes).toContain("auth_expired")
    expect(a.renews).toBe(1)
    expect(tokens).toEqual(["Bearer old", "Bearer new"])
  })

  it("새로 받은 토큰도 401이면 더 갱신하지 않고 auth_expired(끝내 실패 아님 — 재시도 대기)", async () => {
    const a = auth()
    const before = hits["/always"] ?? 0
    const err = await send(ctx(), a, make("/always")).catch((e) => e)
    expect(err).toBeInstanceOf(CollectError)
    expect(err.type).toBe("auth_expired")
    expect(err.final).toBe(false)
    expect(a.renews).toBe(1)
    expect((hits["/always"] ?? 0) - before).toBe(2)
  })

  it("인증이 없는 곳(서명 · 키)의 401은 연결 정보가 틀림 — auth_invalid · 재시도 없이 끝내 실패", async () => {
    const err = await send(ctx(), null, make("/never")).catch((e) => e)
    expect(err).toBeInstanceOf(CollectError)
    expect(err.type).toBe("auth_invalid")
    expect(err.final).toBe(true)
    expect(hits["/never"]).toBe(1)
  })
})
