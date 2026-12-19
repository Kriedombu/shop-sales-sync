// SC-5 사고 스위치 쓰기 층(lib/ops/faults · docs/spec/api.md setFault · clearFaults · 「사고 손잡이」 · REQ-10 · T-43) — 실제 PostgreSQL
// 앱은 모의 서버를 HTTP 관리 주소로만 부른다(M15) — 여기서는 그 HTTP를 모의 서버 라우터(lib/mock/router)에 바로 넘긴다
// - 켜면 그 고객사의 모의 계정에만(다른 고객사 mock.fault 0줄) · 기록 fault.set 한 줄
// - 그 곳에 없는 사고 · 모르는 곳 · 사고는 칸 오류 · 관리 주소를 부르지 않음 · 기록 0건
// - 모두 끄기는 켜진 것만 · 기록 fault.clear 한 줄 · 켜진 것이 없으면 0 · 기록 0건
import { createHash, randomBytes } from "node:crypto"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import { handleMock } from "../../lib/mock/router.mjs"
import {
  clearFaults,
  FaultAdminError,
  readFaults,
  setFault,
} from "../../lib/ops/faults"
import { addFileSource, issueSecret } from "../../lib/ops/sources"
import { accountId, newDb, q } from "../collect-kit.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const URL_B = env.DATABASE_URL_B
const db = newDb(URL_A, "sss-faults")
const admin = { db, operatorId: "demo-a", tenant: "a" }
const KEY = randomBytes(18).toString("hex")
const BASE = "http://mock.test"
let calls = 0
let seq = 0
const rid = () => `faults-r-${++seq}`

/** 관리 주소 HTTP → 모의 서버 라우터(같은 프로세스) */
const io = {
  base: BASE,
  key: KEY,
  fetch: /** @type {typeof fetch} */ (
    async (url, init) => {
      calls++
      const req = new Request(String(url), init)
      const path = new URL(req.url).pathname.split("/").slice(2)
      return handleMock(req, path)
    }
  ),
}
/** 모의 서버에 닿지 못함 */
const down = {
  ...io,
  fetch: /** @type {typeof fetch} */ (
    async () => {
      throw new TypeError("fetch failed")
    }
  ),
}

beforeAll(() => {
  // 모의 서버 라우터는 환경 변수로 고객사 DB · 관리 키를 고른다
  Object.assign(process.env, env, { MOCK_ADMIN_KEY: KEY })
})
afterAll(async () => {
  await clean()
  await db.$disconnect()
})
beforeEach(async () => {
  await clean()
  calls = 0
})

async function clean() {
  await q(
    URL_A,
    "DELETE FROM mock.fault; DELETE FROM operator_action WHERE kind LIKE 'fault.%' OR kind = 'source.secret'",
  )
  await q(URL_B, "DELETE FROM mock.fault")
}

/** 사람 행동 기록(종류 → 줄) */
const actions = async () =>
  q(
    URL_A,
    "SELECT kind, detail FROM operator_action WHERE kind LIKE 'fault.%' ORDER BY id",
  )

