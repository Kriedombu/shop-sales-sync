// 실제 PostgreSQL 연결 확인(뼈대 단계). 잠금 · 동시성 · 큐 시험은 이 자리에서 실제 PostgreSQL로 돈다
// 주소는 DATABASE_URL_TEST(로컬 Docker · CI 서비스 컨테이너). 없으면 건너뛰지 않고 실패한다
import pg from "pg"
import { describe, expect, it } from "vitest"

describe("PostgreSQL", () => {
  it("DATABASE_URL_TEST로 붙어 판을 읽는다", async () => {
    const url = process.env.DATABASE_URL_TEST
    expect(url, "DATABASE_URL_TEST가 없음").toBeTruthy()
    const client = new pg.Client({ connectionString: url })
    await client.connect()
    try {
      const r = await client.query(
        "select current_setting('server_version_num')::int as v, pg_backend_pid() as pid",
      )
      expect(r.rows[0].v).toBeGreaterThanOrEqual(150000)
      expect(r.rows[0].pid).toBeGreaterThan(0)
    } finally {
      await client.end()
    }
  })
})
