// 실행 끝(docs/spec/data-model.md 「알림」 · 결정 8-4 ①): 이상 감지(REQ-28 · T-60) · 정기 보고(REQ-23 · T-55) 알림 줄을 쌓고,
// 쌓인 웹훅을 트랜잭션 밖에서 보낸다(Idempotency-Key = idem_key · 5초 · 실패는 다음 실행에 다시 · 5번이면 failed — E35)
import { addDays, kstDay } from "../collect/time.mjs"
import { notify } from "./notify.mjs"

/** @typedef {import("@prisma/client").PrismaClient} Db */

export const WEBHOOK_TIMEOUT_MS = 5000
export const WEBHOOK_MAX_ATTEMPTS = 5
export const WEBHOOK_BATCH = 50
const KST_MS = 9 * 3600_000

const won = (/** @type {bigint | number} */ v) =>
  `${Number(v).toLocaleString("ko-KR")}원`

/**
 * 어제(한국 날짜) 브랜드마다 지표 · 앞 7일 평균. 앞 7일에 빈 날(그 갈래 집계 줄이 없는 날)이 있으면 견주지 않음
 * @param {Db} db
 * @param {string} day 어제
 */
async function dailyMetrics(db, day) {
  /** @type {{ brand: string, name: string, d: string, sales: bigint, ad: bigint, has_sales: boolean, has_ad: boolean }[]} */
  const rows = await db.$queryRaw`
    SELECT a.brand_id AS brand, max(b.name) AS name, t.business_day::text AS d,
      coalesce(sum(t.amount_won) FILTER (WHERE s.kind = 'sales'), 0)::bigint AS sales,
      coalesce(sum(t.amount_won) FILTER (WHERE s.kind = 'ad'), 0)::bigint AS ad,
      bool_or(s.kind = 'sales') AS has_sales, bool_or(s.kind = 'ad') AS has_ad
    FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
      JOIN brand b ON b.id = a.brand_id
    WHERE t.business_day BETWEEN ${addDays(day, -7)}::date AND ${day}::date
    GROUP BY a.brand_id, t.business_day`
  return rows
}

/**
 * 이상 감지: 어제 지표를 앞 7일 평균과 견줘 |변화율| ≥ pct면 브랜드마다 한 줄(키가 날이라 두 번 돌아도 한 줄)
 * @param {Db} db
 * @param {number} now
 */
export async function detectAnomaly(db, now) {
  /** @type {{ enabled: boolean, params: { metric?: string, pct?: number } }[]} */
  const rule =
    await db.$queryRaw`SELECT enabled, params FROM notification_rule WHERE kind = 'anomaly'`
  if (!rule[0]?.enabled) return 0
  const metric = rule[0].params.metric ?? "sales"
  const pct = Number(rule[0].params.pct ?? 30)
  const day = addDays(kstDay(now), -1)
  const rows = await dailyMetrics(db, day)
  /** @type {Map<string, typeof rows>} */
  const byBrand = new Map()
  for (const r of rows)
    byBrand.set(r.brand, [...(byBrand.get(r.brand) ?? []), r])
  const value = (/** @type {(typeof rows)[number]} */ r) =>
    metric === "sales"
      ? r.has_sales
        ? Number(r.sales)
        : null
      : metric === "ad_cost"
        ? r.has_ad
          ? Number(r.ad)
          : null
        : r.has_sales && r.has_ad && Number(r.ad) > 0
          ? Number(r.sales) / Number(r.ad)
          : null
  let n = 0
  for (const [brand, list] of byBrand) {
    const y = list.find((r) => r.d === day)
    const before = []
    for (let k = 1; k <= 7; k++) {
      const d = addDays(day, -k)
      const r = list.find((x) => x.d === d)
      const v = r ? value(r) : null
      if (v === null) break
      before.push(v)
    }
    const yv = y ? value(y) : null
    if (yv === null || before.length < 7) continue
    const avg = before.reduce((a, b) => a + b, 0) / 7
    if (avg === 0) continue
    const change = ((yv - avg) / avg) * 100
    if (Math.abs(change) < pct) continue
    const label = { sales: "매출", ad_cost: "광고비", roas: "광고 대비 매출" }[
      metric
    ]
    const show = (/** @type {number} */ v) =>
      metric === "roas" ? `${Math.round(v * 100)}%` : won(Math.round(v))
    await db.$transaction(async (tx) => {
      const id = await notify(tx, {
        kind: "anomaly",
        idemKey: `anomaly:${metric}:${brand}:${day}`,
        subject: { metric, brand, day, change: Math.round(change * 10) / 10 },
        title: `${label} ${change > 0 ? "급증" : "급감"} ${Math.round(Math.abs(change))}% — ${list[0].name} · ${day}`,
        body: `${day} ${label} ${show(yv)} · 앞 7일 평균 ${show(avg)}(기준 ±${pct}%)`,
      })
      if (id) n++
    })
  }
  return n
}

