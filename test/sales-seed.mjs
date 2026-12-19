// 통합 매출 씨앗 — db 시험(test/db/sales.test.mjs)과 내보내기 e2e(test/e2e/export.test.mjs)가 같은 원본을 쓴다
// 실제 쓰기 경로(writePage → 판 규칙 → 7단계 집계)로 넣는다. 기간 2026-11-30 - 2026-12-02 · 손으로 셈한 값은 sales.test.mjs
import { campaignGroup, orderGroups } from "../lib/collect/sources.mjs"
import { claim, enqueue, finish, writePage } from "../lib/collect/queue.mjs"
import { totalsDiff } from "../lib/collect/totals.mjs"
import { accountId, resetQueue, resetSettings } from "./collect-kit.mjs"

const ctx = { tenant: "a", requestId: "sales-seed", workerId: "w-sales" }

/**
 * 원본 한 줄(곳의 판 정보 꼴에 맞춤)
 * @param {string} id
 * @param {string} day
 * @param {number} amount
 * @param {{ cancelled?: boolean, lines?: { key: string, name: string, amount: number, qty: number }[],
 *   ad?: { campaign: string, impressions: number, clicks: number, reported: number }, at?: string }} [o]
 */
function raw(id, day, amount, o = {}) {
  const ad = o.ad
  return {
    external_id: id,
    revision: o.at || ad ? null : 1,
    revised_at: o.at ?? null,
    settled_on: null,
    occurred_at: `${day}T01:00:00.000Z`,
    business_day: day,
    amount_won: o.cancelled ? 0 : amount,
    metrics: ad
      ? { impressions: ad.impressions, clicks: ad.clicks }
      : o.cancelled
        ? { status: "cancelled" }
        : {},
    groups: ad
      ? campaignGroup(ad.campaign, {
          amount_won: amount,
          impressions: ad.impressions,
          clicks: ad.clicks,
          reported_value_won: ad.reported,
        })
      : orderGroups(amount, Boolean(o.cancelled), o.lines ?? []),
    body: { id, day, amount, o },
  }
}

/** 계정 하나에 원본을 쓰고 작업을 끝냄(watermark 함께) */
async function seedOne(
  /** @type {import("@prisma/client").PrismaClient} */ db,
  /** @type {string} */ url,
  /** @type {string} */ brand,
  /** @type {string} */ source,
  /** @type {ReturnType<typeof raw>[]} */ rows,
  /** @type {Record<string, unknown>} */ watermark,
) {
  const acc = await accountId(url, brand, source)
  await enqueue(db, {
    kind: "manual",
    requestId: `seed-${brand}-${source}`,
    accountIds: [acc],
    window: {
      from: new Date("2026-11-20T00:00:00Z"),
      to: new Date("2026-12-03T00:00:00Z"),
    },
  })
  const job = await claim(db, ctx)
  if (!job) throw new Error("작업 없음")
  // M은 판 규칙 1(version)이므로 revision을 씀
  const fixed = rows.map((r) => (source === "ad-m" ? { ...r, revision: 1 } : r))
  await writePage(db, ctx, job, {
    rows: fixed,
    cursorBefore: {},
    cursorAfter: { done: true },
    notes: [],
  })
  await finish(db, ctx, job, watermark)
}

const P = (/** @type {string} */ k) => ({
  key: `A1-0${k}`,
  name: `브랜드 A1 상품 0${k}`,
})

/** 고객사 A에 통합 매출 씨앗을 넣는다(큐 · 설정을 먼저 비움)
 * @param {import("@prisma/client").PrismaClient} db @param {string} url */
export async function seedSales(db, url) {
  const seed = (
    /** @type {Parameters<typeof seedOne>[2]} */ b,
    /** @type {string} */ s,
    /** @type {any} */ r,
    /** @type {any} */ w,
  ) => seedOne(db, url, b, s, r, w)

  await resetQueue(url)
  await resetSettings(url)
  const done = (/** @type {string} */ to) => ({
    last_success_at: "2026-12-03T00:00:00.000Z",
    last_window_to: to,
  })
  await seed(
    "b1",
    "mall-p",
    [
      raw("P0", "2026-11-30", 8000),
      raw("P1", "2026-12-01", 10000, {
        lines: [
          { ...P("1"), amount: 6000, qty: 2 },
          { ...P("2"), amount: 4000, qty: 1 },
        ],
      }),
      raw("P2", "2026-12-01", 5000, {
        cancelled: true,
        lines: [{ ...P("1"), amount: 5000, qty: 1 }],
      }),
      raw("P3", "2026-12-02", 7000, {
        lines: [{ ...P("2"), amount: 3000, qty: 1 }],
      }),
    ],
    done("2026-12-02"),
  )
  await seed(
    "b1",
    "mall-c",
    [
      raw("1", "2026-12-01", 3000, {
        at: "2026-12-01T02:00:00.000Z",
        lines: [{ ...P("3"), amount: 3000, qty: 1 }],
      }),
    ],
    {
      last_success_at: "2026-12-03T00:00:00.000Z",
      last_window_to: "2026-12-02T15:00:00Z",
    },
  )
  await seed(
    "b2",
    "mall-p",
    [raw("Q1", "2026-12-01", 20000)],
    done("2026-12-01"),
  )
  await seed(
    "b1",
    "ad-g",
    [
      raw("G0|2026-11-30", "2026-11-30", 1000, {
        ad: { campaign: "G1-C1", impressions: 10, clicks: 1, reported: 500 },
      }),
      raw("G1|2026-12-01", "2026-12-01", 2000, {
        ad: { campaign: "G1-C1", impressions: 100, clicks: 10, reported: 8000 },
      }),
      raw("G2|2026-12-02", "2026-12-02", 1000, {
        ad: { campaign: "G1-C2", impressions: 50, clicks: 5, reported: 2000 },
      }),
    ],
    done("2026-12-02"),
  )
  await seed(
    "b2",
    "ad-m",
    [
      raw("M1|2026-12-01", "2026-12-01", 4000, {
        ad: {
          campaign: "M2-C1",
          impressions: 200,
          clicks: 20,
          reported: 10000,
        },
      }),
    ],
    done("2026-12-02"),
  )
  const diff = await totalsDiff(db)
  if (diff.length) throw new Error(`집계 어긋남 ${JSON.stringify(diff)}`)
}
