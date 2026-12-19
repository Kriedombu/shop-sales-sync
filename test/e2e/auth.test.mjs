// 먼저 순서 3 판정 표 D5-D11 · 시험 T-24 · T-25 · T-26 · T-27 · T-23 일부 — 실제 서버 요청으로
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { addDays, kstDay } from "../../lib/collect/time.mjs"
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
  // D14가 연결 액션(시험 연결 · 비밀 다시 만들기)을 부르므로 모의 서버 설정을 준다(관리 키는 이 실행에서만 쓰는 난수)
  srv = await startServer({
    port: 3102,
    tenantEnv: env,
    extraEnv: {
      MOCK_BASE_URL: "http://127.0.0.1:3102",
      MOCK_ADMIN_KEY: crypto.randomUUID(),
    },
  })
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

/** Server Action을 직접 부른다 @param {{ id: string, page: string }} a @param {string} [cookie] @param {unknown[]} [args] */
async function callAction(a, cookie, args = []) {
  const r = await fetch(`${base}${a.page}`, {
    method: "POST",
    headers: {
      Origin: base,
      "Next-Action": a.id,
      "Content-Type": "text/plain;charset=UTF-8",
      ...(cookie ? { Cookie: `__Host-sid=${cookie}` } : {}),
    },
    body: JSON.stringify(args),
  })
  return r.text()
}

/**
 * 두 고객사 DB의 모든 표(public · mock) 지문 — 거절 뒤 변경 0건 확인용. 세션 표와 로그인이 바꾸는 칸(last_seen_at)만 뺀다.
 * 표를 손으로 고르면 새 표(알림 설정 · 읽음 · 연결 멈춤 등)를 빠뜨린다(8-J 훑기에서 드러남) → information_schema에서 모두
 */
async function writeCounts() {
  const one = async (/** @type {string} */ url) => {
    const tables = await q(
      url,
      `SELECT table_schema AS s, table_name AS t FROM information_schema.tables
       WHERE table_schema IN ('public', 'mock') AND table_type = 'BASE TABLE'
         AND table_name NOT IN ('session', '_prisma_migrations') ORDER BY 1, 2`,
    )
    expect(tables.length).toBeGreaterThan(10)
    const parts = tables.map(
      (x) =>
        `(SELECT '${x.s}.${x.t}:' || count(*) || ':' || coalesce(md5(string_agg((to_jsonb(r) - 'last_seen_at')::text, ',' ORDER BY (to_jsonb(r) - 'last_seen_at')::text)), '') FROM "${x.s}"."${x.t}" r)`,
    )
    return (await q(url, `SELECT ${parts.join(" || ' ' || ")} AS fp`))[0].fp
  }
  return { a: await one(env.DATABASE_URL_A), b: await one(env.DATABASE_URL_B) }
}

