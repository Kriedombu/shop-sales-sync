// pnpm dev:local이 next dev에 넘기는 환경(재현 R-070) — 새로 받은 레포(.env.local 없음)에서도 「지금 수집」 · 사고 스위치가 돌게
// 모의 서버 주소 · 모의 관리 키가 늘 들어가고, 셸에서 준 값은 덮지 않는다
import { describe, expect, it } from "vitest"
import { devEnv } from "../../scripts/db/local.mjs"

describe("dev:local 환경", () => {
  const db = { TENANTS: "a,b", DATABASE_URL_A: "x", DIRECT_URL_A: "y" }

  it("빈 셸: 앱 출처 · 모의 서버 주소는 같은 앱 · 관리 키는 실행마다 무작위(16자 넘음)", () => {
    const a = devEnv({}, db, "3000")
    const b = devEnv({}, db, "3000")
    expect(a.APP_ORIGIN).toBe("http://localhost:3000")
    expect(a.MOCK_BASE_URL).toBe("http://localhost:3000")
    expect(String(a.MOCK_ADMIN_KEY).length).toBeGreaterThan(16)
    expect(a.MOCK_ADMIN_KEY).not.toBe(b.MOCK_ADMIN_KEY)
    expect(a.TENANTS).toBe("a,b")
    expect(a).not.toHaveProperty("CRON_SECRET")
  })

  it("셸에서 준 모의 서버 주소 · 관리 키는 그대로", () => {
    const e = devEnv(
      { MOCK_BASE_URL: "http://127.0.0.1:9", MOCK_ADMIN_KEY: "k".repeat(20) },
      db,
      "3001",
    )
    expect(e.MOCK_BASE_URL).toBe("http://127.0.0.1:9")
    expect(e.MOCK_ADMIN_KEY).toBe("k".repeat(20))
    expect(e.APP_ORIGIN).toBe("http://localhost:3001")
  })
})
