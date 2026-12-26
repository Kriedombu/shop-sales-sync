// SC-2 통합 매출 · 내보내기의 조건(주소 쿼리 → 조건 · DB 없음). docs/spec/screens.md SC-2 · api.md 「내보내기 주소」 · E31
// 기간은 한국 날짜 [시작, 끝](끝 포함 · 31일까지). 기본은 어제 · 추이는 한 날이면 그날까지 7일
import { isStrictDay } from "../settings/rules"

export const MAX_DAYS = 31
export const COMPARES = ["prev", "yoy", "none"] as const
export const GROUPS = ["day", "week", "month"] as const
export const VATS = ["incl", "excl"] as const
export const STATUSES = ["normal", "cancelled"] as const
/** 내보내기 표(docs/spec/api.md 「내보내기 주소」) — 화면의 표 넷과 같은 이름 */
export const SALES_TABLES = ["channels", "ads", "daily", "products"] as const
export type SalesTable = (typeof SALES_TABLES)[number]
/** 표 줄 순서 — 채널별은 매출 큰 순 · 매체별은 광고비 큰 순(같으면 들어온 순서 = 곳 코드 순 · 시안 B).
 *  화면 · 파일 · 상태 견본이 모두 이 함수로(T-53 파일 숫자 = 화면 숫자) */
export const byLargest = <T>(rows: readonly T[], v: (r: T) => number) =>
  [...rows].sort((a, b) => v(b) - v(a))

export type SalesQuery = {
  from: string
  to: string
  brand: string
  compare: (typeof COMPARES)[number]
  group: (typeof GROUPS)[number]
  vat: (typeof VATS)[number]
  campaign: string | null
  /** 상품 코드 · 「상품 정보 없음」은 none */
  product: string | null
  status: (typeof STATUSES)[number] | null
}

export type Params = Record<string, string | string[] | undefined>

const DAY = 86_400_000
export const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY,
  ) + 1
/** 시각 → 한국 날짜 */
export const kstToday = (now = Date.now()) =>
  new Date(now + 9 * 3600_000).toISOString().slice(0, 10)

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const pick = <T extends string>(
  v: string | undefined,
  list: readonly T[],
  fallback: T,
): T | null =>
  v === undefined || v === ""
    ? fallback
    : list.includes(v as T)
      ? (v as T)
      : null
/** 거르기 값: 영문 · 숫자 · 하이픈 · 밑줄 40자까지(코드만 — 이름이 아님) */
const key = (v: string | undefined) =>
  v === undefined || v === ""
    ? undefined
    : /^[A-Za-z0-9_-]{1,40}$/.test(v)
      ? v
      : null

export type ParseError = "range" | "order" | "too_long" | "future" | "value"

/**
 * 주소 쿼리 → 조건. 틀리면 까닭 하나(내보내기는 400 · 화면은 기본으로 돌아가며 알림).
 * 브랜드는 all · 브랜드 ID(있는지는 읽기 층이 봄 — 모르는 브랜드는 0원)
 */
export function parseSalesQuery(
  params: Params,
  today = kstToday(),
): { ok: true; value: SalesQuery } | { ok: false; error: ParseError } {
  const yesterday = addDays(today, -1)
  const fromRaw = one(params.from)
  const toRaw = one(params.to)
  const to = toRaw === undefined || toRaw === "" ? yesterday : toRaw
  const from = fromRaw === undefined || fromRaw === "" ? to : fromRaw
  if (!isStrictDay(from) || !isStrictDay(to))
    return { ok: false, error: "range" }
  if (from > to) return { ok: false, error: "order" }
  if (to > today) return { ok: false, error: "future" }
  if (daysBetween(from, to) > MAX_DAYS) return { ok: false, error: "too_long" }
  const brand = one(params.brand) ?? "all"
  const compare = pick(one(params.compare), COMPARES, "prev")
  const group = pick(one(params.group), GROUPS, "day")
  const vat = pick(one(params.vat), VATS, "incl")
  const status = one(params.status)
  const campaign = key(one(params.campaign))
  const product = key(one(params.product))
  if (
    !/^(all|[a-z0-9]{1,16})$/.test(brand) ||
    !compare ||
    !group ||
    !vat ||
    campaign === null ||
    product === null ||
    (status !== undefined &&
      status !== "" &&
      !STATUSES.includes(status as never))
  )
    return { ok: false, error: "value" }
  return {
    ok: true,
    value: {
      from,
      to,
      brand,
      compare,
      group,
      vat,
      campaign: campaign ?? null,
      product: product ?? null,
      status: status ? (status as SalesQuery["status"]) : null,
    },
  }
}

