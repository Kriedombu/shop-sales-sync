// 모의 채널 · 매체 여섯 곳의 요청 처리 — docs/spec/api.md 「곳마다 요청 · 응답」 · 「사고 손잡이」 그대로.
// 한 요청의 순서: 자격 증명으로 고객사 DB 고름 → 호출 제한 · 타임아웃 사고 → 인증(만료 사고) → 금액 바뀜 사고 →
// 페이지 실패 사고 → 목록(일부 구간 · 옛 판 사고) → 같은 페이지 사고 → 같은 판 다른 내용 사고 → 경계 밀림 사고
import { createHmac, randomInt } from "node:crypto"
import {
  applyChanges,
  baseItems,
  extKey,
  reviseItem,
  sameRevisionDifferent,
  showsStale,
  splitLines,
  windowStart,
} from "./data.mjs"
import {
  BUDGET_LIMIT,
  BUDGET_RANGE,
  DATA_DAYS,
  RETRY_AFTER,
  SLOW_MS,
  SPIKE_FACTOR,
  sourceOf,
} from "./sources.mjs"
import {
  accountsOf,
  addChanges,
  changesOf,
  checkAccess,
  clientIdOfToken,
  dbFor,
  expireNow,
  faultsOn,
  fire,
  getCursor,
  hmacSecret,
  issueToken,
  newCursor,
  parseClientId,
  partialEnd,
  rotateRefresh,
  tick,
  verifySecret,
  refreshActive,
} from "./store.mjs"
import {
  addDays,
  dayDiff,
  daysIn,
  isDay,
  json,
  kstDay,
  reject,
  rng,
  intIn,
  sameBytes,
  sha256,
  sleep,
  utcDay,
} from "./util.mjs"

/** @typedef {import("./store.mjs").Db} Db */
/** @typedef {import("./data.mjs").Item} Item */
/** @typedef {import("./data.mjs").Change} Change */
/** @typedef {Map<string, import("./store.mjs").FaultRow>} FaultMap */

export const ttl = (/** @type {string} */ code) =>
  /** @type {number} */ (sourceOf(code)?.tokenTtlSec)

/** 켜져 있고 남은 횟수가 있는가 */
export const armed = (/** @type {FaultMap} */ on, /** @type {string} */ f) =>
  (on.get(f)?.remaining ?? 0) > 0

/**
 * 모든 요청 앞: 호출 제한(F02) · 타임아웃(F05)
 * @param {Db} db
 * @param {string} source
 */
export async function pre(db, source) {
  const on = await faultsOn(db, source)
  if (armed(on, "rate_limit")) {
    const f = await fire(db, source, "rate_limit")
    if (f)
      throw reject(429, "rate_limited", {
        "Retry-After": String(
          f.param === "long" ? RETRY_AFTER.long : RETRY_AFTER.short,
        ),
      })
  }
  if (armed(on, "slow") && (await fire(db, source, "slow")))
    await sleep(SLOW_MS)
  return on
}

/** Authorization: Bearer … */
function bearer(/** @type {Request} */ req) {
  const h = req.headers.get("authorization") ?? ""
  return h.startsWith("Bearer ") ? h.slice(7).trim() : ""
}

/**
 * 베어러 토큰으로 고객사 DB와 계정을 고르고 확인한다(만료 사고 F01 포함)
 * @param {Request} req
 * @param {string} source
 * @param {{ invalid: () => Error, expired: () => Error }} errors
 */
export async function authBearer(req, source, errors) {
  const tok = bearer(req)
  if (!tok) throw errors.invalid()
  /** @type {ReturnType<typeof dbFor>} */
  let t
  try {
    t = dbFor(clientIdOfToken(tok), source, "invalid_token")
  } catch {
    throw errors.invalid()
  }
  const on = await pre(t.db, source)
  const clientId = await checkAccess(t.db, tok, errors)
  if (armed(on, "expire_token") && (await fire(t.db, source, "expire_token"))) {
    await expireNow(t.db, tok)
    throw errors.expired()
  }
  return { ...t, clientId, on }
}

/** 401 꼴: { error: token_expired | invalid_token } */
export const bearerErrors = {
  invalid: () => reject(401, "invalid_token"),
  expired: () => reject(401, "token_expired"),
}

/** 정수 매개변수 */
export function intParam(
  /** @type {URLSearchParams} */ q,
  /** @type {string} */ name,
  /** @type {number} */ dflt,
  /** @type {number} */ lo,
  /** @type {number} */ hi,
) {
  const v = q.get(name)
  if (v === null || v === "") return dflt
  if (!/^\d+$/.test(v)) throw reject(400, "invalid_request")
  const n = Number(v)
  if (n < lo || n > hi) throw reject(400, "invalid_request")
  return n
}

/**
 * 며칠 뒤 바뀌는 정산(F07): (고객사, 곳)의 모든 계정에서 2-5일 전 건 3개씩 금액을 바꿈
 * @param {Db} db
 * @param {string} source
 * @param {FaultMap} on
 * @param {number} now
 */
