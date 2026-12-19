// 먼저 순서 7 판정 표 S(비용 · 목표 · 멤버 · 초대 · 지표 칸 — plan a7-plan.md) · T-50 · T-56 · T-63 · T-79의 DB 몫
// 쓰기 층(lib/settings/write.ts · lib/auth/invite.ts)을 실제 PostgreSQL에 부른다. 역할 거절은 공용 문지기(e2e D12)가 본다
// - 바꾸면 사람 행동 기록 한 줄 · 거절은 변경 0건 · 기록 0건
// - 마지막 관리자(E28) 경합은 다른 연결이 행을 쥔 채 막힌 것을 pg_blocking_pids로 확인한다(고정 시간 기다림 없음)
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import { acceptInvite, readInvite } from "../../lib/auth/invite"
import { loadSession } from "../../lib/auth/session-core"
import { DEFAULT_TILES } from "../../lib/settings/rules"
import {
  inviteMember,
  listCosts,
  listInvites,
  listMembers,
  listTargets,
  readTiles,
  removeMember,
  renewInvite,
  revokeInvite,
  saveTiles,
  setCost,
  setCosts,
  setMemberRole,
  setTarget,
  setTargets,
} from "../../lib/settings/write"
import { newDb, pgConnect, q, resetSettings, until } from "../collect-kit.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const URL_B = env.DATABASE_URL_B
const db = newDb(URL_A, "sss-s-main")
/** @type {import("@prisma/client").PrismaClient[]} */
const extra = []
const admin = { db, operatorId: "demo-a", tenant: "a" }

beforeAll(() => {
  // 초대 받기 · 세션 읽기는 고객사 표(TENANTS · DATABASE_URL_*)로 DB를 고른다
  Object.assign(process.env, env)
})
afterAll(async () => {
  await resetSettings(URL_A)
  await resetSettings(URL_B)
  await db.$disconnect()
  for (const d of extra) await d.$disconnect()
})
beforeEach(async () => {
  await resetSettings(URL_A)
  await resetSettings(URL_B)
})

/** 행동 기록 · 설정 표의 줄 수 */
async function counts(url = URL_A) {
  return (
    await q(
      url,
      `select (select count(*)::int from operator_action) actions, (select count(*)::int from cost_rate) costs,
        (select count(*)::int from sales_target) targets, (select count(*)::int from invite) invites,
        (select count(*)::int from operator) operators, (select count(*)::int from session) sessions,
        (select string_agg(id || ':' || role || ':' || (removed_at is not null), ',' order by id) from operator) ops`,
    )
  )[0]
}

/** 초대해서 받은 멤버 하나 @param {string} name @param {"admin" | "viewer"} role */
async function member(name, role) {
  const r = await inviteMember(admin, `t-inv-${name}`, { name, role })
  if (!r.ok) throw new Error("초대 실패")
  const value = r.data.url.split("/invite/")[1]
  const got = await acceptInvite(value)
  if (!got) throw new Error("받기 실패")
  return got
}