/** 더 거르기 칸 — 기간 · 브랜드 · 비교 · 묶음 · 부가세를 뺀 SalesQuery 칸 모두(새 칸을 더하면 FILTER_SIDE에서 쪽을 정해야 타입 검사가 지나감) */
export type FilterKey = Exclude<
  keyof SalesQuery,
  "from" | "to" | "brand" | "compare" | "group" | "vat"
>

/**
 * 거르기마다 걸리는 쪽(R-349 · R-364): 캠페인은 광고비에만(매출을 캠페인에 나눌 수 없음) · 상품 · 주문 상태는 매출에만(광고비를 상품 · 주문 상태로 나눌 수 없음).
 * 하나라도 켜져 있으면 매출과 광고비를 섞은 지표(MIXED_METRICS)는 내지 않는다 — 내면 「전체 매출 ÷ 캠페인 하나의 광고비」 · 「취소 매출 0원 − 전체 광고비」가 됨
 */
export const FILTER_SIDE = {
  campaign: "ad",
  product: "sales",
  status: "sales",
} as const satisfies Record<FilterKey, "sales" | "ad">

/** 켜진 거르기 가운데 첫째(까닭 한 줄에 씀) · 없으면 null */
export function oneSidedOf(q: Pick<SalesQuery, FilterKey>): FilterKey | null {
  return (Object.keys(FILTER_SIDE) as FilterKey[]).find((k) => q[k]) ?? null
}

/** 쪽마다 걸린 거르기 — 거르지 않은 쪽 칸에만 「고른 브랜드 전체」라고 밝힘(둘 다 걸리면 둘 다 밝히지 않음) */
export function filtersOn(
  q: Pick<SalesQuery, FilterKey>,
): Record<"sales" | "ad", FilterKey[]> {
  const on = (side: "sales" | "ad") =>
    (Object.keys(FILTER_SIDE) as FilterKey[]).filter(
      (k) => FILTER_SIDE[k] === side && q[k],
    )
  return { sales: on("sales"), ad: on("ad") }
}
export const MIXED_METRICS = ["roas", "simple_profit", "net_profit"] as const

/** 지표 칸 여덟 */
export type MetricKey =
  | "sales"
  | "ad_cost"
  | "roas"
  | "simple_profit"
  | "net_profit"
  | "contribution"
  | "breakeven_roas"
  | "reported_roas"

/**
 * 지표마다 쓰는 쪽(R-366 — 블랙박스 7회차): 그 쪽에 받은 줄이 없으면 그 지표는 0원으로 셈하지 않고 「—」와 그 쪽 까닭.
 * 오늘 하루처럼 매출 줄은 있고 광고 줄은 아직 없을 때 광고비 「0원 ▼100%」 · 간이 손익 = 매출이 되던 것을 막는다.
 * 지표를 더하면 이 표에 쪽을 정하지 않는 한 타입 검사가 막는다 · 둘 다 쓰는 것 = MIXED_METRICS(단위 시험이 견줌)
 */
export const METRIC_SIDES = {
  sales: ["sales"],
  ad_cost: ["ad"],
  roas: ["sales", "ad"],
  simple_profit: ["sales", "ad"],
  net_profit: ["sales", "ad"],
  contribution: ["sales"],
  breakeven_roas: ["sales"],
  reported_roas: ["ad"],
} as const satisfies Record<MetricKey, readonly ("sales" | "ad")[]>

