// D1 고객사 A의 역할로 B의 DB에 붙지 못함 · D2 마이그레이션이 고객사마다 따로 · D13 표와 고유 제약이 데이터 모델 문서와 같음
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { SEED_ACCOUNTS } from "../../lib/db/seed.mjs"
import { LOCAL_ADMIN_URL } from "../../scripts/db/local.mjs"
import { repoMigrations } from "../../scripts/db/supabase.mjs"

const ROOT = join(import.meta.dirname, "../..")
/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const ADMIN = process.env.DATABASE_URL_TEST || LOCAL_ADMIN_URL

/** @param {string} url @param {string} db */
const withDb = (url, db) => {
  const u = new URL(url)
  u.pathname = `/${db}`
  return u.toString()
}

/** @param {string} url @param {(c: pg.Client) => Promise<any>} fn */
async function q(url, fn) {
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  try {
    return await fn(c)
  } finally {
    await c.end()
  }
}

describe("D1 고객사 DB 나눔", () => {
  it("A의 역할은 A의 DB에 붙음", async () => {
    const r = await q(env.DATABASE_URL_A, (c) =>
      c.query("select current_database() as d"),
    )
    expect(r.rows[0].d).toBe("sss_test_a")
  })

  it("A의 역할로 B의 DB에 붙으면 권한 없음으로 거절", async () => {
    const err = await q(
      withDb(env.DATABASE_URL_A, "sss_test_b"),
      async () => null,
    ).catch((e) => e)
    expect(err).toBeInstanceOf(Error)
    expect(err.code).toBe("42501")
  })

  it("B의 역할로 A의 DB도 마찬가지", async () => {
    const err = await q(
      withDb(env.DATABASE_URL_B, "sss_test_a"),
      async () => null,
    ).catch((e) => e)
    expect(err.code).toBe("42501")
  })
})

describe("D2 마이그레이션은 고객사마다 따로", () => {
  const TMP = "sss_test_b_tmp"
  beforeAll(async () => {
    await q(ADMIN, async (c) => {
      await c.query(`DROP DATABASE IF EXISTS ${TMP} WITH (FORCE)`)
      await c.query(`CREATE DATABASE ${TMP} OWNER sss_test_b_app`)
      await c.query(`REVOKE CONNECT ON DATABASE ${TMP} FROM PUBLIC`)
    })
  })
  afterAll(async () => {
    await q(ADMIN, (c) =>
      c.query(`DROP DATABASE IF EXISTS ${TMP} WITH (FORCE)`),
    )
  })

  it("이미 적용된 A는 0건 · 비어 있는 B는 1건 · 고객사별로 찍힘", () => {
    const tmpB = withDb(env.DIRECT_URL_B, TMP)
    const r = spawnSync(
      process.execPath,
      [join(ROOT, "scripts/db/migrate.mjs")],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          TENANTS: "a,b",
          DIRECT_URL_A: env.DIRECT_URL_A,
          DATABASE_URL_A: env.DATABASE_URL_A,
          DIRECT_URL_B: tmpB,
          DATABASE_URL_B: tmpB,
        },
        encoding: "utf8",
      },
    )
    expect(r.status).toBe(0)
    expect(r.stdout).toContain("고객사 a: 적용 0건")
    // 비어 있는 DB에는 레포의 마이그레이션이 모두 들어간다(수를 박지 않음 — 마이그레이션이 늘어도 그대로)
    expect(r.stdout).toContain(`고객사 b: 적용 ${repoMigrations().length}건`)
    // 주소 · 비밀번호는 찍지 않는다
    expect(r.stdout + r.stderr).not.toContain("postgresql://")
  })

  it("한쪽 DB에 닿지 못하면 그 고객사만 실패로 찍고 종료 1", () => {
    const bad = withDb(env.DIRECT_URL_B, "sss_test_a") // B의 역할로 A의 DB → 권한 없음
    const r = spawnSync(
      process.execPath,
      [join(ROOT, "scripts/db/migrate.mjs")],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          TENANTS: "a,b",
          DIRECT_URL_A: env.DIRECT_URL_A,
          DATABASE_URL_A: env.DATABASE_URL_A,
          DIRECT_URL_B: bad,
          DATABASE_URL_B: bad,
        },
        encoding: "utf8",
      },
    )
    expect(r.status).toBe(1)
    expect(r.stdout).toContain("고객사 a: 적용 0건")
    expect(r.stderr).toMatch(/고객사 b: 실패/)
    expect(r.stdout + r.stderr).not.toContain("postgresql://")
  })
})