describe("비용(SC-7 · T-50 · E30)", () => {
  it("넣기 · 같은 (종류, 대상, 적용 시작일)은 고침 · 다른 날은 새 줄 · 바꿀 때마다 기록", async () => {
    const one = await setCost(admin, "t1", {
      kind: "fee_rate",
      target: "mall-p",
      value: 10.5,
      effectiveFrom: "2026-12-01",
    })
    expect(one.ok).toBe(true)
    const again = await setCost(admin, "t2", {
      kind: "fee_rate",
      target: "mall-p",
      value: 11,
      effectiveFrom: "2026-12-01",
    })
    expect(again).toEqual(one.ok ? { ok: true, data: one.data } : null)
    await setCost(admin, "t3", {
      kind: "cogs_rate",
      target: "b1",
      value: 40,
      effectiveFrom: "2026-12-10",
    })
    await setCost(admin, "t4", {
      kind: "shipping_won",
      target: "b1",
      value: 3000,
      effectiveFrom: "2026-12-10",
    })
    const rows = await listCosts(db)
    expect(
      rows.map((r) => [r.kind, r.target, r.value, r.effectiveFrom]),
    ).toEqual([
      ["fee_rate", "mall-p", "11.0000", "2026-12-01"],
      ["cogs_rate", "b1", "40.0000", "2026-12-10"],
      ["shipping_won", "b1", "3000.0000", "2026-12-10"],
    ]) // 종류는 열거 차례(수수료율 · 원가율 · 배송비)
    const log = await q(
      URL_A,
      "select operator_id, request_id, kind, detail from operator_action order by id",
    )
    expect(log.map((l) => [l.operator_id, l.request_id, l.kind])).toEqual([
      ["demo-a", "t1", "cost.set"],
      ["demo-a", "t2", "cost.set"],
      ["demo-a", "t3", "cost.set"],
      ["demo-a", "t4", "cost.set"],
    ])
    expect(log[1].detail).toEqual({
      kind: "fee_rate",
      target: "mall-p",
      value: 11,
      effectiveFrom: "2026-12-01",
    })
  })

  it("틀린 입력 · 모르는 대상 · 종류에 맞지 않는 대상 → INVALID · 변경 0건 · 기록 0건", async () => {
    const before = await counts()
    for (const input of [
      {
        kind: "fee_rate",
        target: "mall-x",
        value: 10,
        effectiveFrom: "2026-12-01",
      },
      {
        kind: "fee_rate",
        target: "ad-g",
        value: 10,
        effectiveFrom: "2026-12-01",
      },
      {
        kind: "fee_rate",
        target: "b1",
        value: 10,
        effectiveFrom: "2026-12-01",
      },
      {
        kind: "cogs_rate",
        target: "mall-p",
        value: 10,
        effectiveFrom: "2026-12-01",
      },
      {
        kind: "cogs_rate",
        target: "b9",
        value: 10,
        effectiveFrom: "2026-12-01",
      },
      {
        kind: "fee_rate",
        target: "mall-p",
        value: 100,
        effectiveFrom: "2026-12-01",
      },
      {
        kind: "shipping_won",
        target: "b1",
        value: 1_000_001,
        effectiveFrom: "2026-12-01",
      },
      {
        kind: "shipping_won",
        target: "b1",
        value: 3000,
        effectiveFrom: "2026-02-31",
      },
      { kind: "other", target: "b1", value: 1, effectiveFrom: "2026-12-01" },
    ]) {
      const r = await setCost(admin, "bad", input)
      expect(r.ok, JSON.stringify(input)).toBe(false)
      if (!r.ok) expect(r.code).toBe("INVALID")
    }
    expect(await counts()).toEqual(before)
  })
})

describe("목표(SC-7 · T-63 · E30)", () => {
  it("넣기 · 고치기 · null이면 지움 · 기록", async () => {
    const base = { brand: "b1", month: "2026-12", metric: "sales" }
    expect(
      (await setTarget(admin, "g1", { ...base, value: 50_000_000 })).ok,
    ).toBe(true)
    expect(
      (await setTarget(admin, "g2", { ...base, value: 60_000_000 })).ok,
    ).toBe(true)
    expect(
      (
        await setTarget(admin, "g3", {
          brand: "b2",
          month: "2026-12",
          metric: "roas",
          value: 3.25,
        })
      ).ok,
    ).toBe(true)
    expect(await listTargets(db, "2026-12-01", 1)).toEqual([
      { brand: "b1", month: "2026-12", metric: "sales", value: "60000000.00" },
      { brand: "b2", month: "2026-12", metric: "roas", value: "3.25" },
    ])
    expect((await setTarget(admin, "g4", { ...base, value: null })).ok).toBe(
      true,
    )
    expect(await listTargets(db, "2026-12-01", 1)).toHaveLength(1)
    expect((await counts()).actions).toBe(4)
  })

  it("틀린 달 · 0 이하 · 모르는 브랜드 · 광고 대비 매출 소수 셋째 자리 → INVALID · 0건", async () => {
    const before = await counts()
    for (const input of [
      { brand: "b1", month: "2026-13", metric: "sales", value: 1 },
      { brand: "b1", month: "2026-12", metric: "sales", value: 0 },
      { brand: "b1", month: "2026-12", metric: "sales", value: 1.5 },
      { brand: "b9", month: "2026-12", metric: "sales", value: 1 },
      { brand: "b1", month: "2026-12", metric: "roas", value: 3.255 },
      { brand: "b1", month: "2026-12", metric: "profit", value: 1 },
    ]) {
      const r = await setTarget(admin, "bad", input)
      expect(r.ok, JSON.stringify(input)).toBe(false)
    }
    expect(await counts()).toEqual(before)
  })
})

