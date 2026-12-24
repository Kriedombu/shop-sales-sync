// 모의 서버의 겹침 막기를 DB에서 실제로 겹쳐 본다(팩토리 결함 꼴 게이트-38 · 재현 R-336)
// e2e(test/e2e/mock.test.mjs M5 · M19)는 서버 하나에 동시에 보내는데, 서버의 Prisma 클라이언트 하나는 연결 하나로 줄을 세워
// DB에서 겹치지 않는다(R-081) — 잠금을 빼도 초록이다. 여기서는 다른 연결이 잠금을 먼저 쥐고, 클라이언트 둘이 모두 막힌 뒤 푼다
// - 같은 갱신 토큰을 동시에 두 번 → 하나만 새 토큰 · 다른 하나는 거절(mock.token 행 잠금 FOR UPDATE — lib/mock/store.mjs rotateRefresh)
import { afterAll, describe, expect, inject, it } from "vitest"
import { issueToken, rotateRefresh } from "../../lib/mock/store.mjs"
import { sha256 } from "../../lib/mock/util.mjs"
import { newDb, withHeldLock } from "../collect-kit.mjs"

const env = inject("tenantEnv")
const URL_A = env.DATABASE_URL_A
const db = newDb(URL_A, "sss-mock-lock")
const db2 = newDb(URL_A, "sss-mock-lock-2")

afterAll(async () => {
  await db.$disconnect()
  await db2.$disconnect()
})

describe("M5 같은 갱신 토큰을 동시에 두 번(실제로 겹침)", () => {
  it("하나만 새 토큰 · 다른 하나는 null(invalid_grant) · 옛 토큰은 거둠", async () => {
    const { token: refresh } = await issueToken(
      db,
      "ad-g-lock-test",
      "refresh",
      null,
    )
    // 클라이언트를 먼저 붙임 — 첫 연결은 잠금을 쥔 동안 붙지 않았다(R-081 관찰)
    await db.$queryRaw`SELECT 1`
    await db2.$queryRaw`SELECT 1`
    const rs = await withHeldLock(
      URL_A,
      {
        sql: "SELECT 1 FROM mock.token WHERE token_hash = $1 FOR UPDATE",
        params: [sha256(refresh)],
      },
      2,
      () =>
        Promise.all([
          rotateRefresh(db, refresh, 60),
          rotateRefresh(db2, refresh, 60),
        ]),
    )
    expect(rs.filter((r) => r !== null)).toHaveLength(1)
    expect(rs.filter((r) => r === null)).toHaveLength(1)
  })
})