describe("D10 모든 Server Action을 세션 없이 직접 부름 (T-24)", () => {
  it("빌드의 Server Action 목록 전체가 거절 · 변경 0건", async () => {
    const actions = buildActions()
    console.log(`Server Action ${actions.length}개`)
    // manifest가 없으면 액션 0개로 빈 통과 — 내보낸 액션 수 이상이어야 함
    expect(actions.length).toBeGreaterThanOrEqual(serverActionExports().length)
    const before = await counts()
    const all = await writeCounts()
    for (const a of actions)
      expect(await callAction(a), `액션 ${a.name}`).toContain("UNAUTHENTICATED")
    expect(await counts()).toEqual(before)
    expect(await writeCounts()).toEqual(all)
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

describe("D14 고객사 A 세션으로 B의 ID를 넣어 바꾸는 액션을 부름 (T-23 HTTP · REQ-11 · REQ-12)", () => {
  /** B DB에 만든 줄(이 describe에서만 쓰고 지움) */
  const made = {
    trigger: "",
    failed: "",
    queued: "",
    invite: "",
    operator: "",
    api: "",
    file: "",
  }
  const created = { file: false }
  beforeAll(async () => {
    const B = env.DATABASE_URL_B
    const acc = async (/** @type {string} */ transport) =>
      (
        await q(
          B,
          "SELECT a.id::text FROM source_account a JOIN source s ON s.code = a.source_code WHERE s.transport = $1::source_transport ORDER BY a.id LIMIT 1",
          [transport],
        )
      )[0]?.id ?? ""
    made.api = await acc("api")
    const tag = crypto.randomUUID()
    // 파일 곳 계정은 시드에 없음(연결 추가로 생김) → B에 하나 만든다
    made.file = (
      await q(
        B,
        `INSERT INTO source_account (brand_id, source_code, display_name)
         SELECT id, 'file-sales', 'D14 파일' FROM brand ORDER BY id LIMIT 1
         ON CONFLICT (brand_id, source_code) DO NOTHING RETURNING id::text`,
      )
    )[0]?.id
    created.file = Boolean(made.file)
    made.file ||= await acc("file")
    made.trigger = (
      await q(
        B,
        "INSERT INTO trigger_log (request_id, kind, operator_id, enqueued) VALUES ($1, 'manual', 'demo-b', 2) RETURNING id::text",
        [`d14-${tag}`],
      )
    )[0].id
    const job = async (/** @type {string} */ status, /** @type {string} */ k) =>
      (
        await q(
          B,
          `INSERT INTO collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to, status, last_error_type)
           VALUES ($1::uuid, $2::uuid, 'recollect', $3, now() - interval '2 days', now() - interval '1 day', $4::job_status,
             CASE WHEN $4 = 'failed_final' THEN 'auth_invalid' END) RETURNING id::text`,
          [made.api, made.trigger, `d14:${tag}:${k}`, status],
        )
      )[0].id
    made.failed = await job("failed_final", "f")
    made.queued = await job("queued", "q")
    made.invite = (
      await q(
        B,
        `INSERT INTO invite (token_hash, display_name, role, created_by, expires_at)
         VALUES ($1, 'B 초대', 'viewer', 'demo-b', now() + interval '7 days') RETURNING id::text`,
        [createHash("sha256").update(tag).digest()],
      )
    )[0].id
    made.operator = `d14-${tag.slice(0, 8)}`
    await q(
      B,
      "INSERT INTO operator (id, display_name, role, kind) VALUES ($1, 'B 멤버', 'viewer', 'invited')",
      [made.operator],
    )
    for (const [k, v] of Object.entries(made)) expect(v, k).toBeTruthy()
  })
  afterAll(async () => {
    const B = env.DATABASE_URL_B
    await q(B, "DELETE FROM collect_job WHERE trigger_id = $1::uuid", [
      made.trigger,
    ])
    await q(B, "DELETE FROM trigger_log WHERE id = $1::uuid", [made.trigger])
    await q(B, "DELETE FROM invite WHERE id = $1::uuid", [made.invite])
    await q(B, "DELETE FROM operator WHERE id = $1", [made.operator])
    if (created.file)
      await q(B, "DELETE FROM source_account WHERE id = $1::uuid", [made.file])
  })

  it("ID를 받는 바꾸는 액션은 모두 NOT_FOUND · 두 고객사 DB 변경 0건", async () => {
    const cookie = (await login(base, "demo-a")).cookie?.value
    expect(cookie?.startsWith("a.")).toBe(true)
    const cred = { clientId: "d14-client", secret: "d14-secret" }
    /** 액션 이름 → B의 ID를 넣은 인자 — 파일 올리기 둘(FormData)은 DB 시험 test/db/connections.test.mjs가 봄 */
    const calls = {
      rerun: { jobId: made.failed },
      ack: { jobId: made.failed },
      cancelRun: { triggerId: made.trigger },
      pause: { accountId: made.api },
      resume: { accountId: made.api },
      saveThreshold: { accountId: made.api, threshold: 3 },
      testConn: { accountId: made.api, ...cred },
      reconnect: { accountId: made.api, ...cred },
      newSecret: { accountId: made.api },
      addRows: {
        accountId: made.file,
        rows: [{ date: "2026-12-01", key: "d14", amount: 1000 }],
      },
      renewInvite: { inviteId: made.invite },
      revokeInvite: { inviteId: made.invite },
      setMemberRole: { operatorId: made.operator, role: "admin" },
      removeMember: { operatorId: made.operator },
    }
    const byName = new Map(buildActions().map((a) => [a.name, a]))
    const before = await writeCounts()
    for (const [name, input] of Object.entries(calls)) {
      const a = byName.get(name)
      if (!a) throw new Error(`빌드에 액션 없음: ${name}`)
      expect(await callAction(a, cookie, [input]), name).toContain("NOT_FOUND")
    }
    expect(await writeCounts()).toEqual(before)
    // 같은 액션에 A 자기 ID를 넣으면 NOT_FOUND가 아님(위 거절이 「모든 ID 거절」이 아니라는 대조)
    const own = (
      await q(
        env.DATABASE_URL_A,
        "SELECT a.id::text FROM source_account a JOIN source s ON s.code = a.source_code WHERE s.transport = 'api' ORDER BY a.id LIMIT 1",
      )
    )[0].id
    const t = await callAction(
      /** @type {{ id: string, page: string }} */ (byName.get("testConn")),
      cookie,
      [{ accountId: own, ...cred }],
    )
    expect(t).not.toContain("NOT_FOUND")
  })
})

describe("D15 기간 다시 수집 입력 검증을 Server Action으로 직접 (T-40 · E21)", () => {
  it("시작 > 끝 · 31일 넘음 · 앞날 · 날짜 꼴 · 모르는 곳 · 파일 곳 · 곳 없음 → 모두 INVALID · 두 고객사 DB 변경 0건", async () => {
    const cookie = (await login(base, "demo-a")).cookie?.value
    const a = buildActions().find((x) => x.name === "recollect")
    if (!a) throw new Error("빌드에 recollect 없음")
    const today = kstDay(Date.now())
    const before = await writeCounts()
    for (const [
      why,
      input,
    ] of /** @type {[string, Record<string, unknown>][]} */ ([
      [
        "시작 > 끝",
        { from: addDays(today, -1), to: addDays(today, -2), sources: "all" },
      ],
      [
        "32일",
        { from: addDays(today, -32), to: addDays(today, -1), sources: "all" },
      ],
      [
        "앞날",
        { from: addDays(today, -1), to: addDays(today, 1), sources: "all" },
      ],
      ["꼴", { from: "2026-13-01", to: addDays(today, -1), sources: "all" }],
      [
        "모르는 곳",
        {
          from: addDays(today, -2),
          to: addDays(today, -1),
          sources: ["mall-z"],
        },
      ],
      [
        "파일 곳",
        {
          from: addDays(today, -2),
          to: addDays(today, -1),
          sources: ["file-sales"],
        },
      ],
      ["곳 없음", { from: addDays(today, -2), to: addDays(today, -1) }],
    ]))
      expect(await callAction(a, cookie, [input]), why).toContain("INVALID")
    expect(await writeCounts()).toEqual(before)
  })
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
