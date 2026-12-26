// 곳 여섯의 수집기(docs/spec/api.md 「모의 채널 · 매체 계약」) — 모의 서버를 HTTP로만 부른다.
// 곳마다: 인증 · 한 페이지 받기 · 재개 커서 · 덮은 끝 신호 → 남은 구간 · 응답 검사(E24) · 원 · 한국 날짜로 맞춤(README N3 · N4)
// 쪽 번호 · 오프셋 채널의 겹쳐 받기(먼저 순서 6): 모의몰 O는 다음 오프셋을 offset + limit − 20(F10 · T-21),
// 모의몰 P는 끊긴 작업을 다시 가져갈 때 k−1쪽부터(resume · T-48). 겹친 건은 원본 고유 제약으로 한 번만 남는다
import { createHmac, randomUUID } from "node:crypto"
import {
  CURSOR_RESTARTS,
  INCREMENTAL_REWIND_MS,
  LOCK_TIMEOUT,
  OFFSET_OVERLAP,
  REFRESH_LEASE_SEC,
  REFRESH_POLL_MS,
  TX_CLIENT,
} from "./config.mjs"
import { CollectError } from "./errors.mjs"
import { send, tokenReply, tokenRequest } from "./http.mjs"
import { RECON_ADAPTERS } from "./recon-sources.mjs"
import { addDays, doneDay, doneUntil, kstDay, utcDay } from "./time.mjs"

/**
 * @typedef {import("@prisma/client").PrismaClient} Db
 * @typedef {import("./http.mjs").HttpCtx} HttpCtx
 * @typedef {import("./queue.mjs").RawRow} RawRow
 * @typedef {{ id: string, brand_id: string, source_code: string, watermark: Record<string, unknown>,
 *   client_id: string, secret: string, access_token: string | null, access_expires_at: Date | null,
 *   refresh_token: string | null }} Account
 * @typedef {Record<string, unknown>} Cursor
 * @typedef {{ rows: RawRow[], ids: string[], next: Cursor | null, notes: string[], seen?: number,
 *   gap?: Record<string, unknown> | null }} Page
 * @typedef {{ token: () => Promise<string | null>, renew: (stale: string | null) => Promise<string | null> }} Auth
 * @typedef {{ db: Db, http: HttpCtx, account: Account, auth: Auth | null }} SourceCtx
 */

/** 계정과 연결 정보 */
export async function loadAccount(
  /** @type {Db} */ db,
  /** @type {string} */ accountId,
) {
  /** @type {Account[]} */
  const rows = await db.$queryRaw`
    SELECT a.id::text AS id, a.brand_id, a.source_code, a.watermark, c.client_id, c.secret,
      c.access_token, c.access_expires_at, c.refresh_token
    FROM source_account a JOIN source_credential c ON c.account_id = a.id
    WHERE a.id = ${accountId}::uuid`
  if (!rows[0]) throw new CollectError("auth_invalid", { final: true })
  return rows[0]
}

// ── 검사 · 맞춤 도우미 ──

export const bad = () => new CollectError("invalid_response")
/** @param {unknown} v */
export const obj = (v) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw bad()
  return /** @type {Record<string, any>} */ (v)
}
/** @param {unknown} v */
export const arr = (v) => {
  if (!Array.isArray(v)) throw bad()
  return v
}
/** @param {unknown} v */
export const int = (v) => {
  if (typeof v !== "number" || !Number.isInteger(v)) throw bad()
  return v
}
/** @param {unknown} v */
export const str = (v) => {
  if (typeof v !== "string" || v === "") throw bad()
  return v
}
/** @param {unknown} v */
export const day = (v) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw bad()
  return v
}
/** @param {unknown} v */
export const iso = (v) => {
  const t = Date.parse(str(v))
  if (Number.isNaN(t)) throw bad()
  return t
}

/** 소수 문자열 원("12000.50") → 원 정수 · 0.5 올림(README N3) — 부동소수 없이 */
/**
 * @typedef {{ kind: "product" | "campaign" | "none", key: string, name: string, status: "normal" | "cancelled", amount_won: number, orig_amount_won: number, qty: number, impressions: number, clicks: number, reported_value_won: number }} Group
 */

