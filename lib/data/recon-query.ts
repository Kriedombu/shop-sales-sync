// SC-11 입금 대조 — 화면(클라이언트)과 서버가 함께 쓰는 순수 값 · 주소 거르기(DB · Prisma를 가져오지 않음)
// DB 읽기는 lib/data/recon.ts(이 파일을 다시 내보냄) · 꼴 묶음은 docs/spec/data-model.md 「꼴 묶음」
import { addDays, isDay, kstDay } from "../collect/time.mjs"

export const RECON_PAGE_SIZE = 20
/** 기간(지급 예정일 기준 — 정산서 없는 입금은 입금일) · 기본 지난 30일 · 최대 90일(명세 SC-11) */
export const RECON_DEFAULT_DAYS = 30
export const RECON_MAX_DAYS = 90
/** 이어 붙이기 후보 범위(명세 SC-11.3 「지난 30일」) · 한 번에 보이는 후보 수 */
export const LINK_DAYS = 30
export const LINK_CANDIDATES = 20

export const RECON_TABS = [
  "mismatch",
  "waiting",
  "matched",
  "resolved",
  "all",
] as const
export type ReconTab = (typeof RECON_TABS)[number]

/** 안 맞음(처리 대상) — lib/recon/rules.mjs OPEN_STATUSES와 같음(시험이 견줌) */
export const OPEN_KINDS = [
  "missing",
  "amount_diff",
  "duplicate",
  "ambiguous",
  "no_statement",
] as const
export type OpenKind = (typeof OPEN_KINDS)[number]

export type ReconStatus = OpenKind | "matched" | "late" | "waiting"

/** 판매 곳(정산서 곳의 판매 곳 — 거르기 값) */
export const RECON_SOURCES = ["mall-p", "mall-c", "mall-o", "mall-l"] as const

/** 정산서 곳을 이 날 수(한국 날짜) 넘게 받지 못하면 목록 위 경고(시안 W13 기본 · 결정 D-048) */
export const STALE_DAYS = 2

/** 정산서 곳마다 마지막으로 받은 시각(계정 여럿이면 가장 늦은 것) */
export type StatementSource = {
  code: string
  name: string
  mallName: string | null
  at: string | null
}

/** 받지 못한 날 수가 STALE_DAYS 이상인 정산서 곳 — 한 번도 받지 않은 곳은 「마지막으로 받은 시각」이 알림 */
export function staleSources(
  list: readonly StatementSource[],
  today: string,
): (StatementSource & { days: number })[] {
  return list.flatMap((s) => {
    const ms = s.at ? Date.parse(s.at) : NaN
    if (Number.isNaN(ms)) return []
    const days = daysBetween(kstDay(ms), today) - 1
    return days >= STALE_DAYS ? [{ ...s, days }] : []
  })
}

export type ReconQuery = {
  tab: ReconTab
  from: string
  to: string
  /** 미리 정한 기간 이름(주소에 없으면 custom) */
  preset: "d30" | "month" | "last" | "d90" | "custom"
  source: string | null
  brand: string | null
  kind: OpenKind | null
  page: number
  /** 서랍 — 건 ID */
  case: string | null
  /** 서랍 안 단계 */
  step: "resolve" | "link" | null
}

/** 미리 정한 기간 → [시작, 끝](끝은 오늘) */
export function presetRange(
  preset: Exclude<ReconQuery["preset"], "custom">,
  today: string,
): [string, string] {
  if (preset === "d90") return [addDays(today, -(RECON_MAX_DAYS - 1)), today]
  if (preset === "month") return [`${today.slice(0, 8)}01`, today]
  if (preset === "last") {
    const first = `${today.slice(0, 8)}01`
    const lastEnd = addDays(first, -1)
    return [`${lastEnd.slice(0, 8)}01`, lastEnd]
  }
  return [addDays(today, -(RECON_DEFAULT_DAYS - 1)), today]
}