async function maybeRevise(db, source, on, now) {
  if (!armed(on, "revise_amounts")) return
  if (!(await fire(db, source, "revise_amounts"))) return
  const today = source === "ad-g" ? utcDay(now) : kstDay(now)
  const r = rng(`revise|${now}|${randomInt(1 << 30)}`)
  for (const acc of await accountsOf(db, source)) {
    const p = parseClientId(acc.client_id)
    if (!p) continue
    const changes = await changesOf(db, acc.client_id)
    /** @type {Change[]} */
    const out = []
    const used = new Set()
    // 계정마다 서로 다른 3건(같은 건을 다시 고르면 다시 뽑음 · 건이 모자란 날만 덜 나옴)
    for (let tries = 0; out.length < 3 && tries < 30; tries++) {
      const day = addDays(today, -(2 + Math.floor(r() * 4)))
      const { items } = applyChanges(
        source,
        baseItems(source, p.tenant, p.brand, day, now),
        changes.get(day) ?? [],
      )
      if (items.length === 0) continue
      const x = items[Math.floor(r() * items.length)]
      const key = extKey(source, x)
      if (used.has(`${day}|${key}`)) continue
      used.add(`${day}|${key}`)
      out.push({
        day,
        external_id: key,
        kind: "revise",
        item: reviseItem(source, x, now, r),
        prev: x,
      })
    }
    await addChanges(db, acc.client_id, out)
  }
}

/** 광고 줄의 광고비(G 마이크로 · M 원) */
const spendOf = (/** @type {string} */ source, /** @type {Item} */ x) =>
  Number(source === "ad-g" ? x.cost_micros : x.spend)

/**
 * 광고비 급증(F13 · 뒤 순서 12): 켠 뒤 다음 요청 때 그 곳의 계정마다 캠페인 하나(ID 순 첫째)의
 * 어제(한국 날짜 — G도 같은 날짜 문자열) 광고비를 앞 7일 평균의 SPIKE_FACTOR배로 바꿔 남김(M은 판 정보도 올림)
 * @param {Db} db
 * @param {string} source
 * @param {FaultMap} on
 * @param {number} now
 */
async function maybeSpike(db, source, on, now) {
  if (!armed(on, "ad_spike")) return
  if (!(await fire(db, source, "ad_spike"))) return
  const day = addDays(kstDay(now), -1)
  for (const acc of await accountsOf(db, source)) {
    const p = parseClientId(acc.client_id)
    if (!p) continue
    const changes = await changesOf(db, acc.client_id)
    const itemsOf = (/** @type {string} */ d) =>
      applyChanges(
        source,
        baseItems(source, p.tenant, p.brand, d, now),
        changes.get(d) ?? [],
      ).items
    const yest = itemsOf(day)
    const target = [
      ...new Set(yest.map((x) => String(x.campaign_id))),
    ].sort()[0]
    if (!target) continue
    const mine = (/** @type {Item[]} */ xs) =>
      xs.filter((x) => String(x.campaign_id) === target)
    let sum7 = 0
    for (let k = 1; k <= 7; k++)
      for (const x of mine(itemsOf(addDays(day, -k))))
        sum7 += spendOf(source, x)
    const cur = mine(yest)
    const curSum = cur.reduce((n, x) => n + spendOf(source, x), 0)
    if (curSum <= 0 || sum7 <= 0) continue
    const f = ((sum7 / 7) * SPIKE_FACTOR) / curSum
    await addChanges(
      db,
      acc.client_id,
      cur.map((x) => ({
        day,
        external_id: extKey(source, x),
        kind: /** @type {const} */ ("revise"),
        item:
          source === "ad-g"
            ? { ...x, cost_micros: Math.round(Number(x.cost_micros) * f) }
            : {
                ...x,
                spend: Math.round(Number(x.spend) * f),
                version: Number(x.version) + 1,
              },
        prev: x,
      })),
    )
  }
}

/**
 * 페이지 중간 실패(F03): 첫 페이지가 아닌 요청에 500
 * @param {Db} db
 * @param {string} source
 * @param {FaultMap} on
 * @param {boolean} eligible
 */
async function maybeFail(db, source, on, eligible) {
  if (
    eligible &&
    armed(on, "fail_page") &&
    (await fire(db, source, "fail_page"))
  )
    throw reject(500, "internal_error")
}

/**
 * 여러 날의 목록(바뀜을 얹음). stale이면 금액이 바뀐 건을 바뀌기 전 판으로
 * @param {Db} db
 * @param {string} source
 * @param {{ tenant: string, brand: string, clientId: string }} t
 * @param {string[]} days
 * @param {number} now
 * @param {boolean} [stale]
 */
async function listDays(db, source, t, days, now, stale = false) {
  const changes = await changesOf(db, t.clientId)
  const start = windowStart(now, DATA_DAYS)
  /** @type {Item[]} */
  const items = []
  /** @type {Set<Item>} */
  const staleItems = new Set()
  for (const day of days) {
    if (day < start) continue
    const r = applyChanges(
      source,
      baseItems(source, t.tenant, t.brand, day, now),
      changes.get(day) ?? [],
      { stale },
    )
    items.push(...r.items)
    for (const x of r.staleItems) staleItems.add(x)
  }
  return { items, staleItems }
}