describe("초대 · 받기(SC-9 · T-79 · E27)", () => {
  it("초대 → 링크 받기 → 담당자(초대 · 역할) · 세션 · 같은 링크는 두 번 못 씀", async () => {
    const r = await inviteMember(admin, "i1", {
      name: "  새 담당자  ",
      role: "viewer",
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.url).toMatch(/\/invite\/a\.[A-Za-z0-9_-]{43}$/)
    const value = r.data.url.split("/invite/")[1]
    // 토큰은 DB · 기록에 남지 않음(해시만)
    const raw =
      JSON.stringify(await q(URL_A, "select * from invite")) +
      JSON.stringify(await q(URL_A, "select detail from operator_action"))
    expect(raw).not.toContain(value.slice(2))
    expect(await readInvite(value)).toEqual({
      tenant: "a",
      name: "새 담당자",
      role: "viewer",
    })
    const got = await acceptInvite(value)
    expect(got?.value.startsWith("a.")).toBe(true)
    const s = await loadSession(got?.value)
    expect(s).toMatchObject({
      tenant: "a",
      role: "viewer",
      operatorName: "새 담당자",
    })
    expect(
      await q(URL_A, "select kind, role from operator where id = $1", [
        got?.operatorId,
      ]),
    ).toEqual([{ kind: "invited", role: "viewer" }])
    const before = await counts()
    expect(await acceptInvite(value)).toBeNull()
    expect(await readInvite(value)).toBeNull()
    expect(await counts()).toEqual(before)
  })

  it("만료 · 없는 토큰 · 고객사 표시만 바꾼 토큰 → null · 멤버 · 세션 0건", async () => {
    const r = await inviteMember(admin, "i2", {
      name: "만료될 사람",
      role: "admin",
    })
    if (!r.ok) throw new Error()
    const value = r.data.url.split("/invite/")[1]
    const before = { a: await counts(URL_A), b: await counts(URL_B) }
    expect(await acceptInvite(`b.${value.slice(2)}`)).toBeNull()
    expect(await acceptInvite(`a.${"x".repeat(43)}`)).toBeNull()
    expect(await acceptInvite("a.short")).toBeNull()
    await q(URL_A, "update invite set expires_at = now() - interval '1 second'")
    expect(await acceptInvite(value)).toBeNull()
    expect({ a: await counts(URL_A), b: await counts(URL_B) }).toEqual(before)
  })

  it("이름 비었음 · 41자 · 모르는 역할 → INVALID · 0건", async () => {
    const before = await counts()
    for (const input of [
      { name: "   ", role: "viewer" },
      { name: "가".repeat(41), role: "viewer" },
      { name: "사람", role: "owner" },
    ])
      expect((await inviteMember(admin, "bad", input)).ok).toBe(false)
    expect(
      (
        await inviteMember(admin, "ok", {
          name: "가".repeat(40),
          role: "viewer",
        })
      ).ok,
    ).toBe(true)
    expect((await counts()).invites).toBe(before.invites + 1)
  })
})

describe("역할 · 빼기(SC-9 · T-79 · E28 · E29)", () => {
  it("체험 계정은 바꾸거나 뺄 수 없음(E29) · 없는 담당자 NOT_FOUND · 변경 0건", async () => {
    const before = await counts()
    expect(
      await setMemberRole(admin, "r", {
        operatorId: "demo-a-viewer",
        role: "admin",
      }),
    ).toMatchObject({
      ok: false,
      code: "CONFLICT",
      reason: "demo_account",
    })
    expect(
      await removeMember(admin, "r", { operatorId: "demo-a" }),
    ).toMatchObject({
      ok: false,
      code: "CONFLICT",
      reason: "demo_account",
    })
    expect(
      await setMemberRole(admin, "r", { operatorId: "nobody", role: "admin" }),
    ).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    })
    // 다른 고객사의 담당자는 내 DB에 없다
    expect(
      await removeMember(admin, "r", { operatorId: "demo-b-viewer" }),
    ).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    })
    expect(await counts()).toEqual(before)
  })

  it("초대 멤버 역할 바꿈 → 다음 요청부터 새 역할 · 빼면 세션 모두 없어짐 · 기록", async () => {
    const m = await member("바뀔 사람", "viewer")
    expect((await loadSession(m.value))?.role).toBe("viewer")
    expect(
      (
        await setMemberRole(admin, "r1", {
          operatorId: m.operatorId,
          role: "admin",
        })
      ).ok,
    ).toBe(true)
    expect((await loadSession(m.value))?.role).toBe("admin")
    expect(
      (await removeMember(admin, "r2", { operatorId: m.operatorId })).ok,
    ).toBe(true)
    expect(await loadSession(m.value)).toBeNull()
    expect(
      await q(
        URL_A,
        "select count(*)::int n from session where operator_id = $1 and revoked_at is null",
        [m.operatorId],
      ),
    ).toEqual([{ n: 0 }])
    // 뺀 멤버는 다시 바꾸거나 뺄 수 없음(없는 것과 같음)
    expect(
      await removeMember(admin, "r3", { operatorId: m.operatorId }),
    ).toMatchObject({
      code: "NOT_FOUND",
    })
    const kinds = await q(
      URL_A,
      "select kind, detail from operator_action where request_id in ('r1', 'r2') order by id",
    )
    expect(kinds).toEqual([
      {
        kind: "member.role",
        detail: { operatorId: m.operatorId, from: "viewer", to: "admin" },
      },
      { kind: "member.remove", detail: { operatorId: m.operatorId } },
    ])
  })

  it("마지막 관리자는 조회자로 바꾸거나 뺄 수 없음(E28)", async () => {
    const m = await member("혼자 남을 관리자", "admin")
    // 체험 관리자를 빼 두어 초대 관리자 하나만 남김(체험 계정은 액션으로 뺄 수 없으므로 SQL로)
    await q(URL_A, "update operator set removed_at = now() where id = 'demo-a'")
    const before = await counts()
    const who = { db, operatorId: m.operatorId, tenant: "a" }
    expect(
      await setMemberRole(who, "l1", {
        operatorId: m.operatorId,
        role: "viewer",
      }),
    ).toMatchObject({
      code: "CONFLICT",
      reason: "last_admin",
    })
    expect(
      await removeMember(who, "l2", { operatorId: m.operatorId }),
    ).toMatchObject({
      code: "CONFLICT",
      reason: "last_admin",
    })
    expect(await counts()).toEqual(before)
  })

  it("두 관리자를 동시에 조회자로 → 한 쪽만 됨(행 잠금 · 관리자 0명 없음)", async () => {
    const x = await member("관리자 X", "admin")
    const y = await member("관리자 Y", "admin")
    await q(URL_A, "update operator set removed_at = now() where id = 'demo-a'")
    const w = newDb(URL_A, "sss-s-w")
    extra.push(w)
    const holder = await pgConnect(URL_A, "sss-s-holder")
    /** @type {Promise<any> | undefined} */
    let second
    try {
      // 한 쪽(X 내리기)이 행을 쥔 채 아직 끝내지 않음
      await holder.query("BEGIN")
      await holder.query(
        "SELECT id FROM operator WHERE removed_at IS NULL AND (id = $1 OR role = 'admin') ORDER BY id FOR UPDATE",
        [x.operatorId],
      )
      second = setMemberRole(
        { db: w, operatorId: y.operatorId, tenant: "a" },
        "c2",
        {
          operatorId: y.operatorId,
          role: "viewer",
        },
      )
      await until(
        async () =>
          (
            await q(
              URL_A,
              `SELECT 1 FROM pg_stat_activity
               WHERE application_name = 'sss-s-w' AND cardinality(pg_blocking_pids(pid)) > 0`,
            )
          ).length > 0,
        { what: "Y 내리기가 잠금에 막힘" },
      )
      await holder.query("UPDATE operator SET role = 'viewer' WHERE id = $1", [
        x.operatorId,
      ])
      await holder.query("COMMIT")
    } finally {
      await holder.end()
    }
    expect(await second).toMatchObject({
      ok: false,
      code: "CONFLICT",
      reason: "last_admin",
    })
    expect(
      await q(
        URL_A,
        "select count(*)::int n from operator where role = 'admin' and removed_at is null",
      ),
    ).toEqual([{ n: 1 }])
  })
})