const daysBetween = (a: string, b: string) =>
  Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000,
  ) + 1

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/**
 * 주소 → 거르기(모르는 값은 기본). 직접 고른 기간이 틀리면(꼴 · 차례 · 오늘 뒤 · 90일 넘음) 기본 기간으로 되돌리고
 * rejected에 고른 값을 남긴다(화면 「거절」 띠 — 명세 SC-11 최대 90일)
 */
export function reconQueryOf(
  sp: Record<string, string | string[] | undefined>,
  today: string,
): ReconQuery & { rejected: { from: string; to: string } | null } {
  const page = Number(one(sp.page))
  const tab = one(sp.tab) ?? ""
  const kind = one(sp.kind) ?? ""
  const source = one(sp.source) ?? ""
  const brand = one(sp.brand) ?? ""
  const presetRaw = one(sp.period) ?? ""
  const step = one(sp.step) ?? ""
  const caseId = one(sp.case) ?? ""
  let preset: ReconQuery["preset"] = (
    ["d30", "month", "last", "d90"] as const
  ).includes(presetRaw as "d30")
    ? (presetRaw as ReconQuery["preset"])
    : "d30"
  let [from, to] = presetRange(preset === "custom" ? "d30" : preset, today)
  let rejected: { from: string; to: string } | null = null
  const f = one(sp.from)
  const t = one(sp.to)
  if (f || t) {
    const okRange =
      !!f &&
      !!t &&
      isDay(f) &&
      isDay(t) &&
      f <= t &&
      t <= today &&
      daysBetween(f, t) <= RECON_MAX_DAYS
    if (okRange) {
      preset = "custom"
      from = f
      to = t
    } else rejected = { from: f ?? "", to: t ?? "" }
  }
  return {
    tab: (RECON_TABS as readonly string[]).includes(tab)
      ? (tab as ReconTab)
      : "mismatch",
    from,
    to,
    preset,
    source: (RECON_SOURCES as readonly string[]).includes(source)
      ? source
      : null,
    brand: /^[a-z0-9_-]{1,40}$/i.test(brand) ? brand : null,
    kind: (OPEN_KINDS as readonly string[]).includes(kind)
      ? (kind as OpenKind)
      : null,
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    case: /^[0-9a-f-]{36}$/i.test(caseId) ? caseId : null,
    step: step === "resolve" || step === "link" ? step : null,
    rejected,
  }
}

/** 거르기 → 주소 뒤(기본값은 뺌 · 서랍 · 단계는 over로) */
export function reconSearch(q: ReconQuery, over: Partial<ReconQuery> = {}) {
  const g = { ...q, ...over }
  const p = new URLSearchParams()
  if (g.tab !== "mismatch") p.set("tab", g.tab)
  if (g.preset === "custom") {
    p.set("from", g.from)
    p.set("to", g.to)
  } else if (g.preset !== "d30") p.set("period", g.preset)
  if (g.source) p.set("source", g.source)
  if (g.brand) p.set("brand", g.brand)
  if (g.kind) p.set("kind", g.kind)
  if (g.page > 1) p.set("page", String(g.page))
  if (g.case) p.set("case", g.case)
  if (g.case && g.step) p.set("step", g.step)
  const s = p.toString()
  return s ? `?${s}` : ""
}

/** 내보내기 주소(화면 거르기 그대로 · 탭은 status로) */
export function reconExportHref(q: ReconQuery) {
  const p = new URLSearchParams({ format: "csv", from: q.from, to: q.to })
  p.set("status", q.tab)
  if (q.source) p.set("source", q.source)
  if (q.brand) p.set("brand", q.brand)
  if (q.kind) p.set("kind", q.kind)
  return `/api/export/recon?${p.toString()}`
}

/** 건이 어느 탭에 드는지(꼴 묶음) */
export function tabOf(
  status: ReconStatus,
  resolved: boolean,
): Exclude<ReconTab, "all"> {
  if ((OPEN_KINDS as readonly string[]).includes(status))
    return resolved ? "resolved" : "mismatch"
  if (status === "waiting") return "waiting"
  return "matched"
}
