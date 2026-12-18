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
  listMembers,
  listTargets,
  readTiles,
  removeMember,
  saveTiles,
  setCost,
  setMemberRole,
  setTarget,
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