/** 받은 줄이 없는 쪽(지표가 쓰는 쪽 가운데 첫째) · 다 있으면 null */
export function missingSideOf(
  m: MetricKey,
  has: Record<"sales" | "ad", boolean>,
): "sales" | "ad" | null {
  return METRIC_SIDES[m].find((k) => !has[k]) ?? null
}

/**
 * 곳 줄의 상태 칸(화면 표 · 내보내기 파일이 같은 함수 — T-53 · R-366).
 * 받은 줄이 있으면 작업 상태 — 정상이어도 반영 기준이 고른 기간 끝보다 앞이면 「반영 전」(README 시나리오 ①).
 * 받은 줄이 없으면 까닭 하나: 끝내 실패 · 반영 전 · 거르기에 걸림 · 데이터 없음(R-359).
 * 앞에는 파일이 작업 상태만 써서 화면 「반영 전 · 데이터 없음」 줄이 파일에는 「정상」으로 나갔다
 */
export type SourceStatusKey = "ok" | "running" | "retry" | "failed"
export type RowState =
  SourceStatusKey | "notYet" | "none" | "product" | "campaign"
export function rowStateOf(
  r: { hasData: boolean; status: SourceStatusKey; reflected: string | null },
  q: Pick<SalesQuery, "from" | "to" | "product" | "campaign">,
  filter: "product" | "campaign",
): RowState {
  if (r.hasData)
    return r.status === "ok" && r.reflected !== null && r.reflected < q.to
      ? "notYet"
      : r.status
  if (r.status === "failed") return "failed"
  if (r.reflected !== null && r.reflected < q.from) return "notYet"
  return q[filter] ? filter : "none"
}

/** 비교 기간: 바로 앞 같은 길이 · 지난해 같은 날짜(2월 29일은 28일) · 없음 */
export function comparePeriod(
  q: Pick<SalesQuery, "from" | "to" | "compare">,
): { from: string; to: string } | null {
  if (q.compare === "none") return null
  if (q.compare === "prev") {
    const n = daysBetween(q.from, q.to)
    return { from: addDays(q.from, -n), to: addDays(q.from, -1) }
  }
  const back = (d: string) => {
    const y = Number(d.slice(0, 4)) - 1
    const md = d.slice(5)
    return md === "02-29" ? `${y}-02-28` : `${y}-${md}`
  }
  return { from: back(q.from), to: back(q.to) }
}

/** 미리 정한 기간(오늘에서 셈) — 화면의 기간 고르기 */
export function presetsOf(today: string) {
  const yesterday = addDays(today, -1)
  return {
    yesterday: { from: yesterday, to: yesterday },
    d7: { from: addDays(yesterday, -6), to: yesterday },
    d30: { from: addDays(yesterday, -29), to: yesterday },
    month: {
      from: `${yesterday.slice(0, 7)}-01`,
      to: yesterday,
    },
  }
}

/** 추이 기간: 한 날을 고르면 그날까지 7일 · 여러 날이면 그 기간 */
export function trendPeriod(q: Pick<SalesQuery, "from" | "to">) {
  return q.from === q.to
    ? { from: addDays(q.to, -6), to: q.to }
    : { from: q.from, to: q.to }
}

/** 주소 쿼리로 되돌림(링크 · 내보내기 주소) — 기본값은 뺌 */
export function toSearch(q: SalesQuery, today = kstToday()): string {
  const p = new URLSearchParams()
  const yesterday = addDays(today, -1)
  if (q.to !== yesterday || q.from !== q.to) {
    p.set("from", q.from)
    p.set("to", q.to)
  }
  if (q.brand !== "all") p.set("brand", q.brand)
  if (q.compare !== "prev") p.set("compare", q.compare)
  if (q.group !== "day") p.set("group", q.group)
  if (q.vat !== "incl") p.set("vat", q.vat)
  if (q.campaign) p.set("campaign", q.campaign)
  if (q.product) p.set("product", q.product)
  if (q.status) p.set("status", q.status)
  const s = p.toString()
  return s ? `?${s}` : ""
}