/** 묶음 줄 하나(빈 칸은 0) */
function group(
  /** @type {Partial<Group> & Pick<Group, "kind" | "amount_won">} */ g,
) {
  return {
    key: "",
    name: "",
    status: /** @type {const} */ ("normal"),
    orig_amount_won: 0,
    qty: 0,
    impressions: 0,
    clicks: 0,
    reported_value_won: 0,
    ...g,
  }
}

/**
 * 주문 한 건 → 묶음 줄(data-model.md 「묶음 줄」 · 결정 7-3 ①). 상품 줄 금액 합과 주문 금액의 차이(상품 칸을 주지
 * 않는 곳은 금액 전부)는 「상품 정보 없음」 한 줄 — 그래서 상품별 합 = 채널 합이 늘 맞는다(T-52).
 * 취소 주문은 금액 0 · 취소 전 금액을 orig_amount_won에
 * @param {number} amount 주문 금액(원 · 취소면 취소 전 금액)
 * @param {boolean} cancelled
 * @param {{ key: string, name: string, amount: number, qty: number }[]} lines
 * @returns {Group[]}
 */
export function orderGroups(amount, cancelled, lines) {
  const status = cancelled ? "cancelled" : "normal"
  // 같은 상품이 두 줄로 와도 한 줄로 합친다 — 상품별 「주문 수」(묶음 줄 수)가 주문 단위가 되게
  /** @type {Map<string, { key: string, name: string, amount: number, qty: number }>} */
  const merged = new Map()
  for (const l of lines) {
    const m = merged.get(l.key)
    if (m)
      merged.set(l.key, {
        ...m,
        amount: m.amount + l.amount,
        qty: m.qty + l.qty,
      })
    else merged.set(l.key, { ...l })
  }
  /** @type {Group[]} */
  const out = [...merged.values()].map((l) =>
    group({
      kind: "product",
      key: l.key,
      name: l.name,
      status,
      amount_won: cancelled ? 0 : l.amount,
      orig_amount_won: cancelled ? l.amount : 0,
      qty: l.qty,
    }),
  )
  const rest = amount - lines.reduce((a, l) => a + l.amount, 0)
  if (rest !== 0 || out.length === 0)
    out.push(
      group({
        kind: "none",
        status,
        amount_won: cancelled ? 0 : rest,
        orig_amount_won: cancelled ? rest : 0,
      }),
    )
  return out
}

/** 광고 행 → 캠페인 묶음 줄 한 줄 */
export function campaignGroup(
  /** @type {string} */ key,
  /** @type {{ amount_won: number, impressions: number, clicks: number, reported_value_won: number }} */ v,
) {
  return [group({ kind: "campaign", key, name: key, ...v })]
}

export function decimalWon(/** @type {string} */ s) {
  const m = /^(\d+)\.(\d{2})$/.exec(s)
  if (!m) throw bad()
  return Number(m[1]) + (Number(m[2]) >= 50 ? 1 : 0)
}

/** 마이크로 · 부가세 별도 → 원 정수 · 부가세 더함 · 0.5 올림(README N3): ÷ 1,000,000 × 1.1 */
export function microsWon(/** @type {number} */ micros) {
  return Math.floor((micros * 11 + 5_000_000) / 10_000_000)
}

/** 페이지 서명(같은 페이지 중복 알아채기 — F06) */
export const signature = (/** @type {string[]} */ ids) => ids.join("\u0001")

// ── 인증 ──

/**
 * 접근 토큰을 받아 연결 정보 행에 두고 다시 씀. renew는 새로 받음
 * @param {Db} db
 * @param {Account} a
 * @param {() => Promise<{ token: string, expiresAt: Date }>} obtain
 * @returns {Auth}
 */
export function tokenAuth(db, a, obtain) {
  /** @type {string | null} */
  let cached =
    a.access_token &&
    a.access_expires_at &&
    a.access_expires_at.getTime() > Date.now() + 5000
      ? a.access_token
      : null
  const fresh = async () => {
    const t = await obtain()
    await db.$executeRaw`
      UPDATE source_credential SET access_token = ${t.token}, access_expires_at = ${t.expiresAt},
        updated_at = clock_timestamp()
      WHERE account_id = ${a.id}::uuid`
    cached = t.token
    return t.token
  }
  return {
    token: async () => cached ?? fresh(),
    renew: async () => fresh(),
  }
}