describe("사고 스위치(SC-5 · T-43)", () => {
  it("켜기: 30분 뒤 시각 · 그 고객사에만 · 기록 fault.set 한 줄 · 끄면 목록에서 빠짐", async () => {
    const t0 = Date.now()
    const r = await setFault(
      admin,
      rid(),
      { source: "mall-p", fault: "expire_token", on: true },
      io,
    )
    expect(r.ok).toBe(true)
    const until = Date.parse(/** @type {any} */ (r).data.until)
    expect(until - t0).toBeGreaterThan(29 * 60_000)
    expect(until - t0).toBeLessThanOrEqual(30 * 60_000 + 5_000)
    expect(await readFaults("a", io)).toEqual([
      { source: "mall-p", fault: "expire_token", until: expect.any(String) },
    ])
    // 다른 고객사에는 영향 없음(T-43)
    expect(await readFaults("b", io)).toEqual([])
    expect(await q(URL_B, "SELECT count(*)::int AS n FROM mock.fault")).toEqual(
      [{ n: 0 }],
    )
    expect(await actions()).toEqual([
      {
        kind: "fault.set",
        detail: { source: "mall-p", fault: "expire_token", on: true },
      },
    ])

    const off = await setFault(
      admin,
      rid(),
      { source: "mall-p", fault: "expire_token", on: false },
      io,
    )
    expect(off).toEqual({ ok: true, data: { until: null } })
    expect(await readFaults("a", io)).toEqual([])
    expect((await actions()).map((a) => a.kind)).toEqual([
      "fault.set",
      "fault.set",
    ])
  })

  it("그 곳에 없는 사고 · 모르는 곳 · 사고 · on 꼴은 칸 오류 · 관리 주소를 부르지 않음 · 기록 0건", async () => {
    const bad = [
      [
        { source: "mall-c", fault: "expire_token", on: true },
        { field: "fault", code: "unknown" },
        "unsupported",
      ],
      [
        { source: "mall-x", fault: "slow", on: true },
        { field: "source", code: "unknown" },
      ],
      [
        { source: "mall-p", fault: "nope", on: true },
        { field: "fault", code: "unknown" },
      ],
      [
        { source: "mall-p", fault: "slow", on: "yes" },
        { field: "on", code: "format" },
      ],
      [null, { field: "source", code: "unknown" }],
    ]
    for (const [input, err, reason] of bad) {
      const r = await setFault(admin, rid(), input, io)
      expect(r).toMatchObject({ ok: false, code: "INVALID", errors: [err] })
      if (reason) expect(r).toMatchObject({ reason })
    }
    expect(calls).toBe(0)
    expect(await actions()).toEqual([])
    expect(await q(URL_A, "SELECT count(*)::int AS n FROM mock.fault")).toEqual(
      [{ n: 0 }],
    )
  })

  it("모두 끄기: 켜진 것만 끔 · 기록 fault.clear 한 줄 · 다시 누르면 0 · 기록 그대로", async () => {
    for (const [source, fault] of [
      ["mall-p", "expire_token"],
      ["ad-g", "rate_limit"],
    ])
      await setFault(admin, rid(), { source, fault, on: true }, io)
    const r = await clearFaults(admin, rid(), io)
    expect(r).toEqual({ ok: true, data: { cleared: 2 } })
    expect(await readFaults("a", io)).toEqual([])
    const again = await clearFaults(admin, rid(), io)
    expect(again).toEqual({ ok: true, data: { cleared: 0 } })
    const log = await actions()
    expect(log.map((a) => a.kind)).toEqual([
      "fault.set",
      "fault.set",
      "fault.clear",
    ])
    expect(log[2].detail).toEqual({
      cleared: 2,
      faults: expect.arrayContaining([
        "mall-p:expire_token",
        "ad-g:rate_limit",
      ]),
    })
  })

  it("30분이 지난 스위치는 켜진 것으로 치지 않음 · 모두 끄기 0", async () => {
    await setFault(
      admin,
      rid(),
      { source: "mall-o", fault: "slow", on: true },
      io,
    )
    await q(
      URL_A,
      "UPDATE mock.fault SET expires_at = now() - interval '1 second'",
    )
    expect(await readFaults("a", io)).toEqual([])
    expect(await clearFaults(admin, rid(), io)).toEqual({
      ok: true,
      data: { cleared: 0 },
    })
  })

  it("모의 서버에 닿지 못하면 던짐(화면은 「불러오지 못했습니다」) · 기록 0건", async () => {
    await expect(readFaults("a", down)).rejects.toThrow()
    await expect(
      setFault(
        admin,
        rid(),
        { source: "mall-p", fault: "slow", on: true },
        down,
      ),
    ).rejects.toThrow()
    await expect(clearFaults(admin, rid(), down)).rejects.toThrow()
    // 관리 키가 다르면(401) 던짐
    await expect(
      readFaults("a", { ...io, key: "x".repeat(32) }),
    ).rejects.toThrow("401")
    expect(await actions()).toEqual([])
  })
})

