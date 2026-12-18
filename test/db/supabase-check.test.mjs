// check:supabase의 판정(scripts/db/supabase.mjs)을 로컬 PostgreSQL 고객사 DB 둘로 돌린다(판정 표 D14의 앞 단계).
// 풀러 꼴(포트 · 옵션)만 로컬에서 볼 수 없어 건너뛴다 — 나머지는 Supabase에서 돌릴 것과 같은 코드
import { describe, expect, inject, it } from "vitest"
import { checkSupabase } from "../../scripts/db/supabase.mjs"
import { readTenants } from "../../lib/db/tenants.mjs"

const env = inject("tenantEnv")

describe("check:supabase 판정(로컬)", () => {
  it("제대로 나눈 두 DB: 실패 0 · 판정 이름이 모두 나옴", async () => {
    const v = await checkSupabase(readTenants(env), { expectPooler: false })
    expect(v.filter((x) => x.ok === false)).toEqual([])
    const names = v.map((x) => x.name.split(" · ")[0])
    for (const n of [
      "설정 꼴",
      "마이그레이션",
      "고객사 표지",
      "격리",
      "한 연결",
      "잠금 끊기",
    ])
      expect(names).toContain(n)
    expect(v.find((x) => x.name.startsWith("잠금 끊기"))?.detail).toMatch(
      /55P03/,
    )
  })

  it("A의 실행 연결에 B의 주소를 넣으면 고객사 표지 · 잠금 끊기가 빨강", async () => {
    const swapped = { ...env, DATABASE_URL_A: env.DATABASE_URL_B }
    const v = await checkSupabase(readTenants(swapped), { expectPooler: false })
    expect(v.filter((x) => x.ok === false).map((x) => x.name)).toEqual([
      "고객사 표지 · 고객사 a · 실행 연결",
      "잠금 끊기 · 고객사 a",
    ])
  })

  it("A의 비밀번호가 틀려도 죽지 않고 A의 판정을 빨강으로 남긴다(08:40 P1000에서 check가 죽은 일)", async () => {
    const bad = (/** @type {string} */ url) => {
      const u = new URL(url)
      u.password = "wrong-password"
      return u.toString()
    }
    const wrong = {
      ...env,
      DATABASE_URL_A: bad(env.DATABASE_URL_A),
      DIRECT_URL_A: bad(env.DIRECT_URL_A),
    }
    const v = await checkSupabase(readTenants(wrong), { expectPooler: false })
    const lock = v.find((x) => x.name === "잠금 끊기 · 고객사 a")
    expect(lock?.ok).toBe(false)
    expect(lock?.detail).toMatch(/^오류 /)
    expect(v.find((x) => x.name === "잠금 끊기 · 고객사 b")?.ok).toBe(true)
  })

  it("풀러 꼴: 6543 · pgbouncer=true · connection_limit=1 · 5432가 아니면 빨강", async () => {
    const t = readTenants(env)
    const v = await checkSupabase(t, { expectPooler: true })
    expect(
      v
        .filter((x) => x.name.startsWith("설정 꼴"))
        .every((x) => x.ok === false),
    ).toBe(true)
  })
})
