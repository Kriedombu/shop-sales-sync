// 입금 대조의 운영 데이터 검사(scripts/deploy/recon-check.mjs · 뒤 순서 13-G) — 검사마다 위반 하나를 트랜잭션 안에 넣어 판정이
// 빨강이 되는지 본다(끝에 되돌림 — 다른 시험의 데이터를 건드리지 않음). 시험 DB에 다른 시험이 남긴 줄이 있어도 앞뒤 차이로 본다
import { createHash, randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { RECON_CHECKS } from "../../scripts/deploy/recon-check.mjs"
import { accountId, pgConnect, q } from "../collect-kit.mjs"

const env = inject("tenantEnv")
/** @type {import("pg").Client} */ let c
let BANK = ""
let SETTLE = ""
const SINCE = new Date(Date.now() - 3600000)

beforeAll(async () => {
  c = await pgConnect(env.DATABASE_URL_A, "sss-deploy-recon")
  const bank = await q(
    env.DATABASE_URL_A,
    "SELECT id::text FROM source_account WHERE source_code = 'bank-k' AND brand_id IS NULL",
  )
  BANK = bank[0]?.id ?? ""
  SETTLE = await accountId(env.DATABASE_URL_A, "b1", "settle-p")
})
afterAll(async () => {
  await c?.end()
})

/** @param {string} id */
const checkOf = (id) => {
  const k = RECON_CHECKS.find((x) => x.id === id)
  if (!k) throw new Error(`검사 없음 ${id}`)
  return k
}
/** @param {string} id */
const measure = async (id) => {
  const k = checkOf(id)
  const { rows } = await c.query(k.sql, k.since ? [SINCE] : [])
  return k.judge(rows)
}
const tag = () => `inj-${randomUUID()}`

/** 건 한 줄 @param {{ status?: string, refs?: object[], txns?: string[], e?: number | null, r?: number | null, d?: number }} x */
const kase = (x) =>
  c.query(
    `INSERT INTO recon_case (case_key, status, statement_refs, txn_ids, expected_won, received_won, diff_won)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, $7)`,
    [
      tag(),
      x.status ?? "no_statement",
      JSON.stringify(x.refs ?? []),
      JSON.stringify(x.txns ?? []),
      x.e ?? null,
      x.r ?? null,
      x.d ?? 0,
    ],
  )

/** 정산서 지금 판 한 줄(원본 + 지금 판) @param {string} ext */
const statement = async (ext) => {
  const raw = (
    await c.query(
      `INSERT INTO raw_record (account_id, external_id, business_day, amount_won, content_hash, body)
       VALUES ($1::uuid, $2, current_date - 3, 1000, $3, '{}'::jsonb) RETURNING id::text`,
      [SETTLE, ext, createHash("sha256").update(ext).digest()],
    )
  ).rows[0].id
  await c.query(
    `INSERT INTO current_version (account_id, external_id, raw_id, business_day, amount_won, decided_by)
     VALUES ($1::uuid, $2, $3::bigint, current_date - 3, 1000, 1)`,
    [SETTLE, ext, raw],
  )
}

/** @type {Record<string, () => Promise<unknown>>} */
const INJECT = {
  // 은행 작업 하나는 끝났고 정산서 작업 하나는 다시 해 보기를 기다림
  "recon-cron": async () => {
    const t = (
      await c.query(
        "INSERT INTO trigger_log (request_id, kind) VALUES ($1, 'cron') RETURNING id::text",
        [tag()],
      )
    ).rows[0].id
    for (const [acc, status] of [
      [BANK, "done"],
      [SETTLE, "retry_wait"],
    ])
      await c.query(
        `INSERT INTO collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to, status)
         VALUES ($1::uuid, $2::uuid, 'cron', $3, now() - interval '2 days', now() - interval '1 day', $4::job_status)`,
        [acc, t, tag(), status],
      )
  },
  // 다시 셈이 한 번도 돌지 않은 DB
  "recon-cases": () => c.query("DELETE FROM recon_case"),
  // 받았지만 다시 셈에 들지 않은 정산서
  "recon-statement": () => statement(tag()),
  // 같은 입금이 두 건에
  "recon-txn": async () => {
    const t = tag()
    await kase({ txns: [t] })
    await kase({ txns: [t] })
  },
  // 기대 금액이 든 정산서(없음 = 0)와 다름
  "recon-sum": () => kase({ status: "amount_diff", e: 100, r: 0, d: -100 }),
}

describe("입금 대조 운영 데이터 검사 — 위반 주입", () => {
  it("검사마다 주입이 하나씩(빠진 검사 없음) · 시드에 은행 계정", () => {
    expect(Object.keys(INJECT).sort()).toEqual(
      RECON_CHECKS.map((k) => k.id).sort(),
    )
    expect(BANK).not.toBe("")
  })
  for (const k of RECON_CHECKS)
    it(`${k.label} — 위반 하나면 수가 늘고 빨강`, async () => {
      await c.query("BEGIN")
      try {
        const before = await measure(k.id)
        await INJECT[k.id]()
        const after = await measure(k.id)
        if (k.id === "recon-cron" || k.id === "recon-cases") {
          // 「작업 없음」 · 「건 없음」(n=1)에서 시작해도 빨강이어야 함
          expect(after.ok).toBe(false)
          expect(after.n).toBeGreaterThan(0)
        } else {
          expect(after.n - before.n).toBe(1)
          expect(after.ok).toBe(false)
        }
      } finally {
        await c.query("ROLLBACK")
      }
    })
})