/**
 * 목록 → 이번 응답. 옛 판 사고(F08)는 이번 응답에 바뀌기 전 판이 실제로 들어갈 때만 쓴다
 * (목록 전체에서 쓰면 옛 판 건이 없는 페이지가 사고를 써 버려 받는 쪽은 옛 판을 끝내 못 본다)
 * @template {{ shown: Item[] }} V
 * @param {Db} db
 * @param {string} source
 * @param {{ tenant: string, brand: string, clientId: string }} t
 * @param {string[]} days
 * @param {FaultMap} on
 * @param {number} now
 * @param {(items: Item[]) => V} cut 정렬 · 거르기 · 자르기만(사고를 쓰지 않음 · 건 객체를 베끼지 않음 — showsStale이 객체로 견줌)
 * @returns {Promise<V>}
 */
async function respond(db, source, t, days, on, now, cut) {
  if (armed(on, "stale_read")) {
    const s = await listDays(db, source, t, days, now, true)
    const v = cut(s.items)
    if (
      showsStale(v.shown, s.staleItems) &&
      (await fire(db, source, "stale_read"))
    )
      return v
  }
  return cut((await listDays(db, source, t, days, now)).items)
}

/**
 * 같은 판 다른 내용(F11 · F12): 이번 응답의 첫 건만 금액을 바꿈(남기지 않음)
 * @param {Db} db
 * @param {string} source
 * @param {FaultMap} on
 * @param {string} fault
 * @param {Item[]} page
 */
async function maybeSameRevision(db, source, on, fault, page) {
  if (page.length === 0 || !armed(on, fault)) return page
  if (!(await fire(db, source, fault))) return page
  return [sameRevisionDifferent(source, page[0]), ...page.slice(1)]
}

export const byStr = (/** @type {string} */ a, /** @type {string} */ b) =>
  a < b ? -1 : a > b ? 1 : 0

/** 기간 [from, to]의 가운데 날(한 날이면 줄일 수 없음) */
const middleDay = (/** @type {string} */ from, /** @type {string} */ to) =>
  from === to ? null : addDays(from, Math.floor(dayDiff(from, to) / 2))

// ── 모의몰 P ──

async function mallPToken(/** @type {Request} */ req) {
  const f = new URLSearchParams(await req.text())
  if (f.get("grant_type") !== "client_credentials")
    throw reject(400, "unsupported_grant_type")
  const clientId = f.get("client_id") ?? ""
  const { db } = dbFor(clientId, "mall-p", "invalid_client")
  await pre(db, "mall-p")
  if (!(await verifySecret(db, clientId, f.get("client_secret") ?? "")))
    throw reject(401, "invalid_client")
  const t = await issueToken(db, clientId, "access", ttl("mall-p"))
  return json(200, {
    access_token: t.token,
    token_type: "bearer",
    expires_in: ttl("mall-p"),
  })
}

async function mallPOrders(/** @type {Request} */ req) {
  const t = await authBearer(req, "mall-p", bearerErrors)
  const { db, on } = t
  const q = new URL(req.url).searchParams
  const from = q.get("from")
  const to = q.get("to")
  if (
    !isDay(from) ||
    !isDay(to) ||
    /** @type {string} */ (from) > /** @type {string} */ (to)
  )
    throw reject(400, "invalid_request")
  const page = intParam(q, "page", 1, 1, 100000)
  const size = intParam(q, "size", 50, 1, 50)
  const now = Date.now()
  await maybeRevise(db, "mall-p", on, now)
  await maybeFail(db, "mall-p", on, page > 1)
  const f = /** @type {string} */ (from)
  const tt = /** @type {string} */ (to)
  const cover =
    (await partialEnd(db, "mall-p", `${f}|${tt}`, () => middleDay(f, tt))) ?? tt
  const last = cover < kstDay(now) ? cover : kstDay(now)
  const repeat =
    page > 1 &&
    armed(on, "repeat_page") &&
    !!(await fire(db, "mall-p", "repeat_page"))
  const from0 = repeat ? 0 : (page - 1) * size
  const { items, shown: picked } = await respond(
    db,
    "mall-p",
    t,
    f <= last ? daysIn(f, last) : [],
    on,
    now,
    (all) => {
      const items = all.sort(
        (a, b) =>
          byStr(String(b.ordered_at), String(a.ordered_at)) ||
          byStr(String(b.order_no), String(a.order_no)),
      )
      return { items, shown: items.slice(from0, from0 + size) }
    },
  )
  const shown = await maybeSameRevision(
    db,
    "mall-p",
    on,
    "same_rev_diff",
    picked,
  )
  // 경계 밀림 — 끼어듦(F09): 첫 페이지를 준 뒤 새 주문 5건을 맨 앞에
  if (page === 1 && items.length > 0 && armed(on, "shift_insert")) {
    if (await fire(db, "mall-p", "shift_insert")) {
      const top = items[0]
      const day = kstDay(Date.parse(String(top.ordered_at)))
      const prefix = day.replaceAll("-", "").slice(2)
      const changes = (await changesOf(db, t.clientId)).get(day) ?? []
      const already = changes.filter((c) => c.kind === "insert").length
      /** @type {Change[]} */
      const add = []
      for (let k = 1; k <= 5; k++) {
        const order_no = `${prefix}-9${String(already + k).padStart(3, "0")}`
        add.push({
          day,
          external_id: order_no,
          kind: "insert",
          item: (() => {
            const amount = 9900 + 100 * randomInt(1792)
            return {
              order_no,
              ordered_at: top.ordered_at,
              amount,
              status: "paid",
              rev: 1,
              lines: splitLines(
                amount,
                rng(`insert|${t.clientId}|${order_no}`),
                t.tenant,
                t.brand,
              ),
            }
          })(),
          prev: null,
        })
      }
      await addChanges(db, t.clientId, add)
    }
  }
  return json(200, {
    page,
    size,
    total: items.length,
    range_end: cover,
    items: shown,
  })
}