/** ISO 주(YYYY-Www) — 한국 날짜 기준 */
export function isoWeek(/** @type {string} */ day) {
  const d = new Date(`${day}T00:00:00Z`)
  const dow = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - dow + 3)
  const year = d.getUTCFullYear()
  const first = new Date(Date.UTC(year, 0, 4))
  const week =
    1 +
    Math.round(
      ((d.getTime() - first.getTime()) / 86400000 -
        3 +
        ((first.getUTCDay() + 6) % 7)) /
        7,
    )
  return `${year}-W${String(week).padStart(2, "0")}`
}

/**
 * 정기 보고: 예약 실행이 정한 시각(한국 시각 hour) 뒤 첫 실행에서 한 번(키가 날 · 주 — 두 번째는 0줄). 주간은 월요일
 * @param {Db} db
 * @param {number} now
 */
export async function makeReports(db, now) {
  /** @type {{ kind: string, enabled: boolean, params: { hour?: number } }[]} */
  const rules =
    await db.$queryRaw`SELECT kind::text, enabled, params FROM notification_rule WHERE kind IN ('report_daily', 'report_weekly')`
  const kstHour = new Date(now + KST_MS).getUTCHours()
  const today = kstDay(now)
  const monday = new Date(now + KST_MS).getUTCDay() === 1
  let n = 0
  for (const r of rules) {
    if (!r.enabled || kstHour < Number(r.params.hour ?? 7)) continue
    if (r.kind === "report_weekly" && !monday) continue
    const days = r.kind === "report_daily" ? 1 : 7
    const to = addDays(today, -1)
    const from = addDays(to, -(days - 1))
    /** @type {{ sales: bigint, orders: bigint, ad: bigint }[]} */
    const m = await db.$queryRaw`
      SELECT coalesce(sum(t.amount_won) FILTER (WHERE s.kind = 'sales'), 0)::bigint AS sales,
        coalesce(sum(t.item_count) FILTER (WHERE s.kind = 'sales'), 0)::bigint AS orders,
        coalesce(sum(t.amount_won) FILTER (WHERE s.kind = 'ad'), 0)::bigint AS ad
      FROM daily_total t JOIN source_account a ON a.id = t.account_id JOIN source s ON s.code = a.source_code
      WHERE t.business_day BETWEEN ${from}::date AND ${to}::date`
    /** @type {{ failed: number, paused: number }[]} */
    const st = await db.$queryRaw`
      SELECT (SELECT count(*) FROM collect_job WHERE status = 'failed_final' AND acked_at IS NULL)::int AS failed,
        (SELECT count(*) FROM source_account WHERE paused_at IS NOT NULL)::int AS paused`
    const x = m[0]
    const roas =
      Number(x.ad) > 0
        ? `${Math.round((Number(x.sales) / Number(x.ad)) * 100)}%`
        : "-"
    const period = days === 1 ? to : `${from} - ${to}`
    await db.$transaction(async (tx) => {
      const id = await notify(tx, {
        kind: /** @type {"report_daily" | "report_weekly"} */ (r.kind),
        idemKey:
          r.kind === "report_daily"
            ? `report_daily:${to}`
            : `report_weekly:${isoWeek(to)}`,
        subject: { from, to },
        title: `${days === 1 ? "일간" : "주간"} 보고 — ${period}`,
        body: `매출 ${won(x.sales)} · 주문 ${Number(x.orders).toLocaleString("ko-KR")}건 · 광고비 ${won(x.ad)} · 광고 대비 매출 ${roas}. 수집: 끝내 실패(확인 전) ${st[0].failed}건 · 멈춘 연결 ${st[0].paused}곳`,
      })
      if (id) n++
    })
  }
  return n
}

const INBOX_PATH = /\/mock\/inbox\/([a-z][a-z0-9]{0,15}-[A-Za-z0-9_-]{22})$/

/**
 * 쌓인 웹훅 보내기(트랜잭션 밖). 받는 곳은 늘 우리 모의 서버(MOCK_BASE_URL)의 수신함 — 저장된 주소에서 키만 꺼낸다
 * @param {Db} db
 * @param {{ baseUrl?: string, fetchImpl?: typeof fetch }} [o]
 */