describe("D13 표 · 고유 제약이 데이터 모델 문서와 같음", () => {
  it("public 스키마의 표 = data-model.md 「표」 절의 표(mock 스키마 뺌)", async () => {
    const md = readFileSync(join(ROOT, "docs/spec/data-model.md"), "utf8")
    const sec = md.slice(
      md.indexOf("## 표"),
      md.indexOf("## 고유 제약이 막는 중복"),
    )
    const fromDoc = new Set(
      [...sec.matchAll(/^\| `([a-z_]+)`/gm)].map((m) => m[1]),
    )
    const r = await q(env.DATABASE_URL_A, (c) =>
      c.query(
        "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name <> '_prisma_migrations'",
      ),
    )
    const fromDb = new Set(r.rows.map((/** @type {any} */ x) => x.table_name))
    expect([...fromDb].sort()).toEqual([...fromDoc].sort())
  })

  it("문서의 고유 제약이 모두 있음", async () => {
    const r = await q(env.DATABASE_URL_A, (c) =>
      c.query(
        "select tablename, indexdef from pg_indexes where schemaname = 'public'",
      ),
    )
    /** @type {string[]} */
    const defs = r.rows.map((/** @type {any} */ x) =>
      x.indexdef.replace(/"/g, ""),
    )
    const want = [
      /UNIQUE INDEX .* ON public\.session .*\(token_hash\)/,
      /UNIQUE INDEX .* ON public\.source_account .*\(brand_id, source_code\)/,
      /UNIQUE INDEX .* ON public\.trigger_log .*\(request_id\)/,
      /UNIQUE INDEX .* ON public\.collect_job .*\(dedupe_key\)/,
      /UNIQUE INDEX collect_job_one_active_manual ON public\.collect_job .*\(account_id\) WHERE/,
      /UNIQUE INDEX .* ON public\.raw_record .*\(account_id, external_id, content_hash\)/,
      /UNIQUE INDEX .* ON public\.current_version .*\(account_id, external_id\)/,
      /UNIQUE INDEX .* ON public\.version_conflict .*\(current_raw_id, incoming_raw_id\)/,
      /UNIQUE INDEX .* ON public\.daily_total .*\(account_id, business_day\)/,
    ]
    for (const re of want)
      expect(
        defs.some((d) => re.test(d)),
        String(re),
      ).toBe(true)
  })

  it("돌고 있는 지금 수집은 계정마다 하나(부분 고유 인덱스가 실제로 막음)", async () => {
    await q(env.DATABASE_URL_A, async (c) => {
      const acc = (await c.query("select id from source_account limit 1"))
        .rows[0].id
      const ins = (/** @type {string} */ key) =>
        c.query(
          "insert into collect_job (account_id, kind, dedupe_key, window_from, window_to) values ($1, 'manual', $2, now(), now())",
          [acc, key],
        )
      await ins("manual:t1")
      const err = await ins("manual:t2").catch((e) => e)
      expect(err.code).toBe("23505")
      // 끝난 작업은 막지 않는다
      await c.query(
        "update collect_job set status = 'done' where dedupe_key = 'manual:t1'",
      )
      await ins("manual:t3")
      await c.query("delete from collect_job where dedupe_key like 'manual:t%'")
    })
  })

  it("시드: 계정 · 연결 정보 21(판매 · 광고 12 · 정산서 8 · 은행 1) · 담당자는 자기 고객사 것만", async () => {
    const a = await q(env.DATABASE_URL_A, async (c) => ({
      acc: (await c.query("select count(*)::int n from source_account")).rows[0]
        .n,
      cred: (await c.query("select count(*)::int n from source_credential"))
        .rows[0].n,
      ops: (
        await c.query(
          "select id, role::text, kind::text, removed_at is not null as gone from operator order by id",
        )
      ).rows.map((x) => `${x.id}:${x.role}:${x.kind}${x.gone ? ":뺌" : ""}`),
    }))
    expect(SEED_ACCOUNTS).toBe(21)
    // 고객사마다 체험 계정 둘(관리자 · 조회자 — REQ-47) + 저절로 멈춤 기록의 담당자 system(이주가 넣음 · 뺀 멤버 꼴)
    expect(a).toEqual({
      acc: SEED_ACCOUNTS,
      cred: SEED_ACCOUNTS,
      ops: [
        "demo-a:admin:demo",
        "demo-a-viewer:viewer:demo",
        "system:viewer:system:뺌",
      ],
    })
    const b = await q(env.DATABASE_URL_B, (c) =>
      c.query("select id from operator where kind <> 'system' order by id"),
    )
    expect(b.rows.map((/** @type {any} */ x) => x.id)).toEqual([
      "demo-b",
      "demo-b-viewer",
    ])
  })
})