// ── 모의몰 C ──

async function mallCSales(/** @type {Request} */ req) {
  const key = req.headers.get("x-api-key") ?? ""
  const dot = key.indexOf(".")
  const clientId = dot > 0 ? key.slice(0, dot) : ""
  const t = dbFor(clientId, "mall-c", "invalid_api_key")
  const { db } = t
  const on = await pre(db, "mall-c")
  if (!(await verifySecret(db, clientId, key.slice(dot + 1))))
    throw reject(401, "invalid_api_key")
  const q = new URL(req.url).searchParams
  const limit = intParam(q, "limit", 100, 1, 100)
  const now = Date.now()
  const cursorId = q.get("cursor")
  /** @type {{ since: Date, until: Date, cover_end: Date, after_id: bigint }} */
  let c
  if (cursorId) {
    const row = await getCursor(db, cursorId)
    if (!row || row.client_id !== clientId) throw reject(400, "invalid_cursor")
    const life = /** @type {number} */ (sourceOf("mall-c")?.cursorTtlSec) * 1000
    if (row.issued_at.getTime() + life <= now)
      throw reject(400, "cursor_expired")
    c = row
  } else {
    const since = Date.parse(q.get("since") ?? "")
    const until = Date.parse(q.get("until") ?? "")
    if (Number.isNaN(since) || Number.isNaN(until) || since >= until)
      throw reject(400, "invalid_request")
    const key = `${since}|${until}`
    const mid =
      Math.floor((since + Math.floor((until - since) / 2)) / 1000) * 1000
    const cover = await partialEnd(db, "mall-c", key, () =>
      mid > since ? new Date(mid).toISOString() : null,
    )
    c = {
      since: new Date(since),
      until: new Date(until),
      cover_end: cover ? new Date(cover) : new Date(until),
      after_id: -1n,
    }
  }
  await maybeRevise(db, "mall-c", on, now)
  await maybeFail(db, "mall-c", on, !!cursorId)
  const s = c.since.getTime()
  const e = c.cover_end.getTime()
  const days = daysIn(kstDay(s), kstDay(Math.min(e - 1, now)))
  const repeat =
    !!cursorId &&
    armed(on, "repeat_page") &&
    !!(await fire(db, "mall-c", "repeat_page"))
  const after = repeat ? -1 : Number(c.after_id)
  const { rest, shown: picked } = await respond(
    db,
    "mall-c",
    { ...t, clientId },
    days,
    on,
    now,
    (items) => {
      const rest = items
        .filter((x) => {
          const at = Date.parse(String(x.sold_at))
          return at >= s && at < e && Number(x.id) > after
        })
        .sort((a, b) => Number(a.id) - Number(b.id))
      return { rest, shown: rest.slice(0, limit) }
    },
  )
  const page = await maybeSameRevision(
    db,
    "mall-c",
    on,
    "same_time_diff",
    picked,
  )
  let next = null
  if (repeat) next = cursorId
  else if (rest.length > limit)
    next = await newCursor(db, {
      client_id: clientId,
      since: c.since,
      until: c.until,
      cover_end: c.cover_end,
      after_id: BigInt(Number(page[page.length - 1].id)),
    })
  return json(200, {
    data: page,
    next_cursor: next,
    coverage_until: c.cover_end.toISOString(),
  })
}

// ── 모의몰 O ──