export async function deliverWebhooks(db, o = {}) {
  const base = o.baseUrl ?? process.env.MOCK_BASE_URL
  const f = o.fetchImpl ?? fetch
  /** @type {{ notification_id: string, endpoint_id: string, url: string, kind: string, idem_key: string,
   *   title: string, body: string, subject: unknown, created_at: Date }[]} */
  const rows = await db.$queryRaw`
    SELECT d.notification_id::text, d.endpoint_id::text, e.url, n.kind::text, n.idem_key, n.title, n.body,
      n.subject, n.created_at
    FROM webhook_delivery d JOIN webhook_endpoint e ON e.id = d.endpoint_id JOIN notification n ON n.id = d.notification_id
    WHERE d.status = 'pending' AND e.enabled
    ORDER BY d.notification_id LIMIT ${WEBHOOK_BATCH}`
  let sent = 0
  for (const r of rows) {
    const key = INBOX_PATH.exec(r.url)?.[1]
    /** @type {string | null} */
    let error = null
    if (!base || !key) error = "bad_endpoint"
    else
      try {
        const res = await f(`${base}/mock/inbox/${key}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": r.idem_key,
          },
          body: JSON.stringify({
            kind: r.kind,
            title: r.title,
            body: r.body,
            subject: r.subject,
            created_at: r.created_at.toISOString(),
          }),
          signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
        })
        if (res.status < 200 || res.status >= 300) error = `http_${res.status}`
      } catch (e) {
        const name = /** @type {any} */ (e)?.name
        error = name === "TimeoutError" ? "timeout" : "network"
      }
    if (error === null) {
      sent += await db.$executeRaw`
        UPDATE webhook_delivery SET status = 'sent', attempts = attempts + 1, sent_at = clock_timestamp(),
          last_error = NULL
        WHERE notification_id = ${r.notification_id}::bigint AND endpoint_id = ${r.endpoint_id}::uuid
          AND status = 'pending'`
    } else
      await db.$executeRaw`
        UPDATE webhook_delivery SET attempts = attempts + 1, last_error = ${error},
          status = CASE WHEN attempts + 1 >= ${WEBHOOK_MAX_ATTEMPTS} THEN 'failed'::delivery_status ELSE status END
        WHERE notification_id = ${r.notification_id}::bigint AND endpoint_id = ${r.endpoint_id}::uuid
          AND status = 'pending'`
  }
  return { tried: rows.length, sent }
}

/**
 * 입금 안 맞음(뒤 순서 13 · T-99): 다시 셈이 새로 안 맞음으로 연 건(first_open_at 있고 notified_at 없음 · 아직 처리 안 함)이
 * 있으면 알림 한 줄 — 같은 트랜잭션에서 그 건들의 notified_at을 채워 같은 건으로 다시 보내지 않음. 키 = 건들의 첫 열림 시각
 * @param {Db} db
 * @returns {Promise<number>} 쌓은 알림 수(0 · 1)
 */
export async function notifyRecon(db) {
  return db.$transaction(async (tx) => {
    /** @type {{ id: string, status: string, diff_won: bigint, opened: Date }[]} */
    const rows = await tx.$queryRaw`
      SELECT id::text, status, diff_won, first_open_at AS opened FROM recon_case
      WHERE first_open_at IS NOT NULL AND notified_at IS NULL AND resolved_at IS NULL
        AND status IN ('missing', 'amount_diff', 'duplicate', 'ambiguous', 'no_statement')
      ORDER BY first_open_at, id FOR UPDATE`
    if (rows.length === 0) return 0
    const sum = rows.reduce((a, r) => a + Math.abs(Number(r.diff_won)), 0)
    const last = rows[rows.length - 1].opened.toISOString()
    const id = await notify(tx, {
      kind: "recon_mismatch",
      idemKey: `recon_mismatch|${last}|${rows.length}`,
      subject: { caseIds: rows.map((r) => r.id) },
      title: `입금이 맞지 않는 건 ${rows.length}건`,
      body: `새로 안 맞음이 된 입금 대조 건 ${rows.length}건 · 차액 합 ${won(sum)}. 입금 대조에서 확인하세요.`,
    })
    await tx.$executeRaw`
      UPDATE recon_case SET notified_at = clock_timestamp()
      WHERE id = ANY(${rows.map((r) => r.id)}::uuid[])`
    return id ? 1 : 0
  })
}

/**
 * 실행 끝 한 번: 이상 감지 → (예약이면) 정기 보고 → 웹훅 보내기. 실패는 그 단계만 · 수집 결과를 바꾸지 않는다
 * @param {Db} db
 * @param {{ kind: string, now?: number, log?: (line: string) => void }} o
 */
export async function afterRun(db, o) {
  const now = o.now ?? Date.now()
  const out = { anomaly: 0, reports: 0, recon: 0, sent: 0 }
  const step = async (
    /** @type {string} */ name,
    /** @type {() => Promise<void>} */ fn,
  ) => {
    try {
      await fn()
    } catch (e) {
      const code =
        /** @type {any} */ (e)?.code ??
        /** @type {any} */ (e)?.name ??
        "unknown"
      o.log?.(`afterRun ${name} 실패 ${code}`)
    }
  }
  await step("anomaly", async () => {
    out.anomaly = await detectAnomaly(db, now)
  })
  if (o.kind === "cron")
    await step("reports", async () => {
      out.reports = await makeReports(db, now)
    })
  // 입금 안 맞음은 예약 수집 뒤에만(사람이 「지금 수집」을 누른 때는 화면에서 봄 — 결정 D-047 13-8)
  if (o.kind === "cron")
    await step("recon", async () => {
      out.recon = await notifyRecon(db)
    })
  await step("webhooks", async () => {
    out.sent = (await deliverWebhooks(db)).sent
  })
  return out
}