describe("내 지표 칸(SC-2 · T-56)", () => {
  it("고른 적 없으면 기본 · 저장하면 다시 읽어도 같음 · 다른 담당자에 번지지 않음", async () => {
    expect(await readTiles(admin)).toEqual(DEFAULT_TILES)
    const tiles = [
      { id: "net_profit", pinned: true },
      { id: "sales", pinned: false },
    ]
    const viewer = { db, operatorId: "demo-a-viewer", tenant: "a" }
    expect((await saveTiles(viewer, { tiles })).ok).toBe(true)
    expect(await readTiles(viewer)).toEqual(tiles)
    expect(await readTiles(admin)).toEqual(DEFAULT_TILES)
    expect((await saveTiles(viewer, { tiles: [tiles[0], tiles[0]] })).ok).toBe(
      false,
    )
    expect(
      (await saveTiles(viewer, { tiles: [{ id: "nope", pinned: true }] })).ok,
    ).toBe(false)
    expect(await readTiles(viewer)).toEqual(tiles)
    // 내 설정이라 행동 기록을 남기지 않음
    expect((await counts()).actions).toBe(0)
  })
})

describe("멤버 목록(SC-9)", () => {
  it("관리자 먼저 · 뺀 멤버 빠짐 · 마지막 접속", async () => {
    const m = await member("가 멤버", "viewer")
    const gone = await member("나 멤버", "viewer")
    await removeMember(admin, "x", { operatorId: gone.operatorId })
    const { rows, total } = await listMembers(db)
    expect(total).toBe(3)
    // 관리자 먼저(이름 차례는 DB 정렬 규칙을 따르므로 조회자 둘은 모음으로 봄)
    expect([rows[0].id, rows[0].role]).toEqual(["demo-a", "admin"])
    expect(
      rows
        .slice(1)
        .map((r) => [r.id, r.role, r.kind])
        .sort(),
    ).toEqual(
      [
        ["demo-a-viewer", "viewer", "demo"],
        [m.operatorId, "viewer", "invited"],
      ].sort(),
    )
    expect(rows.find((r) => r.id === m.operatorId)?.lastSeenAt).toBeInstanceOf(
      Date,
    )
  })
})