async function mallOSettlements(/** @type {Request} */ req) {
  const keyId = req.headers.get("x-mo-key") ?? ""
  const t = dbFor(keyId, "mall-o", "bad_signature")
  const { db } = t
  const on = await pre(db, "mall-o")
  const ts = req.headers.get("x-mo-timestamp") ?? ""
  const skew = /** @type {number} */ (sourceOf("mall-o")?.skewSec)
  if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > skew)
    throw reject(401, "stale_timestamp")
  const secret = await hmacSecret(db, keyId)
  const url = new URL(req.url)
  const want = createHmac("sha256", secret ?? "")
    .update(`${ts}\n${req.method}\n${url.pathname}\n${url.search.slice(1)}`)
    .digest()
  const got = Buffer.from(req.headers.get("x-mo-signature") ?? "", "hex")
  if (!secret || !sameBytes(got, want)) throw reject(401, "bad_signature")
  const q = url.searchParams
  const from = q.get("date_from")
  const to = q.get("date_to")
  if (
    !isDay(from) ||
    !isDay(to) ||
    /** @type {string} */ (from) > /** @type {string} */ (to)
  )
    throw reject(400, "invalid_request")
  const offset = intParam(q, "offset", 0, 0, 10_000_000)
  const limit = intParam(q, "limit", 100, 1, 100)
  const now = Date.now()
  await maybeRevise(db, "mall-o", on, now)
  await maybeFail(db, "mall-o", on, offset > 0)
  const f = /** @type {string} */ (from)
  const tt = /** @type {string} */ (to)
  const cover =
    (await partialEnd(db, "mall-o", `${f}|${tt}`, () => middleDay(f, tt))) ?? tt
  const last = cover < kstDay(now) ? cover : kstDay(now)
  const items = (
    await listDays(
      db,
      "mall-o",
      { ...t, clientId: keyId },
      f <= last ? daysIn(f, last) : [],
      now,
    )
  ).items.sort(
    (a, b) =>
      byStr(String(a.settle_date), String(b.settle_date)) ||
      byStr(String(a.settle_no), String(b.settle_no)),
  )
  const repeat =
    offset > 0 &&
    armed(on, "repeat_page") &&
    !!(await fire(db, "mall-o", "repeat_page"))
  const start = repeat ? 0 : offset
  const rows = items.slice(start, start + limit)
  // 경계 밀림 — 빠짐(F10): 첫 페이지를 준 뒤 첫 페이지의 정산 5건(many면 30건 · edge면 겹침과 같은 20건 · over면 21건)을 취소해 목록에서 뺌
  if (offset === 0 && rows.length > 0 && armed(on, "shift_remove")) {
    const fired = await fire(db, "mall-o", "shift_remove")
    if (fired) {
      const n = { many: 30, edge: 20, over: 21 }[String(fired.param)] ?? 5
      const at = rows.length >= 10 + n ? 10 : Math.max(0, rows.length - n)
      await addChanges(
        db,
        keyId,
        rows.slice(at, at + n).map((x) => ({
          day: String(x.settle_date),
          external_id: String(x.settle_no),
          kind: /** @type {const} */ ("remove"),
          item: null,
          prev: x,
        })),
      )
    }
  }
  return json(200, { total: items.length, offset, range_end: cover, rows })
}

// ── 모의몰 L ──

export const lErrors = {
  invalid: () =>
    reject(401, "invalid_token", {
      "WWW-Authenticate": 'Bearer error="invalid_token"',
    }),
  expired: () =>
    reject(401, "invalid_token", {
      "WWW-Authenticate": 'Bearer error="invalid_token"',
    }),
}

async function mallLSession(/** @type {Request} */ req) {
  /** @type {any} */
  let body
  try {
    body = await req.json()
  } catch {
    throw reject(400, "invalid_request")
  }
  const login = String(body?.login ?? "")
  const { db } = dbFor(login, "mall-l", "invalid_credentials")
  await pre(db, "mall-l")
  if (!(await verifySecret(db, login, String(body?.password ?? ""))))
    throw reject(401, "invalid_credentials")
  const t = await issueToken(db, login, "access", ttl("mall-l"))
  return json(200, {
    token: t.token,
    expires_at: /** @type {Date} */ (t.expires_at).toISOString(),
  })
}

async function mallLOrders(/** @type {Request} */ req) {
  const t = await authBearer(req, "mall-l", lErrors)
  const { db, on } = t
  const url = new URL(req.url)
  const q = url.searchParams
  const sinceRaw = q.get("updated_since") ?? ""
  if (!/^\d+$/.test(sinceRaw)) throw reject(400, "invalid_request")
  const since = Number(sinceRaw)
  const per = intParam(q, "per_page", 100, 1, 100)
  const pageKey = q.get("page_key")
  /** @type {[number, number] | null} */
  let after = null
  if (pageKey) {
    const m = /^(\d+):(\d+)$/.exec(Buffer.from(pageKey, "base64url").toString())
    if (!m) throw reject(400, "invalid_request")
    after = [Number(m[1]), Number(m[2])]
  }
  const now = Date.now()
  await maybeRevise(db, "mall-l", on, now)
  await maybeFail(db, "mall-l", on, !!pageKey)
  const repeat =
    !!pageKey &&
    armed(on, "repeat_page") &&
    !!(await fire(db, "mall-l", "repeat_page"))
  const cut = repeat ? null : after
  const { rest, shown: picked } = await respond(
    db,
    "mall-l",
    t,
    daysIn(windowStart(now, DATA_DAYS), kstDay(now)),
    on,
    now,
    (items) => {
      const rest = items
        .filter(
          (x) =>
            Number(x.updated_ms) >= since &&
            (!cut ||
              Number(x.updated_ms) > cut[0] ||
              (Number(x.updated_ms) === cut[0] && Number(x.id) > cut[1])),
        )
        .sort(
          (a, b) =>
            Number(a.updated_ms) - Number(b.updated_ms) ||
            Number(a.id) - Number(b.id),
        )
      return { rest, shown: rest.slice(0, per) }
    },
  )
  const page = await maybeSameRevision(
    db,
    "mall-l",
    on,
    "same_time_diff",
    picked,
  )
  /** @type {Record<string, string>} */
  const headers = {}
  /** @type {string | null} */
  let nextKey = null
  if (repeat) nextKey = pageKey
  else if (rest.length > per) {
    const lastItem = rest[per - 1]
    nextKey = Buffer.from(`${lastItem.updated_ms}:${lastItem.id}`).toString(
      "base64url",
    )
  }
  if (nextKey) {
    const n = new URL(url)
    n.searchParams.set("page_key", nextKey)
    headers.Link = `<${n.toString()}>; rel="next"`
  }
  return json(200, page, headers)
}

