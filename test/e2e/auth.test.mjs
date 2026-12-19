// 먼저 순서 3 판정 표 D5-D11 · 시험 T-24 · T-25 · T-26 · T-27 · T-23 일부 — 실제 서버 요청으로
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { VIEWER_ACTIONS } from "../roles-kit.mjs"
import { login, startServer } from "./server.mjs"

const ROOT = join(import.meta.dirname, "../..")
const env = inject("tenantEnv")
/** @type {Awaited<ReturnType<typeof startServer>>} */
let srv
/** @type {string} */
let base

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

/** 두 고객사 DB의 세션 · 작업 수(변경 0건 확인용) */
async function counts() {
  const one = async (/** @type {string} */ url) =>
    (
      await q(
        url,
        "select (select count(*)::int from session) s, (select count(*)::int from session where revoked_at is not null) r, (select count(*)::int from collect_job) j",
      )
    )[0]
  return { a: await one(env.DATABASE_URL_A), b: await one(env.DATABASE_URL_B) }
}

/** @param {string | undefined} cookieValue */
const get = (/** @type {string} */ path, cookieValue) =>
  fetch(`${base}${path}`, {
    redirect: "manual",
    headers: cookieValue ? { Cookie: `__Host-sid=${cookieValue}` } : {},
  })

/** @param {Response} res */
const isLoginRedirect = (res) =>
  [303, 307].includes(res.status) &&
  (res.headers.get("location") ?? "").startsWith("/login")

beforeAll(async () => {
  srv = await startServer({ port: 3102, tenantEnv: env })
  base = srv.base
})
afterAll(() => srv?.stop())

describe("D5 로그인", () => {
  it("로그인할 때마다 새 토큰 · DB에는 해시만 · 쿠키 속성", async () => {
    const one = await login(base, "demo-a")
    const two = await login(base, "demo-a")
    expect(one.res.status).toBe(303)
    expect(one.res.headers.get("location")).toBe("/")
    expect(one.cookie && two.cookie).toBeTruthy()
    const c1 = /** @type {NonNullable<typeof one.cookie>} */ (one.cookie)
    const c2 = /** @type {NonNullable<typeof two.cookie>} */ (two.cookie)
    expect(c1.value).not.toBe(c2.value)
    expect(c1.value.startsWith("a.")).toBe(true)
    const attrs = c1.attrs.map((a) => a.toLowerCase())
    for (const want of [
      "path=/",
      "httponly",
      "secure",
      "samesite=lax",
      "max-age=43200",
    ])
      expect(attrs).toContain(want)
    expect(attrs.some((a) => a.startsWith("domain="))).toBe(false)
    // DB에는 토큰 그대로가 아니라 SHA-256만
    const token = c1.value.slice(2)
    const hash = createHash("sha256").update(token).digest()
    const rows = await q(
      env.DATABASE_URL_A,
      "select token_hash from session where token_hash = $1",
      [hash],
    )
    expect(rows.length).toBe(1)
    const raw = await q(
      env.DATABASE_URL_A,
      "select count(*)::int n from session where encode(token_hash, 'escape') like $1",
      [`%${token}%`],
    )
    expect(raw[0].n).toBe(0)
    // 로그인한 쿠키로 첫 화면이 열림
    const home = await get("/", c2.value)
    expect(home.status).toBe(200)
  })

  it("없는 계정 → 400 · 세션 0건", async () => {
    const before = await counts()
    const r = await login(base, "demo-z")
    expect(r.res.status).toBe(400)
    expect(await counts()).toEqual(before)
  })

  it("돌아갈 주소는 앱 안 경로만", async () => {
    const ok = await login(base, "demo-a", { next: "/collect" })
    expect(ok.res.headers.get("location")).toBe("/collect")
    const bad = await login(base, "demo-a", { next: "//evil.example/x" })
    expect(bad.res.headers.get("location")).toBe("/")
  })
})