/**
 * 매체 G: 갱신 토큰은 쓸 때마다 바뀐다(옛 것은 바로 무효). 갱신 HTTP는 트랜잭션 밖에서 부른다 —
 * 연결을 쥔 채 네트워크를 기다리면 같은 인스턴스의 다른 DB 일이 막힌다(고객사마다 연결 하나 · 결정 D-013).
 * ① 짧은 트랜잭션: 행 잠금 → 쓸 만한 새 토큰이 있으면 그것 · 남이 갱신 중이면 기다림 · 아니면 갱신 임대를 잡음
 * ② 트랜잭션 밖: 갱신 요청 ③ 조건 쓰기: 쓴 갱신 토큰이 그대로일 때만 저장(맞음은 이 조건이 지킴 · 임대는 겹친 요청을 줄일 뿐)
 * 두 실행이 동시에 오면 뒤 실행은 앞 실행이 받아 둔 새 토큰을 그대로 쓴다(E19 · T-37)
 * @param {Db} db
 * @param {HttpCtx} http
 * @param {Account} a
 * @returns {Auth}
 */
function rotatingAuth(db, http, a) {
  /** @type {string | null} */
  let cached =
    a.access_token &&
    a.access_expires_at &&
    a.access_expires_at.getTime() > Date.now() + 5000
      ? a.access_token
      : null
  const me = `g-${randomUUID()}`
  const release = () => db.$executeRaw`
    UPDATE source_credential SET refresh_lock_by = NULL, refresh_lock_until = NULL
    WHERE account_id = ${a.id}::uuid AND refresh_lock_by = ${me}`
  const renew = async (/** @type {string | null} */ stale) => {
    const giveUpAt = Date.now() + (REFRESH_LEASE_SEC + 5) * 1000
    for (;;) {
      /** @type {{ use: string } | { wait: true } | { refresh: string }} */
      const step = await db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`)
        /** @type {{ access_token: string | null, valid: boolean, refresh_token: string | null, locked: boolean }[]} */
        const rows = await tx.$queryRaw`
          SELECT access_token, coalesce(access_expires_at > clock_timestamp() + interval '5 seconds', false) AS valid,
            refresh_token, coalesce(refresh_lock_until > clock_timestamp(), false) AS locked
          FROM source_credential WHERE account_id = ${a.id}::uuid FOR UPDATE`
        const c = rows[0]
        if (c?.access_token && c.valid && c.access_token !== stale)
          return { use: c.access_token }
        if (!c?.refresh_token)
          throw new CollectError("auth_invalid", { final: true })
        if (c.locked) return /** @type {{ wait: true }} */ ({ wait: true })
        await tx.$executeRaw`
          UPDATE source_credential SET refresh_lock_by = ${me},
            refresh_lock_until = clock_timestamp() + make_interval(secs => ${REFRESH_LEASE_SEC}::float8)
          WHERE account_id = ${a.id}::uuid`
        return { refresh: c.refresh_token }
      }, TX_CLIENT)
      if ("use" in step) return (cached = step.use)
      if ("wait" in step) {
        // 남이 갱신 중 — 실제 시간으로 잠깐(시험의 가짜 기다림과 섞지 않음)
        if (Date.now() > giveUpAt) throw new CollectError("auth_expired")
        await new Promise((r) => setTimeout(r, REFRESH_POLL_MS))
        continue
      }
      /** @type {Record<string, unknown>} */
      let b
      try {
        b = tokenReply(
          await tokenRequest(http, "/mock/ad-g/oauth/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              grant_type: "refresh_token",
              refresh_token: step.refresh,
            }),
          }),
        )
      } catch (e) {
        await release()
        throw e
      }
      const access = str(b.access_token)
      const refresh = str(b.refresh_token)
      const until = new Date(Date.now() + int(b.expires_in) * 1000)
      const n = await db.$executeRaw`
        UPDATE source_credential SET access_token = ${access}, access_expires_at = ${until},
          refresh_token = ${refresh}, refresh_lock_by = NULL, refresh_lock_until = NULL,
          updated_at = clock_timestamp()
        WHERE account_id = ${a.id}::uuid AND refresh_token = ${step.refresh}`
      // 0행: 그새 다른 실행이 바꿔 둠(임대가 끝난 뒤 · 드묾) → 저장된 것을 다시 봄
      if (n === 1) return (cached = access)
    }
  }
  return { token: async () => cached ?? renew(null), renew }
}

export const form = (/** @type {Record<string, string>} */ f) => ({
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(f),
})
export const bearer = (/** @type {string | null} */ t) => ({
  headers: { Authorization: `Bearer ${t}` },
})

/** 기간 끝 → 받을 마지막 한국 날짜(작업의 window_to는 다음 날 00:00) */
export const lastDay = (/** @type {Date} */ to) => kstDay(to.getTime() - 1)

// ── 곳마다 ──

/**
 * 모의몰 P 주문 한 건 → 원본 줄 — 받기(page)와 성능 측정 생성기(scripts/perf · 같은 정규화로 30만 건)가 함께 쓴다
 * @param {unknown} v
 * @returns {RawRow}
 */
export function mallPRow(v) {
  const x = obj(v)
  const at = iso(x.ordered_at)
  if (!/\+09:00$/.test(x.ordered_at)) throw bad()
  if (!["paid", "cancelled"].includes(x.status)) throw bad()
  const rev = int(x.rev)
  // 상품 줄(먼저 순서 7 · C4) — 칸이 없으면 「상품 정보 없음」 한 줄
  const lines =
    x.lines === undefined
      ? []
      : arr(x.lines).map((v) => {
          const l = obj(v)
          return {
            key: str(l.sku),
            name: str(l.name),
            amount: int(l.amount),
            qty: int(l.qty),
          }
        })
  const cancelled = x.status === "cancelled"
  return {
    external_id: str(x.order_no),
    revision: rev,
    revised_at: null,
    settled_on: null,
    occurred_at: new Date(at).toISOString(),
    business_day: String(x.ordered_at).slice(0, 10),
    amount_won: cancelled ? 0 : int(x.amount),
    metrics: { status: x.status },
    groups: orderGroups(int(x.amount), cancelled, lines),
    body: x,
  }
}

/**
 * 모의몰 C 판매 한 건 → 원본 줄 — 받기(page)와 성능 측정 생성기(scripts/perf · 같은 정규화로 30만 건)가 함께 쓴다
 * @param {unknown} v
 * @returns {RawRow}
 */
export function mallCRow(v) {
  const x = obj(v)
  const sold = iso(x.sold_at)
  const upd = iso(x.updated_at)
  const won = decimalWon(str(x.amount))
  // 건마다 상품 하나(먼저 순서 7 · C4)
  const lines =
    x.product_code === undefined
      ? []
      : [
          {
            key: str(x.product_code),
            name: str(x.product_name),
            amount: won,
            qty: int(x.quantity),
          },
        ]
  return {
    external_id: String(int(x.id)),
    revision: null,
    revised_at: new Date(upd).toISOString(),
    settled_on: null,
    occurred_at: new Date(sold).toISOString(),
    business_day: kstDay(sold),
    amount_won: won,
    metrics: {},
    groups: orderGroups(won, false, lines),
    body: x,
  }
}

/**
 * 모의몰 O 정산 줄 한 건 → 원본 줄 — 받기(page)와 성능 측정 생성기(scripts/perf · 같은 정규화로 30만 건)가 함께 쓴다
 * @param {unknown} v
 * @returns {RawRow}
 */
export function mallORow(v) {
  const x = obj(v)
  const d = day(x.settle_date)
  return {
    external_id: str(x.settle_no),
    revision: null,
    revised_at: null,
    settled_on: d,
    occurred_at: null,
    business_day: d,
    amount_won: int(x.supply) + int(x.vat),
    metrics: {},
    // 상품 칸을 주지 않는 곳 → 「상품 정보 없음」
    groups: orderGroups(int(x.supply) + int(x.vat), false, []),
    body: x,
  }
}

/**
 * 매체 M 광고 하루 한 줄 → 원본 줄 — 받기(page)와 성능 측정 생성기(scripts/perf · 같은 정규화로 30만 건)가 함께 쓴다
 * @param {unknown} v
 * @returns {RawRow}
 */
export function adMRow(v) {
  const x = obj(v)
  const d = day(x.date)
  const ad = str(x.ad_id)
  return {
    external_id: `${d}|${ad}`,
    revision: int(x.version),
    revised_at: null,
    settled_on: null,
    occurred_at: null,
    business_day: d,
    amount_won: int(x.spend),
    metrics: {
      impressions: int(x.impressions),
      clicks: int(x.clicks),
      reported_value_won:
        x.purchase_value === undefined ? 0 : int(x.purchase_value),
    },
    // 광고가 속한 캠페인으로 묶음(C9) — 칸이 없으면 광고 ID
    groups: campaignGroup(
      x.campaign_id === undefined ? ad : str(x.campaign_id),
      {
        amount_won: int(x.spend),
        impressions: int(x.impressions),
        clicks: int(x.clicks),
        reported_value_won:
          x.purchase_value === undefined ? 0 : int(x.purchase_value),
      },
    ),
    body: x,
  }
}

/**
 * 모의몰 L 주문 한 건 → 원본 줄 — 받기(page)와 성능 측정 생성기(scripts/perf · 같은 정규화로 30만 건)가 함께 쓴다
 * @param {unknown} v
 * @returns {RawRow}
 */
export function mallLRow(v) {
  const x = obj(v)
  const created = int(x.created_ms)
  const upd = int(x.updated_ms)
  return {
    external_id: String(int(x.id)),
    revision: null,
    revised_at: new Date(upd).toISOString(),
    settled_on: null,
    occurred_at: new Date(created).toISOString(),
    business_day: kstDay(created),
    amount_won: int(x.total_price) - int(x.discount),
    metrics: {},
    groups: orderGroups(int(x.total_price) - int(x.discount), false, []),
    body: x,
  }
}

/**
 * 매체 G 보고서 줄 하나 → 원본 줄(d · status는 보고서 머리의 날짜 · final|partial) — 받기(page)와 성능 측정 생성기가 함께 쓴다
 * @param {unknown} v
 * @param {string} d
 * @param {string} status
 * @returns {RawRow}
 */
export function adGRow(v, d, status) {
  const x = obj(v)
  const cid = str(x.campaign_id)
  const won = microsWon(int(x.cost_micros))
  // 매체가 보고한 전환 매출(C13) — 매출이라 부가세를 더하지 않음
  const reported =
    x.conversions_value_micros === undefined
      ? 0
      : Math.round(int(x.conversions_value_micros) / 1_000_000)
  return {
    external_id: `${d}|${cid}`,
    revision: null,
    revised_at: null,
    settled_on: null,
    occurred_at: null,
    business_day: d,
    amount_won: won,
    metrics: {
      impressions: int(x.impressions),
      clicks: int(x.clicks),
      status,
      reported_value_won: reported,
    },
    groups: campaignGroup(cid, {
      amount_won: won,
      impressions: int(x.impressions),
      clicks: int(x.clicks),
      reported_value_won: reported,
    }),
    body: { ...x, date: d, status },
  }
}

/**
 * @typedef {{
 *   auth: (db: Db, http: HttpCtx, a: Account) => Auth | null,
 *   start: (job: { window_from: Date, window_to: Date, kind: string }, a: Account, now: number) => Cursor,
 *   page: (c: SourceCtx, cur: Cursor) => Promise<Page>,
 *   watermark: (cur: Cursor, now: number) => Record<string, unknown>,
 *   resume?: (cur: Cursor) => Cursor,
 *   dayBasis?: "utc",
 * }} Adapter
 *   resume: 끊긴 작업을 다시 가져갈 때 저장된 커서를 고침(겹쳐 받기 — 쪽 번호 채널)
 *   dayBasis: 날짜를 UTC로 끊어 주는 곳(매체 G — 명세 N4) · 없으면 한국 날짜. 연결 「데이터 늦음」의 정한 때가 이 기준을 따름(R-366)
 */

/** @type {Adapter} 모의몰 P — 쪽 번호 · 주문 시각 한국 시각 · 수정 버전 rev · 취소는 0원 */
const mallP = {
  auth: (db, http, a) =>
    tokenAuth(db, a, async () => {
      const b = tokenReply(
        await tokenRequest(
          http,
          "/mock/mall-p/oauth/token",
          form({
            grant_type: "client_credentials",
            client_id: a.client_id,
            client_secret: a.secret,
          }),
        ),
      )
      return {
        token: str(b.access_token),
        expiresAt: new Date(Date.now() + int(b.expires_in) * 1000),
      }
    }),
  start: (job) => ({
    from: kstDay(job.window_from.getTime()),
    to: lastDay(job.window_to),
    page: 1,
  }),
  async page(c, cur) {
    const q = new URLSearchParams({
      from: String(cur.from),
      to: String(cur.to),
      page: String(cur.page),
      size: "50",
    })
    const r = await send(c.http, c.auth, (t) => ({
      path: `/mock/mall-p/v1/orders?${q}`,
      init: bearer(t),
    }))
    if (r.status !== 200) throw bad()
    const b = obj(r.body)
    const items = arr(b.items)
    const size = int(b.size)
    const total = int(b.total)
    const rangeEnd = day(b.range_end)
    /** @type {RawRow[]} */
    const rows = items.map((v) => mallPRow(v))
    const page = Number(cur.page)
    const last = items.length < size || page * size >= total
    const notes = rangeEnd < String(cur.to) ? ["partial_range"] : []
    const next = !last
      ? { ...cur, page: page + 1 }
      : rangeEnd < String(cur.to)
        ? { from: addDays(rangeEnd, 1), to: cur.to, page: 1 }
        : null
    return {
      rows,
      ids: rows.map((x) => x.external_id),
      next,
      notes: last ? notes : [],
    }
  },
  watermark: (cur, now) => ({
    last_success_at: new Date(now).toISOString(),
    last_window_to: doneDay(cur.to, kstDay(now)),
  }),
  // 이어 받을 때 앞 페이지 하나를 겹쳐 받는다(k쪽에서 끊겼으면 k−1쪽부터 · T-48)
  resume: (cur) =>
    Number(cur.page) > 1 ? { ...cur, page: Number(cur.page) - 1 } : cur,
}

/** @type {Adapter} 모의몰 C — 불투명 커서(60분) · UTC · [since, until) · 소수 문자열 · 수정 시각 */
const mallC = {
  auth: () => null,
  start: (job) => ({
    since: job.window_from.toISOString(),
    until: job.window_to.toISOString(),
    cur: null,
    restarts: 0,
    seg_since: job.window_from.toISOString(),
  }),
  async page(c, cur) {
    const q = cur.cur
      ? new URLSearchParams({ cursor: String(cur.cur), limit: "100" })
      : new URLSearchParams({
          since: String(cur.since),
          until: String(cur.until),
          limit: "100",
        })
    const r = await send(c.http, null, () => ({
      path: `/mock/mall-c/api/sales?${q}`,
      init: {
        headers: { "X-Api-Key": `${c.account.client_id}.${c.account.secret}` },
      },
    }))
    if (r.status === 400 && obj(r.body).error === "cursor_expired") {
      // 그 기간을 처음부터(한 작업에 한 번 — 두 번째면 실패 · E18)
      if (Number(cur.restarts) >= CURSOR_RESTARTS)
        throw new CollectError("cursor_expired")
      return {
        rows: [],
        ids: [],
        next: {
          ...cur,
          since: cur.seg_since,
          cur: null,
          restarts: Number(cur.restarts) + 1,
        },
        notes: ["cursor_expired"],
      }
    }
    if (r.status !== 200) throw bad()
    const b = obj(r.body)
    const data = arr(b.data)
    const coverage = iso(b.coverage_until)
    /** @type {RawRow[]} */
    const rows = data.map((v) => mallCRow(v))
    const until = Date.parse(String(cur.until))
    /** @type {Cursor | null} */
    let next = null
    /** @type {string[]} */
    let notes = []
    if (b.next_cursor) next = { ...cur, cur: str(b.next_cursor) }
    else if (coverage < until) {
      const since = new Date(coverage).toISOString()
      next = { ...cur, since, seg_since: since, cur: null }
      notes = ["partial_range"]
    }
    return { rows, ids: rows.map((x) => x.external_id), next, notes }
  },
  watermark: (cur, now) => ({
    last_success_at: new Date(now).toISOString(),
    last_window_to: doneUntil(cur.until, now),
  }),
}

/** @type {Adapter} 모의몰 O — HMAC 서명 · 오프셋 · 정산일만 · 공급가 + 부가세 */
const mallO = {
  auth: () => null,
  start: (job) => ({
    from: kstDay(job.window_from.getTime()),
    to: lastDay(job.window_to),
    offset: 0,
  }),
  async page(c, cur) {
    const path = "/mock/mall-o/settlements"
    const query = new URLSearchParams({
      date_from: String(cur.from),
      date_to: String(cur.to),
      offset: String(cur.offset),
      limit: "100",
    }).toString()
    const r = await send(c.http, null, () => {
      const ts = Math.floor(Date.now() / 1000)
      const sig = createHmac("sha256", c.account.secret)
        .update(`${ts}\nGET\n${path}\n${query}`)
        .digest("hex")
      return {
        path: `${path}?${query}`,
        init: {
          headers: {
            "X-Mo-Key": c.account.client_id,
            "X-Mo-Timestamp": String(ts),
            "X-Mo-Signature": sig,
          },
        },
      }
    })
    if (r.status !== 200) throw bad()
    const b = obj(r.body)
    const list = arr(b.rows)
    const total = int(b.total)
    const rangeEnd = day(b.range_end)
    /** @type {RawRow[]} */
    const rows = list.map((v) => mallORow(v))
    const offset = Number(cur.offset)
    const last = offset + 100 >= total
    // 한 기간의 첫 응답 total(겹침으로 막지 못한 빠짐을 끝 응답과 견줌 — F10)
    const firstTotal =
      cur.first_total === undefined ? total : int(cur.first_total)
    const next = !last
      ? {
          ...cur,
          offset: offset + 100 - OFFSET_OVERLAP,
          first_total: firstTotal,
        }
      : rangeEnd < String(cur.to)
        ? { from: addDays(rangeEnd, 1), to: cur.to, offset: 0 }
        : null
    const gap =
      last && firstTotal - total > OFFSET_OVERLAP
        ? {
            from: cur.from,
            to: cur.to,
            first_total: firstTotal,
            last_total: total,
          }
        : null
    return {
      rows,
      ids: rows.map((x) => x.external_id),
      next,
      notes: [
        ...(last && rangeEnd < String(cur.to) ? ["partial_range"] : []),
        ...(gap ? ["possible_gap"] : []),
      ],
      gap,
    }
  },
  watermark: (cur, now) => ({
    last_success_at: new Date(now).toISOString(),
    last_window_to: doneDay(cur.to, kstDay(now)),
  }),
}

/** @type {Adapter} 모의몰 L — 로그인 세션 · Link rel=next · updated_since 증분(마지막 반영 − 5분) · 원 − 할인 */
const mallL = {
  auth: (db, http, a) =>
    tokenAuth(db, a, async () => {
      const r = await tokenRequest(http, "/mock/mall-l/v2/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: a.client_id, password: a.secret }),
      })
      const b = tokenReply(r)
      return { token: str(b.token), expiresAt: new Date(iso(b.expires_at)) }
    }),
  start: (job, a) => {
    const mark = Number(a.watermark?.updated_ms)
    const since =
      job.kind !== "recollect" && Number.isFinite(mark) && mark > 0
        ? mark - INCREMENTAL_REWIND_MS
        : job.window_from.getTime()
    return { since, key: null, max: Number.isFinite(mark) ? mark : 0 }
  },
  async page(c, cur) {
    const q = new URLSearchParams({
      updated_since: String(cur.since),
      per_page: "100",
    })
    if (cur.key) q.set("page_key", String(cur.key))
    const r = await send(c.http, c.auth, (t) => ({
      path: `/mock/mall-l/v2/orders?${q}`,
      init: bearer(t),
    }))
    if (r.status !== 200) throw bad()
    const list = arr(r.body)
    let max = Number(cur.max) || 0
    /** @type {RawRow[]} */
    const rows = list.map((v) => {
      const r = mallLRow(v)
      // 수정 시각(ms)의 가장 큰 값 — 다음 증분의 기준(revised_at은 updated_ms를 그대로 옮긴 것)
      const upd = Date.parse(/** @type {string} */ (r.revised_at))
      if (upd > max) max = upd
      return r
    })
    const link = r.headers.get("link") ?? ""
    const m = /<([^>]+)>;\s*rel="next"/.exec(link)
    /** @type {string | null} */
    let key = null
    if (m) {
      try {
        key = new URL(m[1]).searchParams.get("page_key")
      } catch {
        throw bad()
      }
      if (!key) throw bad()
    }
    return {
      rows,
      ids: rows.map((x) => x.external_id),
      next: key ? { ...cur, key, max } : null,
      notes: [],
      seen: max,
    }
  },
  watermark: (cur, now) => ({
    last_success_at: new Date(now).toISOString(),
    updated_ms: Number(cur.max) || null,
    // 기간 끝 없이 수정 시각으로 받는 곳 — 받은 날의 앞날까지 다 받음(받은 날은 진행 중)
    last_window_to: addDays(kstDay(now), -1),
  }),
}

/** @type {Adapter} 매체 G — 갱신 토큰 회전 · 하루치 한 번 · UTC 날짜 · 마이크로 · 부가세 별도 */
const adG = {
  dayBasis: "utc",
  auth: (db, http, a) => rotatingAuth(db, http, a),
  start: (job, _a, now) => ({
    day: utcDay(job.window_from.getTime()),
    last: utcDay(Math.min(now, job.window_to.getTime() - 1)),
  }),
  async page(c, cur) {
    const r = await send(c.http, c.auth, (t) => ({
      path: `/mock/ad-g/reports/daily?date=${cur.day}`,
      init: bearer(t),
    }))
    if (r.status !== 200) throw bad()
    const b = obj(r.body)
    const d = day(b.date)
    if (d !== cur.day || !["final", "partial"].includes(b.status)) throw bad()
    /** @type {RawRow[]} */
    const rows = arr(b.rows).map((v) => adGRow(v, d, String(b.status)))
    const next =
      String(cur.day) < String(cur.last)
        ? { ...cur, day: addDays(String(cur.day), 1) }
        : null
    return { rows, ids: rows.map((x) => x.external_id), next, notes: [] }
  },
  watermark: (cur, now) => ({
    last_success_at: new Date(now).toISOString(),
    last_window_to: doneDay(cur.last, utcDay(now)),
  }),
}

/** @type {Adapter} 매체 M — 베어러(24시간 · Basic으로 다시) · 페이지 토큰 · 31일 상한 · 수정 버전 version */
const adM = {
  auth: (db, http, a) =>
    tokenAuth(db, a, async () => {
      const b = tokenReply(
        await tokenRequest(http, "/mock/ad-m/v1/token", {
          method: "POST",
          headers: {
            Authorization: `Basic ${Buffer.from(`${a.client_id}:${a.secret}`).toString("base64")}`,
          },
        }),
      )
      return { token: str(b.token), expiresAt: new Date(iso(b.expires_at)) }
    }),
  start: (job) => ({
    start: kstDay(job.window_from.getTime()),
    end: lastDay(job.window_to),
    token: null,
  }),
  async page(c, cur) {
    const q = new URLSearchParams({
      start: String(cur.start),
      end: String(cur.end),
    })
    if (cur.token) q.set("page_token", String(cur.token))
    const r = await send(c.http, c.auth, (t) => ({
      path: `/mock/ad-m/v1/insights?${q}`,
      init: bearer(t),
    }))
    if (r.status !== 200) throw bad()
    const b = obj(r.body)
    const rangeEnd = day(b.range_end)
    /** @type {RawRow[]} */
    const rows = arr(b.rows).map((v) => adMRow(v))
    const tok = b.next_page_token
    if (tok !== null && typeof tok !== "string") throw bad()
    const next = tok
      ? { ...cur, token: tok }
      : rangeEnd < String(cur.end)
        ? { start: addDays(rangeEnd, 1), end: cur.end, token: null }
        : null
    return {
      rows,
      ids: rows.map((x) => x.external_id),
      next,
      notes: !tok && rangeEnd < String(cur.end) ? ["partial_range"] : [],
    }
  },
  watermark: (cur, now) => ({
    last_success_at: new Date(now).toISOString(),
    last_window_to: doneDay(cur.end, kstDay(now)),
  }),
}

/** @type {Record<string, Adapter>} */
export const ADAPTERS = {
  ...RECON_ADAPTERS,
  "mall-p": mallP,
  "mall-c": mallC,
  "mall-o": mallO,
  "mall-l": mallL,
  "ad-g": adG,
  "ad-m": adM,
}