// ── 매체 G ──

async function adGToken(/** @type {Request} */ req) {
  const f = new URLSearchParams(await req.text())
  if (f.get("grant_type") !== "refresh_token")
    throw reject(400, "unsupported_grant_type")
  const refresh = f.get("refresh_token") ?? ""
  const { db } = dbFor(clientIdOfToken(refresh), "ad-g", "invalid_grant")
  await pre(db, "ad-g")
  const r = await rotateRefresh(db, refresh, ttl("ad-g"))
  if (!r) throw reject(401, "invalid_grant")
  return json(200, {
    access_token: r.access,
    expires_in: ttl("ad-g"),
    refresh_token: r.refresh,
  })
}

async function adGDaily(/** @type {Request} */ req) {
  const t = await authBearer(req, "ad-g", bearerErrors)
  const { db, on } = t
  const date = new URL(req.url).searchParams.get("date")
  const now = Date.now()
  if (!isDay(date) || /** @type {string} */ (date) > utcDay(now))
    throw reject(400, "invalid_request")
  const d = /** @type {string} */ (date)
  await maybeRevise(db, "ad-g", on, now)
  await maybeSpike(db, "ad-g", on, now)
  // 하루치가 한 페이지 → 켠 뒤 두 번째 요청을 「두 번째 페이지 요청」으로 본다
  if (armed(on, "fail_page"))
    await maybeFail(db, "ad-g", on, (await tick(db, "ad-g", "fail_page")) >= 2)
  const changes = await changesOf(db, t.clientId)
  const rows =
    d < addDays(utcDay(now), -(DATA_DAYS - 1))
      ? []
      : applyChanges(
          "ad-g",
          baseItems("ad-g", t.tenant, t.brand, d, now),
          changes.get(d) ?? [],
        ).items
  rows.sort((a, b) => byStr(String(a.campaign_id), String(b.campaign_id)))
  return json(200, {
    date: d,
    status: d === utcDay(now) ? "partial" : "final",
    rows,
  })
}

/** Basic 머리글 → [클라이언트 ID, 비밀] */
function basicPair(/** @type {Request} */ req) {
  const h = req.headers.get("authorization") ?? ""
  const raw = h.startsWith("Basic ")
    ? Buffer.from(h.slice(6), "base64").toString()
    : ""
  const i = raw.indexOf(":")
  return i > 0 ? [raw.slice(0, i), raw.slice(i + 1)] : ["", ""]
}

/**
 * 토큰 조회(RFC 7662): 클라이언트 인증(Basic) 뒤 갱신 토큰이 살아 있는지만 답한다 — 회전하지 않아
 * 시험 연결이 저장된 토큰을 죽이지 않는다(먼저 순서 8 · testConnection)
 */
async function adGIntrospect(/** @type {Request} */ req) {
  const [clientId, secret] = basicPair(req)
  const { db } = dbFor(clientId, "ad-g", "invalid_client")
  await pre(db, "ad-g")
  if (!(await verifySecret(db, clientId, secret)))
    throw reject(401, "invalid_client")
  const token = new URLSearchParams(await req.text()).get("token") ?? ""
  const active = token !== "" && (await refreshActive(db, clientId, token))
  return json(
    200,
    active
      ? { active: true, client_id: clientId, token_type: "refresh_token" }
      : { active: false },
  )
}

// ── 매체 M ──

async function adMToken(/** @type {Request} */ req) {
  const h = req.headers.get("authorization") ?? ""
  const raw = h.startsWith("Basic ")
    ? Buffer.from(h.slice(6), "base64").toString()
    : ""
  const i = raw.indexOf(":")
  const clientId = i > 0 ? raw.slice(0, i) : ""
  const { db } = dbFor(clientId, "ad-m", "invalid_client")
  await pre(db, "ad-m")
  if (!(await verifySecret(db, clientId, raw.slice(i + 1))))
    throw reject(401, "invalid_client")
  const t = await issueToken(db, clientId, "access", ttl("ad-m"))
  return json(200, {
    token: t.token,
    expires_at: /** @type {Date} */ (t.expires_at).toISOString(),
  })
}

