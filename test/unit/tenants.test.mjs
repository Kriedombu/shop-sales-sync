// D3 고객사 환경 변수가 빠지면 멈춤(이름만 알리고 값은 안 찍음) · D4 고객사마다 PrismaClient 하나
import { afterEach, describe, expect, it } from "vitest"
import {
  clientCount,
  disconnectAll,
  prismaFor,
  readTenants,
  TenantConfigError,
} from "../../lib/db/tenants.mjs"

const SECRET = "zz" + "secretvalue"
const full = {
  TENANTS: "a,b",
  DATABASE_URL_A: `postgresql://u:${SECRET}@127.0.0.1:1/a`,
  DIRECT_URL_A: `postgresql://u:${SECRET}@127.0.0.1:1/a`,
  DATABASE_URL_B: `postgresql://u:${SECRET}@127.0.0.1:1/b`,
  DIRECT_URL_B: `postgresql://u:${SECRET}@127.0.0.1:1/b`,
}

afterEach(async () => {
  await disconnectAll()
})

describe("고객사 설정", () => {
  it("모두 있으면 고객사 둘을 돌려줌", () => {
    expect(readTenants(full).map((t) => t.id)).toEqual(["a", "b"])
  })

  it("D3 하나가 빠지면 그 이름만 알리고 값은 담지 않음", () => {
    const { DIRECT_URL_B: _drop, ...env } = full
    void _drop
    let err
    try {
      readTenants(env)
    } catch (e) {
      err = e
    }
    expect(err).toBeInstanceOf(TenantConfigError)
    const msg = /** @type {Error} */ (err).message
    expect(msg).toContain("DIRECT_URL_B")
    expect(msg).not.toContain(SECRET)
  })

  it("D3 TENANTS가 비거나 꼴이 틀리면 멈춤", () => {
    expect(() => readTenants({})).toThrow(TenantConfigError)
    expect(() => readTenants({ ...full, TENANTS: "a,A-b" })).toThrow(
      /고객사 이름 꼴/,
    )
    expect(() => readTenants({ ...full, TENANTS: "a,a" })).toThrow(/두 번/)
  })

  it("D4 같은 고객사는 같은 PrismaClient · 고객사마다 하나", () => {
    const a1 = prismaFor("a", full)
    const a2 = prismaFor("a", full)
    const b1 = prismaFor("b", full)
    expect(a1).toBe(a2)
    expect(b1).not.toBe(a1)
    expect(clientCount()).toBe(2)
  })

  it("모르는 고객사는 거절", () => {
    expect(() => prismaFor("c", full)).toThrow(TenantConfigError)
  })
})