describe("D6 · D7 로그아웃 · 만료 (T-26)", () => {
  it("두 세션 중 하나만 로그아웃 → 그 세션만 거절 · 다른 세션은 그대로", async () => {
    const s1 = /** @type {string} */ (
      (await login(base, "demo-a")).cookie?.value
    )
    const s2 = /** @type {string} */ (
      (await login(base, "demo-a")).cookie?.value
    )
    const out = await fetch(`${base}/api/session/logout`, {
      method: "POST",
      redirect: "manual",
      headers: { Origin: base, Cookie: `__Host-sid=${s1}` },
    })
    expect(out.status).toBe(303)
    expect(out.headers.getSetCookie().join()).toMatch(
      /__Host-sid=;.*Max-Age=0/i,
    )
    expect(isLoginRedirect(await get("/", s1))).toBe(true)
    expect((await get("/", s2)).status).toBe(200)
  })

  it("만료된 세션 → 거절", async () => {
    const s = /** @type {string} */ (
      (await login(base, "demo-a")).cookie?.value
    )
    const hash = createHash("sha256").update(s.slice(2)).digest()
    await q(
      env.DATABASE_URL_A,
      "update session set expires_at = now() - interval '1 second' where token_hash = $1",
      [hash],
    )
    expect(isLoginRedirect(await get("/", s))).toBe(true)
  })
})

describe("D8 쿠키의 고객사 표시를 바꿈 (T-23 일부)", () => {
  it("A의 토큰에 B 표시 → 거절(B DB에 해시 없음)", async () => {
    const s = /** @type {string} */ (
      (await login(base, "demo-a")).cookie?.value
    )
    expect((await get("/", s)).status).toBe(200)
    expect(isLoginRedirect(await get("/", `b.${s.slice(2)}`))).toBe(true)
    expect(isLoginRedirect(await get("/", `zz.${s.slice(2)}`))).toBe(true)
  })
})

describe("D9 다른 출처 · Origin 없음 (T-27)", () => {
  it("로그인: Origin 없음 · 다른 출처 → 403 · 세션 0건", async () => {
    const before = await counts()
    for (const headers of /** @type {Record<string, string>[]} */ ([
      {},
      { Origin: "http://evil.example" },
      { Origin: "null" },
    ])) {
      const r = await fetch(`${base}/api/session`, {
        method: "POST",
        redirect: "manual",
        headers: {
          ...headers,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ account: "demo-a" }),
      })
      expect(r.status).toBe(403)
      expect(r.headers.getSetCookie()).toEqual([])
    }
    expect(await counts()).toEqual(before)
  })

  it("로그아웃: Origin 없음 · 다른 출처 → 403 · 세션은 살아 있음", async () => {
    const s = /** @type {string} */ (
      (await login(base, "demo-a")).cookie?.value
    )
    for (const headers of /** @type {Record<string, string>[]} */ ([
      {},
      { Origin: "http://evil.example" },
    ])) {
      const r = await fetch(`${base}/api/session/logout`, {
        method: "POST",
        redirect: "manual",
        headers: { ...headers, Cookie: `__Host-sid=${s}` },
      })
      expect(r.status).toBe(403)
    }
    expect((await get("/", s)).status).toBe(200)
  })
})

/** 빌드의 Server Action 목록: { id, name, page } */
function buildActions() {
  const path = join(ROOT, ".next/server/server-reference-manifest.json")
  const manifest = existsSync(path)
    ? JSON.parse(readFileSync(path, "utf8"))
    : { node: {} }
  return Object.keys(manifest.node ?? {}).map((id) => {
    const worker = Object.keys(manifest.node[id].workers ?? {})[0] ?? "app/page"
    const page =
      worker
        .replace(/^app/, "")
        .replace(/\/\([^)]+\)/g, "") // 경로 묶음 (app)은 주소에 없음
        .replace(/\/page$/, "") || "/"
    return {
      id,
      name: /** @type {string} */ (manifest.node[id].exportedName ?? ""),
      page,
    }
  })
}