async function adMInsights(/** @type {Request} */ req) {
  const t = await authBearer(req, "ad-m", bearerErrors)
  const { db, on } = t
  const q = new URL(req.url).searchParams
  const start = q.get("start")
  const end = q.get("end")
  if (
    !isDay(start) ||
    !isDay(end) ||
    /** @type {string} */ (start) > /** @type {string} */ (end)
  )
    throw reject(400, "invalid_request")
  const s = /** @type {string} */ (start)
  const maxDays = /** @type {number} */ (sourceOf("ad-m")?.maxRangeDays)
  const capped = addDays(s, maxDays - 1)
  const e =
    /** @type {string} */ (end) < capped ? /** @type {string} */ (end) : capped
  const tokenRaw = q.get("page_token")
  let offset = 0
  if (tokenRaw) {
    const m = /^o(\d+)$/.exec(Buffer.from(tokenRaw, "base64url").toString())
    if (!m) throw reject(400, "invalid_request")
    offset = Number(m[1])
  }
  const now = Date.now()
  await maybeRevise(db, "ad-m", on, now)
  await maybeSpike(db, "ad-m", on, now)
  await maybeFail(db, "ad-m", on, !!tokenRaw)
  const cover =
    (await partialEnd(db, "ad-m", `${s}|${e}`, () => middleDay(s, e))) ?? e
  const size = /** @type {number} */ (sourceOf("ad-m")?.pageSize)
  const repeat =
    !!tokenRaw &&
    armed(on, "repeat_page") &&
    !!(await fire(db, "ad-m", "repeat_page"))
  const at = repeat ? 0 : offset
  const { items, shown: picked } = await respond(
    db,
    "ad-m",
    t,
    daysIn(s, cover),
    on,
    now,
    (all) => {
      const items = all.sort(
        (a, b) =>
          byStr(String(a.date), String(b.date)) ||
          byStr(String(a.ad_id), String(b.ad_id)),
      )
      return { items, shown: items.slice(at, at + size) }
    },
  )
  const rows = await maybeSameRevision(db, "ad-m", on, "same_rev_diff", picked)
  const next = repeat
    ? tokenRaw
    : at + size < items.length
      ? Buffer.from(`o${at + size}`).toString("base64url")
      : null
  return json(200, { rows, next_page_token: next, range_end: cover })
}

// ── 매체 G · M 캠페인 예산(뒤 순서 12 · docs/spec/api.md 「캠페인 예산」) ──

/** 그 계정의 캠페인(어제 데이터의 캠페인 — G 6개 · M 4개로 늘 같음) */
function campaignsOf(
  /** @type {string} */ source,
  /** @type {{ tenant: string, brand: string }} */ t,
  /** @type {number} */ now,
) {
  const day = addDays(kstDay(now), -1)
  return new Set(
    baseItems(source, t.tenant, t.brand, day, now).map((x) =>
      String(x.campaign_id),
    ),
  )
}

/** 처음 일 예산(원) — (고객사, 브랜드, 곳, 캠페인)을 씨앗으로 */
function budgetSeed(
  /** @type {string} */ source,
  /** @type {{ tenant: string, brand: string }} */ t,
  /** @type {string} */ campaign,
) {
  const [lo, hi] = BUDGET_RANGE[source]
  const r = rng(`${t.tenant}|${t.brand}|${source}|${campaign}|budget`)
  return intIn(r, lo / 10000, hi / 10000) * 10000
}

/** @param {Pick<Db, "mock_budget">} db @param {string} clientId @param {string} campaign @param {number} seed */
async function budgetNow(db, clientId, campaign, seed) {
  const row = await db.mock_budget.findUnique({
    where: {
      client_id_campaign_id: { client_id: clientId, campaign_id: campaign },
    },
  })
  return row
    ? { won: Number(row.amount_won), at: row.updated_at }
    : { won: seed, at: null }
}

/** G는 마이크로 · M은 원 */
const budgetBody = (
  /** @type {string} */ source,
  /** @type {string} */ campaign,
  /** @type {number} */ won,
  /** @type {Date | null} */ at,
) =>
  source === "ad-g"
    ? {
        campaign_id: campaign,
        daily_budget_micros: won * 1_000_000,
        updated_at: at?.toISOString() ?? null,
      }
    : {
        campaign_id: campaign,
        daily_budget: won,
        updated_at: at?.toISOString() ?? null,
      }

/**
 * GET · POST <곳>/…/campaigns/<캠페인>/budget
 * @param {Request} req
 * @param {string} source
 * @param {string} campaign
 */