// ── 숫자 도우미(정수 원 · 반올림은 0.5를 0에서 먼 쪽으로 — PostgreSQL numeric round와 같음) ──

/** 나눗셈 반올림(BigInt) */
export function divRound(n: bigint, d: bigint): bigint {
  if (d === 0n) throw new Error("0으로 나눔")
  const neg = n < 0n !== d < 0n
  const a = n < 0n ? -n : n
  const b = d < 0n ? -d : d
  const q = (a * 2n + b) / (b * 2n)
  return neg ? -q : q
}

/** 부가세 제외(REQ-32): round(값 ÷ 1.1) = round(값 × 10 ÷ 11) */
export const vatExcl = (won: bigint) => divRound(won * 10n, 11n)

/** 비율 소수 둘째 자리(문자열 「3.25」) · 분모 0 이하면 null */
export function ratio2(n: bigint, d: bigint): string | null {
  if (d <= 0n) return null
  const x = divRound(n * 100n, d)
  const sign = x < 0n ? "-" : ""
  const a = x < 0n ? -x : x
  return `${sign}${a / 100n}.${String(a % 100n).padStart(2, "0")}`
}

/** 증감 %(소수 첫째 자리 · 문자열 「12.5」) · 비교 값이 0이거나 없으면 null */
export function changePct(cur: bigint, prev: bigint | null): string | null {
  if (prev === null || prev === 0n) return null
  const x = divRound((cur - prev) * 1000n, prev < 0n ? -prev : prev)
  const sign = x < 0n ? "-" : ""
  const a = x < 0n ? -x : x
  return `${sign}${a / 10n}.${a % 10n}`
}

/**
 * 반영 기준 — 곳마다 다 받은 마지막 날 가운데 가장 이른 날(머리 「○○까지 반영」 · 잠정 띠 · 수집 상태 칸이 함께 씀 · R-354).
 * 둘이 따로 세던 때 머리는 가장 이른 날, 수집 상태 칸은 가장 늦은 날을 적어 한 화면에 반영 기준이 둘로 보였다.
 * slowest: 가장 이른 날인 곳 이름(곳마다 날이 다를 때만) · latest: 가장 늦은 날
 */
export function reflectedOfSources(
  rows: readonly { name: string; reflected: string | null }[],
): { earliest: string | null; latest: string | null; slowest: string[] } {
  const days = rows
    .map((r) => r.reflected)
    .filter((x): x is string => x !== null)
    .sort()
  const earliest = days[0] ?? null
  const latest = days.at(-1) ?? null
  const slowest =
    earliest !== null && latest !== null && latest > earliest
      ? rows.filter((r) => r.reflected === earliest).map((r) => r.name)
      : []
  return { earliest, latest, slowest }
}

/**
 * 고른 기간이 반영 기준(다 받은 마지막 날) 뒤에 걸치는지 — 머리 띠 · 칸 증감 · 일별 표 「잠정」이 함께 씀
 * none: 다 받음 · tail: 뒤쪽만 받는 중 · all: 기간 전체가 받는 중(오늘 하루 · 0 – 06시의 「어제」 — R-330의 빈틈 R-341)
 */
export function pendingOf(
  reflected: string | null,
  from: string,
  to: string,
): "none" | "tail" | "all" {
  if (reflected === null || to <= reflected) return "none"
  return from > reflected ? "all" : "tail"
}

/**
 * 추이 한 줄(일 · 주 · 월 묶음)의 「잠정」 — 매출은 반영 기준 뒤 날이 들면(받는 중) · 광고비는 매체가 준 잠정 값이거나 오늘이 들면(R-341).
 * 화면 일별 표 · 그래프(숨은 표 · 툴팁) · 내보낸 파일이 이 함수 하나로 가른다(R-367 — 고치기 전에는 화면만 매출 잠정을 셌다)
 */
export function trendMarks(
  r: { from: string; to: string; provisional: boolean },
  reflected: string | null,
): { sales: boolean; ad: boolean } {
  return {
    sales: pendingOf(reflected, r.from, r.to) !== "none",
    ad: r.provisional,
  }
}