/** Server Action을 직접 부른다 @param {{ id: string, page: string }} a @param {string} [cookie] */
async function callAction(a, cookie) {
  const r = await fetch(`${base}${a.page}`, {
    method: "POST",
    headers: {
      Origin: base,
      "Next-Action": a.id,
      "Content-Type": "text/plain;charset=UTF-8",
      ...(cookie ? { Cookie: `__Host-sid=${cookie}` } : {}),
    },
    body: "[]",
  })
  return r.text()
}

/** 설정 · 수집 표의 행 수(조회자 거절 뒤 변경 0건 확인용) */
async function writeCounts() {
  const one = async (/** @type {string} */ url) =>
    (
      await q(
        url,
        "select (select count(*)::int from collect_job) j, (select count(*)::int from trigger_log) t, (select count(*)::int from invite) i, (select count(*)::int from invite where revoked_at is not null) rv, (select string_agg(encode(token_hash, 'hex'), ',' order by id) from invite) ih, (select count(*)::int from operator_pref) p, (select count(*)::int from operator_action) a, (select count(*)::int from cost_rate) c, (select count(*)::int from sales_target) g, (select count(*)::int from operator where removed_at is not null) rm, (select string_agg(id || ':' || role, ',' order by id) from operator) roles",
      )
    )[0]
  return { a: await one(env.DATABASE_URL_A), b: await one(env.DATABASE_URL_B) }
}

describe("D10 모든 Server Action을 세션 없이 직접 부름 (T-24)", () => {
  it("빌드의 Server Action 목록 전체가 거절 · 변경 0건", async () => {
    const actions = buildActions()
    console.log(`Server Action ${actions.length}개`)
    const before = await counts()
    for (const a of actions)
      expect(await callAction(a), `액션 ${a.name}`).toContain("UNAUTHENTICATED")
    expect(await counts()).toEqual(before)
  })
})