describe("비용 한꺼번에(SC-7 표 저장 · 엑셀 · CSV 넣기 — W7-2 · D-022)", () => {
  it("여러 줄을 한 트랜잭션에 · 대상은 코드나 이름 · 기록 한 줄", async () => {
    const r = await setCosts(admin, "b1", {
      kind: "fee_rate",
      via: "file",
      rows: [
        { target: "mall-p", value: 10.5, effectiveFrom: "2026-12-01" },
        { target: "모의몰 C", value: 12, effectiveFrom: "2026-12-01" },
      ],
    })
    expect(r).toEqual({ ok: true, data: { count: 2 } })
    expect(
      (await listCosts(db)).map((c) => [c.target, c.value, c.effectiveFrom]),
    ).toEqual([
      ["mall-c", "12.0000", "2026-12-01"],
      ["mall-p", "10.5000", "2026-12-01"],
    ])
    const log = await q(URL_A, "select kind, detail from operator_action")
    expect(log).toEqual([
      {
        kind: "cost.set",
        detail: {
          kind: "fee_rate",
          via: "file",
          rows: [
            { target: "mall-p", value: 10.5, effectiveFrom: "2026-12-01" },
            { target: "mall-c", value: 12, effectiveFrom: "2026-12-01" },
          ],
        },
      },
    ])
  })

  it("한 줄이라도 틀리면 모두 넣지 않음 · 줄 번호와 까닭 · 같은 대상 · 날 두 번은 duplicate", async () => {
    const before = await counts()
    const r = await setCosts(admin, "b2", {
      kind: "cogs_rate",
      via: "file",
      rows: [
        { target: "b1", value: 40, effectiveFrom: "2026-12-01" },
        { target: "브랜드 Z9", value: 40, effectiveFrom: "2026-12-01" },
        { target: "b2", value: 100, effectiveFrom: "2026-12-01" },
        { target: "브랜드 A1", value: 41, effectiveFrom: "2026-12-01" },
      ],
    })
    expect(r).toMatchObject({ ok: false, code: "INVALID" })
    if (r.ok) return
    expect(r.errors).toEqual([
      { row: 1, field: "target", code: "unknown" },
      { row: 2, field: "value", code: "range" },
      { row: 3, field: "target", code: "duplicate" },
    ])
    expect(await counts()).toEqual(before)
  })

  it("줄 0개 · 501줄 · 모르는 종류 → INVALID · 0건", async () => {
    const before = await counts()
    const row = { target: "b1", value: 3000, effectiveFrom: "2026-12-01" }
    for (const input of [
      { kind: "shipping_won", via: "table", rows: [] },
      {
        kind: "shipping_won",
        via: "table",
        rows: Array.from({ length: 501 }, (_, i) => ({
          ...row,
          effectiveFrom: `2026-${String((i % 12) + 1).padStart(2, "0")}-01`,
        })),
      },
      { kind: "other", via: "table", rows: [row] },
      { kind: "shipping_won", via: "mail", rows: [row] },
    ])
      expect((await setCosts(admin, "b3", input)).ok).toBe(false)
    expect(await counts()).toEqual(before)
  })
})