describe("비밀 다시 만들기(8-G · J-26)", () => {
  const hashOf = async (/** @type {string} */ url, /** @type {string} */ id) =>
    (
      await q(
        url,
        "SELECT encode(secret_hash, 'hex') AS h, hmac_secret FROM mock.account WHERE client_id = $1",
        [id],
      )
    )[0]
  const sha = (/** @type {string} */ v) =>
    createHash("sha256").update(v).digest("hex")

  it("새 비밀은 모의 계정에만 · 우리 자격 증명은 그대로 · 모의몰 O는 HMAC 비밀도 · 기록에 비밀 없음", async () => {
    for (const source of ["mall-p", "mall-o"]) {
      const id = await accountId(URL_A, "b1", source)
      const [c] = await q(
        URL_A,
        "SELECT client_id, secret FROM source_credential WHERE account_id = $1::uuid",
        [id],
      )
      const before = await hashOf(URL_A, c.client_id)
      try {
        const r = await issueSecret(admin, rid(), { accountId: id }, io)
        if (!r.ok) throw new Error(JSON.stringify(r))
        expect(r.data.clientId).toBe(c.client_id)
        expect(r.data.secret).toMatch(/^[0-9a-f]{48}$/)
        const after = await hashOf(URL_A, c.client_id)
        expect(after.h).toBe(sha(r.data.secret))
        expect(after.hmac_secret).toBe(
          source === "mall-o" ? r.data.secret : null,
        )
        expect(
          await q(
            URL_A,
            "SELECT secret FROM source_credential WHERE account_id = $1::uuid",
            [id],
          ),
        ).toEqual([{ secret: c.secret }])
        const act = await q(
          URL_A,
          "SELECT detail::text AS d FROM operator_action WHERE kind = 'source.secret' AND detail->>'accountId' = $1",
          [id],
        )
        expect(act).toHaveLength(1)
        expect(act[0].d).not.toContain(r.data.secret)
      } finally {
        await q(
          URL_A,
          "UPDATE mock.account SET secret_hash = decode($2, 'hex'), hmac_secret = $3 WHERE client_id = $1",
          [c.client_id, before.h, before.hmac_secret],
        )
      }
    }
  })

  it("파일 곳은 칸 오류 · 없는 ID · 꼴이 틀린 ID는 NOT_FOUND · 관리 주소를 부르지 않고 기록 0건 · 닿지 못하면 FaultAdminError", async () => {
    const f = await addFileSource(admin, rid(), {
      name: "매장",
      kind: "sales",
      brand: "b1",
    })
    if (!f.ok) throw new Error(JSON.stringify(f))
    try {
      expect(
        await issueSecret(admin, rid(), { accountId: f.data.accountId }, io),
      ).toEqual({
        ok: false,
        code: "INVALID",
        errors: [{ field: "accountId", code: "unknown" }],
        reason: "file_source",
      })
      for (const accountId of ["x", "00000000-0000-4000-8000-000000000000"])
        expect(await issueSecret(admin, rid(), { accountId }, io)).toEqual({
          ok: false,
          code: "NOT_FOUND",
        })
      expect(calls).toBe(0)
      const id = await accountId(URL_A, "b1", "mall-p")
      await expect(
        issueSecret(admin, rid(), { accountId: id }, down),
      ).rejects.toThrow()
      await expect(
        issueSecret(
          admin,
          rid(),
          { accountId: id },
          { ...io, key: "x".repeat(20) },
        ),
      ).rejects.toBeInstanceOf(FaultAdminError)
      expect(
        await q(
          URL_A,
          "SELECT count(*)::int AS n FROM operator_action WHERE kind = 'source.secret'",
        ),
      ).toEqual([{ n: 0 }])
    } finally {
      await q(
        URL_A,
        "DELETE FROM source_account WHERE source_code IN ('file-sales', 'file-ad')",
      )
    }
  })

  it("관리 주소는 그 고객사의 클라이언트 ID만 — 다른 고객사 ID는 404", async () => {
    const [b] = await q(
      URL_B,
      "SELECT client_id FROM mock.account ORDER BY client_id LIMIT 1",
    )
    const before = await hashOf(URL_B, b.client_id)
    const r = await io.fetch(`${BASE}/mock/_admin/credentials`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ tenant: "a", clientId: b.client_id }),
    })
    expect(r.status).toBe(404)
    expect(await hashOf(URL_B, b.client_id)).toEqual(before)
  })
})