async function budget(req, source, campaign) {
  const t = await authBearer(req, source, bearerErrors)
  const now = Date.now()
  if (!campaignsOf(source, t, now).has(campaign))
    throw reject(404, "campaign_not_found")
  const seed = budgetSeed(source, t, campaign)
  if (req.method === "GET") {
    const b = await budgetNow(t.db, t.clientId, campaign, seed)
    return json(200, budgetBody(source, campaign, b.won, b.at))
  }
  const key = req.headers.get("idempotency-key") ?? ""
  if (key.length < 1 || key.length > 64) throw reject(400, "invalid_request")
  /** @type {any} */
  let b
  try {
    b = await req.json()
  } catch {
    throw reject(400, "invalid_request")
  }
  const g = source === "ad-g"
  const amountRaw = g ? b?.daily_budget_micros : b?.daily_budget
  const expectedRaw = g ? b?.expected_micros : b?.expected
  if (!Number.isSafeInteger(amountRaw) || !Number.isSafeInteger(expectedRaw))
    throw reject(400, "invalid_request")
  const unit = g ? 1_000_000 : 1
  const bodyHash = sha256(
    JSON.stringify([campaign, amountRaw, expectedRaw]),
  ).toString("hex")
  /** @type {{ status: number, body: Record<string, unknown> }} */
  const out = await t.db.$transaction(async (tx) => {
    // 같은 계정의 예산 바꾸기는 차례로(같은 키 두 번 · 다른 키 동시 — 기대 값 비교가 겹치지 않게)
    // void를 돌려주는 함수는 $executeRaw로 — $queryRaw는 void 열을 읽지 못해 P2010(재현 R-080)
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`budget|${t.clientId}`}))`
    const prev = await tx.mock_budget_request.findUnique({
      where: { client_id_idem_key: { client_id: t.clientId, idem_key: key } },
    })
    if (prev) {
      if (prev.body_hash !== bodyHash)
        return {
          status: 422,
          body: { error: "idempotency_mismatch" },
          keep: false,
        }
      return {
        status: prev.status,
        body: /** @type {any} */ (prev.response),
        keep: false,
      }
    }
    const cur = await budgetNow(tx, t.clientId, campaign, seed)
    /** @type {{ status: number, body: Record<string, unknown> }} */
    let r
    const won = amountRaw / unit
    if (
      amountRaw % unit !== 0 ||
      won < BUDGET_LIMIT.min ||
      won > BUDGET_LIMIT.max ||
      won % BUDGET_LIMIT.step !== 0
    )
      r = { status: 422, body: { error: "budget_out_of_range" } }
    else if (
      armed(t.on, "budget_fail") &&
      (await fire(t.db, source, "budget_fail"))
    )
      r = { status: 502, body: { error: "budget_update_failed" } }
    else if (expectedRaw !== cur.won * unit)
      r = { status: 409, body: { error: "budget_changed" } }
    else {
      const at = new Date()
      await tx.mock_budget.upsert({
        where: {
          client_id_campaign_id: {
            client_id: t.clientId,
            campaign_id: campaign,
          },
        },
        create: {
          client_id: t.clientId,
          campaign_id: campaign,
          amount_won: BigInt(won),
          updated_at: at,
        },
        update: { amount_won: BigInt(won), updated_at: at },
      })
      r = {
        status: 200,
        body: {
          ...budgetBody(source, campaign, won, at),
          [g ? "previous_micros" : "previous"]: cur.won * unit,
          request_id: `${source}-${randomInt(1 << 30).toString(36)}-${at.getTime().toString(36)}`,
        },
      }
    }
    await tx.mock_budget_request.create({
      data: {
        idem_key: key,
        client_id: t.clientId,
        campaign_id: campaign,
        body_hash: bodyHash,
        status: r.status,
        response: /** @type {any} */ (r.body),
      },
    })
    return r
  })
  return json(out.status, out.body)
}

const BUDGET_PATH =
  /^(ad-g)\/campaigns\/([A-Za-z0-9-]{1,40})\/budget$|^(ad-m)\/v1\/campaigns\/([A-Za-z0-9-]{1,40})\/budget$/

/**
 * 예산 경로면 그 처리 — 아니면 null
 * @param {Request} req
 * @param {string[]} path
 */
export function budgetRoute(req, path) {
  const m = BUDGET_PATH.exec(path.join("/"))
  if (!m || (req.method !== "GET" && req.method !== "POST")) return null
  return () => budget(req, m[1] ?? m[3], m[2] ?? m[4])
}

/**
 * (곳, 방법, 경로) → 처리
 * @type {Record<string, (req: Request) => Promise<Response>>}
 */
export const ROUTES = {
  "POST mall-p/oauth/token": mallPToken,
  "GET mall-p/v1/orders": mallPOrders,
  "GET mall-c/api/sales": mallCSales,
  "GET mall-o/settlements": mallOSettlements,
  "POST mall-l/v2/session": mallLSession,
  "GET mall-l/v2/orders": mallLOrders,
  "POST ad-g/oauth/token": adGToken,
  "POST ad-g/oauth/introspect": adGIntrospect,
  "GET ad-g/reports/daily": adGDaily,
  "POST ad-m/v1/token": adMToken,
  "GET ad-m/v1/insights": adMInsights,
}