describe("목표 한꺼번에(SC-7 목표 넣기 양식)", () => {
  it("세 지표를 한 트랜잭션에 · null은 지움 · 기록 한 줄", async () => {
    await setTarget(admin, "g0", {
      brand: "b1",
      month: "2027-01",
      metric: "roas",
      value: 4,
    })
    const r = await setTargets(admin, "g1", {
      brand: "b1",
      month: "2027-01",
      values: { sales: 120_000_000, ad_cost: 24_000_000, roas: null },
    })
    expect(r).toEqual({ ok: true, data: { ok: true } })
    expect(
      (await listTargets(db, "2027-01-01", 1))
        .map((t) => [t.metric, Number(t.value)])
        .sort(),
    ).toEqual([
      ["ad_cost", 24_000_000],
      ["sales", 120_000_000],
    ])
    expect(
      await q(
        URL_A,
        "select kind, detail from operator_action where request_id = 'g1'",
      ),
    ).toEqual([
      {
        kind: "target.set",
        detail: {
          brand: "b1",
          month: "2027-01",
          values: { sales: 120000000, ad_cost: 24000000, roas: null },
        },
      },
    ])
  })

  it("한 칸이라도 틀리면 모두 저장하지 않음 · 칸 이름은 지표", async () => {
    const before = await counts()
    const r = await setTargets(admin, "g2", {
      brand: "b1",
      month: "2027-01",
      values: { sales: 1.5, ad_cost: 1000, roas: 3.333 },
    })
    expect(r).toMatchObject({
      ok: false,
      code: "INVALID",
      errors: [
        { field: "sales", code: "range" },
        { field: "roas", code: "range" },
      ],
    })
    expect(
      await setTargets(admin, "g3", {
        brand: "b9",
        month: "2027-13",
        values: { sales: 1 },
      }),
    ).toMatchObject({ ok: false, code: "INVALID" })
    expect(await counts()).toEqual(before)
  })
})