/** app 아래 「use server」 파일의 내보낸 액션 이름(설계 · 견본 빼고) */
function serverActionExports() {
  /** @param {string} dir @returns {string[]} */
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = join(dir, e.name)
      if (e.isDirectory())
        return ["design", "layout-preview", "mock"].includes(e.name)
          ? []
          : walk(p)
      return /\.tsx?$/.test(e.name) ? [p] : []
    })
  return walk(join(ROOT, "app"))
    .map((f) => readFileSync(f, "utf8"))
    .filter((src) => /^\s*(\/\/[^\n]*\n|\s)*["']use server["']/.test(src))
    .flatMap((src) =>
      [...src.matchAll(/export\s+(?:const|async\s+function)\s+(\w+)/g)].map(
        (m) => m[1],
      ),
    )
}

describe("D12 빌드 manifest = 「use server」 내보내기(화면이 부르지 않는 액션은 manifest에 없어 D12가 못 봄)", () => {
  it("모든 내보낸 액션이 빌드 manifest에 있음", () => {
    const names = new Set(buildActions().map((a) => a.name))
    const exported = serverActionExports()
    expect(exported.length).toBeGreaterThan(5)
    expect(exported.filter((n) => !names.has(n))).toEqual([])
  })
})

describe("D12 조회자 세션으로 모든 Server Action을 직접 부름 (E26 · 결정 D-021)", () => {
  it("허용 목록(VIEWER_ACTIONS) 밖은 모두 FORBIDDEN · 변경 0건 · 화면 읽기는 됨", async () => {
    const actions = buildActions()
    expect(actions.length).toBeGreaterThan(0)
    for (const [account, prefix] of [
      ["demo-a-viewer", "a."],
      ["demo-b-viewer", "b."],
    ]) {
      const cookie = (await login(base, account)).cookie?.value
      expect(cookie?.startsWith(prefix), account).toBe(true)
      const before = await writeCounts()
      let refused = 0
      for (const a of actions) {
        if (VIEWER_ACTIONS.includes(a.name)) continue
        expect(
          await callAction(a, cookie),
          `${account} 액션 ${a.name}`,
        ).toContain("FORBIDDEN")
        refused++
      }
      expect(refused).toBeGreaterThan(0)
      expect(await writeCounts()).toEqual(before)
      expect((await get("/", cookie)).status).toBe(200)
      expect((await get("/collect", cookie)).status).toBe(200)
    }
  })
  // 관리자 세션으로 부르면 거절되지 않는 것은 collect-routes C25 등(관리자 collectNow 성공)이 본다 —
  // 여기서 부르면 실제 수집이 돌아 이 파일의 다른 변경 0건 확인을 흐린다
})

describe("D13 초대 링크로 들어오기 (E27 · T-79)", () => {
  /** 시험용 초대 한 줄(토큰은 이 실행에서만 쓰는 난수) @param {string} url @param {string} [expires] */
  async function invite(url, expires = "now() + interval '7 days'") {
    const token = Buffer.from(
      crypto.getRandomValues(new Uint8Array(32)),
    ).toString("base64url")
    await q(
      url,
      `insert into invite (token_hash, display_name, role, created_by, expires_at)
       values ($1, '초대 받은 사람', 'viewer', 'demo-a', ${expires})`,
      [createHash("sha256").update(token).digest()],
    )
    return token
  }
  /** @param {string} token @param {Record<string, string>} [h] */
  const accept = (token, h = { Origin: base }) =>
    fetch(`${base}/api/session/invite`, {
      method: "POST",
      redirect: "manual",
      headers: { ...h, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
    })
  const members = async (/** @type {string} */ url) =>
    (
      await q(
        url,
        "select count(*)::int n from operator where kind = 'invited'",
      )
    )[0].n

  it("받으면 303 → / · 쿠키 · 조회자 멤버 · 같은 링크 두 번째는 400 · 멤버 늘지 않음", async () => {
    const token = await invite(env.DATABASE_URL_A)
    const before = await members(env.DATABASE_URL_A)
    const r = await accept(`a.${token}`)
    expect(r.status).toBe(303)
    expect(r.headers.get("location")).toBe("/")
    const cookie = (
      r.headers.getSetCookie().find((c) => c.startsWith("__Host-sid=")) ?? ""
    )
      .split(";")[0]
      .slice("__Host-sid=".length)
    expect(cookie.startsWith("a.")).toBe(true)
    expect((await get("/", cookie)).status).toBe(200)
    expect(await members(env.DATABASE_URL_A)).toBe(before + 1)
    const again = await accept(`a.${token}`)
    expect(again.status).toBe(400)
    expect(await members(env.DATABASE_URL_A)).toBe(before + 1)
  })

  it("만료 · 고객사 표시만 바꿈 · Origin 없음 → 거절 · 멤버 · 세션 0건", async () => {
    const old = await invite(env.DATABASE_URL_A, "now() - interval '1 second'")
    const fresh = await invite(env.DATABASE_URL_A)
    const before = await counts()
    const m = {
      a: await members(env.DATABASE_URL_A),
      b: await members(env.DATABASE_URL_B),
    }
    expect((await accept(`a.${old}`)).status).toBe(400)
    expect((await accept(`b.${fresh}`)).status).toBe(400)
    expect((await accept(`a.${fresh}`, {})).status).toBe(403)
    expect(await counts()).toEqual(before)
    expect({
      a: await members(env.DATABASE_URL_A),
      b: await members(env.DATABASE_URL_B),
    }).toEqual(m)
  })
})

describe("D11 본문의 고객사 값 (T-25)", () => {
  it("demo-a로 로그인하며 tenant=b를 넣어도 세션은 A DB에", async () => {
    const before = await counts()
    const r = await login(base, "demo-a", { tenant: "b", operator: "demo-b" })
    expect(r.cookie?.value.startsWith("a.")).toBe(true)
    const after = await counts()
    expect(after.a.s).toBe(before.a.s + 1)
    expect(after.b).toEqual(before.b)
  })
})
