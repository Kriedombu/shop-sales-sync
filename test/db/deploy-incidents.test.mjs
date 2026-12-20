// 사고 넷의 운영 데이터 검사(scripts/deploy/incidents.mjs) — 검사마다 위반 하나를 트랜잭션 안에 넣어 위반 수가 1 늘고 판정이
// 빨강이 되는지 본다(끝에 되돌림 — 다른 시험의 데이터를 건드리지 않음). 시험 DB에 다른 시험이 남긴 줄이 있어도 앞뒤 차이로 본다
import { createHash, randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { INCIDENT_CHECKS } from "../../scripts/deploy/incidents.mjs"
import { accountId, pgConnect } from "../collect-kit.mjs"

const env = inject("tenantEnv")
/** @type {import("pg").Client} */ let c
let ACC = ""
let VERSION_ACC = ""
const SINCE = new Date(Date.now() - 3600000)

beforeAll(async () => {
  c = await pgConnect(env.DATABASE_URL_A, "sss-deploy-incidents")
  ACC = await accountId(env.DATABASE_URL_A, "b1", "mall-p")
  const v = await c.query(
    `SELECT a.id::text FROM source_account a JOIN source s ON s.code = a.source_code
      WHERE s.revision_mode = 'version' ORDER BY a.id LIMIT 1`,
  )
  VERSION_ACC = v.rows[0]?.id ?? ""
})
afterAll(async () => {
  await c?.end()
})

/** @param {string} id */
const checkOf = (id) => {
  const k = INCIDENT_CHECKS.find((x) => x.id === id)
  if (!k) throw new Error(`검사 없음 ${id}`)
  return k
}
/** @param {string} id */
const measure = async (id) => {
  const k = checkOf(id)
  const { rows } = await c.query(k.sql, k.since ? [SINCE] : [])
  return k.judge(rows)
}
const hash = (/** @type {string} */ s) =>
  createHash("sha256").update(s).digest()
const tag = () => `inj-${randomUUID()}`

/** 원본 한 줄 @param {string} acc @param {string} ext @param {object} body @param {number | null} [revision] */
const raw = async (acc, ext, body, revision = null) =>
  (
    await c.query(
      `INSERT INTO raw_record (account_id, external_id, revision, business_day, amount_won, content_hash, body)
       VALUES ($1::uuid, $2, $3, current_date - 3, 1000, $4, $5::jsonb) RETURNING id::text`,
      [
        acc,
        ext,
        revision,
        hash(`${ext}:${JSON.stringify(body)}:${revision}:${Math.random()}`),
        JSON.stringify(body),
      ],
    )
  ).rows[0].id

/** 작업 한 줄 @param {string} status @param {string | null} err @param {string | null} [trigger] */
const job = async (status, err, trigger = null) =>
  (
    await c.query(
      `INSERT INTO collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to, status, last_error_type)
       VALUES ($1::uuid, $2::uuid, 'cron', $3, now() - interval '2 days', now() - interval '1 day', $4::job_status, $5)
       RETURNING id::text`,
      [ACC, trigger, tag(), status, err],
    )
  ).rows[0].id

/** @type {Record<string, () => Promise<unknown>>} */
const INJECT = {
  "dup-raw": async () => {
    const ext = tag()
    await raw(ACC, ext, { same: true })
    await raw(ACC, ext, { same: true })
  },
  totals: () =>
    c.query(
      `INSERT INTO daily_total (account_id, business_day, amount_won, item_count)
       VALUES ($1::uuid, DATE '1999-01-01', 1, 1)`,
      [ACC],
    ),
  // 같은 금액의 일 집계도 넣어 「묶음 합 = 일 집계」 칸은 맞추고 「묶음 집계 = 지금 판」 칸 하나만 어긋나게
  "group-totals": async () => {
    await c.query(
      `INSERT INTO daily_total (account_id, business_day, amount_won, item_count)
       VALUES ($1::uuid, DATE '1999-01-01', 1, 1)`,
      [ACC],
    )
    await c.query(
      `INSERT INTO daily_group_total (account_id, business_day, group_kind, group_key, group_name, status, amount_won, item_count)
       VALUES ($1::uuid, DATE '1999-01-01', 'product', 'inj', 'inj', 'normal', 1, 1)`,
      [ACC],
    )
  },
  "cron-done": async () => {
    const t = (
      await c.query(
        "INSERT INTO trigger_log (request_id, kind) VALUES ($1, 'cron') RETURNING id::text",
        [tag()],
      )
    ).rows[0].id
    await job("done", null, t)
    await job("retry_wait", "timeout", t)
  },
  gap: async () => {
    const j = await job("done", null)
    await c.query(
      `INSERT INTO job_event (request_id, tenant, job_id, lease_no, type, error_type, attempts)
       VALUES ($1, 'a', $2::uuid, 1, 'possible_gap', 'possible_gap', 1)`,
      [tag(), j],
    )
  },
  "version-rule": async () => {
    const ext = tag()
    await raw(VERSION_ACC, ext, { r: 2 }, 2)
    const low = await raw(VERSION_ACC, ext, { r: 1 }, 1)
    await c.query(
      `INSERT INTO current_version (account_id, external_id, raw_id, business_day, amount_won, decided_by)
       VALUES ($1::uuid, $2, $3::bigint, current_date - 3, 1000, 1)`,
      [VERSION_ACC, ext, low],
    )
  },
  "auth-alert": () => job("failed_final", "auth_invalid"),
  "auth-retry": () => job("retry_wait", "auth_invalid"),
}

describe("사고 넷 운영 데이터 검사 — 위반 주입", () => {
  it("검사마다 주입이 하나씩(빠진 검사 없음)", () => {
    expect(Object.keys(INJECT).sort()).toEqual(
      INCIDENT_CHECKS.map((k) => k.id).sort(),
    )
    expect(VERSION_ACC).not.toBe("")
  })
  for (const k of INCIDENT_CHECKS)
    it(`${k.incident} ${k.label} — 위반 하나면 수가 늘고 빨강`, async () => {
      await c.query("BEGIN")
      try {
        const before = await measure(k.id)
        await INJECT[k.id]()
        const after = await measure(k.id)
        if (k.id === "cron-done") {
          // 끝나지 않은 작업 하나 + 끝난 작업 하나 — 「작업 없음」(n=1)에서 시작해도 빨강이어야 함
          expect(after.ok).toBe(false)
          expect(after.detail).toMatch(/끝나지 않음 [1-9]/)
        } else {
          expect(after.n - before.n).toBe(1)
          expect(after.ok).toBe(false)
        }
      } finally {
        await c.query("ROLLBACK")
      }
    })
})