describe("대기 중 초대 · 새 링크 · 거두기(SC-9 · W7 시안 판정 D-023)", () => {
  /** @param {string} name */
  async function invite(name) {
    const r = await inviteMember(admin, `p-${name}`, { name, role: "viewer" })
    if (!r.ok) throw new Error("초대 실패")
    return r.data.url.split("/invite/")[1]
  }

  it("목록은 쓰지 않고 거두지 않은 초대(만료 포함 · 늦게 만든 것부터) · 만든 사람 이름", async () => {
    await invite("첫째")
    await invite("둘째")
    const used = await invite("쓴 사람")
    await acceptInvite(used)
    await q(
      URL_A,
      "update invite set expires_at = now() - interval '1 second' where display_name = '첫째'",
    )
    const rows = await listInvites(db)
    expect(rows.map((r) => [r.name, r.role, r.createdBy, r.expired])).toEqual([
      ["둘째", "viewer", "고객사 A 운영 담당자", false],
      ["첫째", "viewer", "고객사 A 운영 담당자", true],
    ])
  })

  it("새 링크 → 앞 링크는 못 씀 · 새 링크로 들어옴 · 만료 7일 다시 · 기록에 토큰 없음", async () => {
    const old = await invite("다시 받을 사람")
    const [row] = await listInvites(db)
    const now = new Date()
    const r = await renewInvite(admin, "n1", { inviteId: row.id }, now)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const fresh = r.data.url.split("/invite/")[1]
    expect(fresh).not.toBe(old)
    expect(r.data.expiresAt).toBe(
      new Date(now.getTime() + 7 * 86_400_000).toISOString(),
    )
    expect(await readInvite(old)).toBeNull()
    expect(await acceptInvite(old)).toBeNull()
    expect(
      JSON.stringify(await q(URL_A, "select detail from operator_action")),
    ).not.toContain(fresh.slice(2))
    expect(
      await q(
        URL_A,
        "select kind, detail from operator_action where request_id = 'n1'",
      ),
    ).toEqual([
      {
        kind: "member.invite.renew",
        detail: { inviteId: row.id, expiresAt: r.data.expiresAt },
      },
    ])
    expect((await acceptInvite(fresh))?.value.startsWith("a.")).toBe(true)
  })

  it("거두기 → 링크로 못 들어옴 · 목록에서 빠짐 · 다시 거두기 · 새 링크는 NOT_FOUND", async () => {
    const value = await invite("거둘 사람")
    const [row] = await listInvites(db)
    expect(await revokeInvite(admin, "v1", { inviteId: row.id })).toEqual({
      ok: true,
      data: { ok: true },
    })
    expect(await readInvite(value)).toBeNull()
    expect(await acceptInvite(value)).toBeNull()
    expect(await listInvites(db)).toEqual([])
    const before = await counts()
    expect(await revokeInvite(admin, "v2", { inviteId: row.id })).toMatchObject(
      { ok: false, code: "NOT_FOUND" },
    )
    expect(await renewInvite(admin, "v3", { inviteId: row.id })).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    })
    expect(await counts()).toEqual(before)
    expect(
      await q(
        URL_A,
        "select kind, detail from operator_action where request_id = 'v1'",
      ),
    ).toEqual([{ kind: "member.invite.revoke", detail: { inviteId: row.id } }])
  })

  it("쓴 초대 · 없는 id · 꼴이 틀린 id · 다른 고객사 초대 → 거절 · 0건", async () => {
    const used = await invite("이미 쓴 사람")
    await acceptInvite(used)
    const usedId = (await q(URL_A, "select id::text from invite"))[0].id
    const dbB = newDb(URL_B, "sss-s-b")
    extra.push(dbB)
    const other = await inviteMember(
      { db: dbB, operatorId: "demo-b", tenant: "b" },
      "o",
      { name: "B 사람", role: "viewer" },
    )
    if (!other.ok) throw new Error()
    const otherId = (await q(URL_B, "select id::text from invite"))[0].id
    const before = { a: await counts(URL_A), b: await counts(URL_B) }
    for (const inviteId of [
      usedId,
      otherId,
      "00000000-0000-0000-0000-000000000000",
    ]) {
      expect((await revokeInvite(admin, "x", { inviteId })).ok).toBe(false)
      expect((await renewInvite(admin, "x", { inviteId })).ok).toBe(false)
    }
    for (const inviteId of ["", "nope", 7])
      expect(await revokeInvite(admin, "x", { inviteId })).toMatchObject({
        code: "INVALID",
      })
    expect({ a: await counts(URL_A), b: await counts(URL_B) }).toEqual(before)
  })
})

describe("멤버 목록 거르기 · 쪽(SC-9 많음)", () => {
  it("이름 검색 · 역할 · 20줄씩", async () => {
    for (let i = 0; i < 21; i++)
      await member(`검색 멤버 ${String(i).padStart(2, "0")}`, "viewer")
    const all = await listMembers(db, 1, { q: "검색 멤버" })
    expect([all.rows.length, all.total]).toEqual([20, 21])
    expect((await listMembers(db, 2, { q: "검색 멤버" })).rows.length).toBe(1)
    expect(
      (await listMembers(db, 1, { role: "admin" })).rows.map((r) => r.id),
    ).toEqual(["demo-a"])
    expect((await listMembers(db, 1, { q: "멤버 07" })).total).toBe(1)
    // LIKE 특수 글자는 글자 그대로
    expect((await listMembers(db, 1, { q: "%" })).total).toBe(0)
  })
})
