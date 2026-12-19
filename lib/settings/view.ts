// SC-7 비용 · 목표 · SC-9 멤버 · 역할 화면이 그릴 것(docs/spec/screens.md 「SC-7 · SC-9 상태」 · W7 시안 D-022 · D-023)
// - 칸마다 따로 읽어 한 칸이 실패해도 다른 칸은 보인다(오류 상태: 그 칸만 다시 시도)
// - 시각 글은 여기서 만든다(kui dateTimeText — 서버 · 견본이 같은 글)
import { dateText, dateTimeText } from "kriedombu-ui"
import type { Session } from "../auth/session-core"
import { addDays, kstToday, ratio2, type Params } from "../sales/query"
import * as R from "../sales/read"
import type { Part } from "../sales/view"
import {
  COST_KINDS,
  HISTORY_PAGE,
  type CostKind,
  type MemberRole,
} from "./rules"
import {
  listCosts,
  listInvites,
  listMembers,
  listTargets,
  type MemberRow,
} from "./write"

const part = async <T>(what: string, p: Promise<T>): Promise<Part<T>> => {
  try {
    return { ok: true, data: await p }
  } catch (e) {
    console.error(`설정 ${what} 읽기 실패`, e)
    return { ok: false }
  }
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const pageOf = (v: string | string[] | undefined) => {
  const n = Number(one(v))
  return Number.isInteger(n) && n > 0 ? n : 1
}
/** 「10.5000」 → 「10.5」 · 「3000.0000」 → 「3000」 */
const plain = (v: string) => String(Number(v))

// ── SC-7 ──

export type CostTab = CostKind | "targets"
export const COST_TABS: readonly CostTab[] = [...COST_KINDS, "targets"]

export type CostLineView = {
  /** 대상 코드(곳 코드 · 브랜드 id) */
  target: string
  name: string
  /** 오늘 적용되는 값(「10.5」) · 넣은 적 없으면 null */
  now: string | null
  from: string | null
}
export type CostChangeView = {
  id: string
  from: string
  target: string
  value: string
  /** 그 앞 적용 시작일의 값(「9.5% → 8.8%」) · 처음이면 null */
  prev: string | null
  by: string
  at: string
}
export type CostKindView = {
  lines: CostLineView[]
  history: { total: number; rows: CostChangeView[] }
}
export type BreakevenView = {
  from: string
  to: string
  rows: {
    brand: string
    name: string
    /** 공헌이익률 %(「19.0」) */
    margin: string | null
    roas: string | null
    why: "ok" | "noSales" | "loss"
  }[]
}
export type TargetLineView = {
  id: string
  month: string
  brand: string
  brandName: string
  sales: string | null
  ad: string | null
  roas: string | null
  /** 매출 실적(원) — 지난 달 · 이번 달만 */
  actual: string | null
  /** 매출 진도 % · 시작 전이면 null */
  progress: number | null
  started: boolean
}
export type CostsViewData = {
  today: string
  role: MemberRole
  tab: CostTab
  page: number
  /** 비용을 하나라도 넣었는지(빈 상태) */
  anyCost: boolean
  breakeven: Part<BreakevenView | null>
  kinds: Part<Record<CostKind, CostKindView>>
  targets: Part<TargetLineView[]>
  brands: { id: string; name: string }[]
  /** 목표 넣기 달 고르기(지난 달 - 11달 뒤) */
  months: string[]
}

const monthAdd = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}
const monthEnd = (month: string) => addDays(`${monthAdd(month, 1)}-01`, -1)

export async function loadCosts(
  s: Session,
  params: Params,
  now = Date.now(),
): Promise<CostsViewData> {
  const db = s.db
  const today = kstToday(now)
  const yesterday = addDays(today, -1)
  const thisMonth = today.slice(0, 7)
  const tabParam = one(params.tab) as CostTab | undefined
  const tab = tabParam && COST_TABS.includes(tabParam) ? tabParam : "fee_rate"
  const page = pageOf(params.page)
  const when = (t: Date) =>
    dateTimeText(t.toISOString(), { style: "short", today })

  const [brands, sources] = await Promise.all([
    R.brands(db).catch(() => []),
    db.$queryRaw<{ code: string; name: string }[]>`
      SELECT code, display_name AS name FROM source WHERE kind = 'sales' ORDER BY code`.catch(
      () => [],
    ),
  ])
  const nameOf = new Map<string, string>([
    ...brands.map((b) => [b.id, b.name] as const),
    ...sources.map((x) => [x.code, x.name] as const),
  ])

  const costs = await part("비용", listCosts(db))
  const anyCost = costs.ok ? costs.data.length > 0 : true

  const kinds: Part<Record<CostKind, CostKindView>> = costs.ok
    ? {
        ok: true,
        data: Object.fromEntries(
          COST_KINDS.map((kind) => {
            const mine = costs.data.filter((c) => c.kind === kind)
            const targets =
              kind === "fee_rate"
                ? sources
                : brands.map((b) => ({ code: b.id, name: b.name }))
            const lines = targets.map((t): CostLineView => {
              // listCosts는 적용 시작일 늦은 것부터 — 오늘 이하 가운데 첫 줄이 지금 값
              const cur = mine.find(
                (c) => c.target === t.code && c.effectiveFrom <= today,
              )
              return {
                target: t.code,
                name: t.name,
                now: cur ? plain(cur.value) : null,
                from: cur?.effectiveFrom ?? null,
              }
            })
            const changes = [...mine].sort(
              (a, b) =>
                b.createdAt.getTime() - a.createdAt.getTime() ||
                b.effectiveFrom.localeCompare(a.effectiveFrom),
            )
            const p = kind === tab ? page : 1
            return [
              kind,
              {
                lines,
                history: {
                  total: changes.length,
                  rows: changes
                    .slice((p - 1) * HISTORY_PAGE, p * HISTORY_PAGE)
                    .map((c) => ({
                      id: `${c.target}:${c.effectiveFrom}`,
                      from: c.effectiveFrom,
                      target: nameOf.get(c.target) ?? c.target,
                      value: plain(c.value),
                      prev: (() => {
                        const before = mine.find(
                          (x) =>
                            x.target === c.target &&
                            x.effectiveFrom < c.effectiveFrom,
                        )
                        return before ? plain(before.value) : null
                      })(),
                      by: c.createdBy,
                      at: when(c.createdAt),
                    })),
                },
              },
            ]
          }),
        ) as Record<CostKind, CostKindView>,
      }
    : { ok: false }

  const from = addDays(today, -30)
  const breakeven = await part(
    "손익분기",
    (async (): Promise<BreakevenView | null> => {
      if (!anyCost) return null
      const rows = await Promise.all(
        brands.map(async (b) => {
          const t = await R.totals(
            db,
            { brand: b.id, campaign: null, product: null, status: null },
            { from, to: yesterday },
          )
          const contribution = t.sales - t.cogs - t.fee - t.shipping
          if (t.sales === 0n)
            return {
              brand: b.id,
              name: b.name,
              margin: null,
              roas: null,
              why: "noSales" as const,
            }
          const margin = ratio2(contribution * 100n, t.sales)
          const roas = contribution > 0n ? ratio2(t.sales, contribution) : null
          return {
            brand: b.id,
            name: b.name,
            margin: margin === null ? null : margin.replace(/(\.\d)\d$/, "$1"),
            roas,
            why: contribution > 0n ? ("ok" as const) : ("loss" as const),
          }
        }),
      )
      return { from, to: yesterday, rows }
    })(),
  )

  const lastMonth = monthAdd(thisMonth, -1)
  const targets = await part(
    "목표",
    (async (): Promise<TargetLineView[]> => {
      const rows = await listTargets(db, `${lastMonth}-01`, 14)
      const keys = [...new Set(rows.map((r) => `${r.month}:${r.brand}`))]
      return Promise.all(
        keys.map(async (id) => {
          const [month, brand] = id.split(":")
          const mine = rows.filter(
            (r) => r.month === month && r.brand === brand,
          )
          const val = (m: "sales" | "ad_cost" | "roas") => {
            const v = mine.find((r) => r.metric === m)?.value
            return v === undefined ? null : plain(v)
          }
          const sales = val("sales")
          const started = `${month}-01` <= yesterday
          let actual: string | null = null
          let progress: number | null = null
          if (started && month >= lastMonth) {
            const to = monthEnd(month) < yesterday ? monthEnd(month) : yesterday
            const t = await R.totals(
              db,
              { brand, campaign: null, product: null, status: null },
              { from: `${month}-01`, to },
            )
            actual = String(t.sales)
            if (sales !== null && Number(sales) > 0)
              progress = Math.round((Number(t.sales) * 100) / Number(sales))
          }
          return {
            id,
            month,
            brand,
            brandName: nameOf.get(brand) ?? brand,
            sales,
            ad: val("ad_cost"),
            roas: val("roas"),
            actual,
            progress,
            started,
          }
        }),
      )
    })(),
  )

  return {
    today,
    role: s.role,
    tab,
    page,
    anyCost,
    breakeven,
    kinds,
    targets,
    brands,
    months: Array.from({ length: 13 }, (_, i) => monthAdd(lastMonth, i)),
  }
}

// ── SC-9 ──

export type MemberView = Omit<MemberRow, "lastSeenAt" | "createdAt"> & {
  seen: string | null
}
export type InviteView = {
  id: string
  name: string
  role: MemberRole
  by: string
  until: string
  expired: boolean
}
export type MembersViewData = {
  today: string
  role: MemberRole
  me: string
  page: number
  q: string
  roleFilter: MemberRole | null
  /** 거르지 않은 멤버 수(머리 글) */
  total: number | null
  members: Part<{ rows: MemberView[]; total: number }>
  invites: Part<InviteView[]>
}

export async function loadMembers(
  s: Session,
  params: Params,
  now = Date.now(),
): Promise<MembersViewData> {
  const today = kstToday(now)
  const page = pageOf(params.page)
  const q = (one(params.q) ?? "").slice(0, 40)
  const r = one(params.role)
  const roleFilter = r === "admin" || r === "viewer" ? r : null
  const when = (t: Date) =>
    dateTimeText(t.toISOString(), { style: "short", today })
  const filtered = q !== "" || roleFilter !== null
  const [members, all, invites] = await Promise.all([
    part(
      "멤버",
      listMembers(s.db, page, { q, role: roleFilter ?? undefined }).then(
        (m) => ({
          total: m.total,
          rows: m.rows.map((x) => ({
            id: x.id,
            name: x.name,
            role: x.role,
            kind: x.kind,
            seen: x.lastSeenAt ? when(x.lastSeenAt) : null,
          })),
        }),
      ),
    ),
    filtered
      ? listMembers(s.db, 1)
          .then((m) => m.total)
          .catch(() => null)
      : Promise.resolve(null),
    part(
      "대기 중 초대",
      listInvites(s.db, new Date(now)).then((rows) =>
        rows.map((i) => ({
          id: i.id,
          name: i.name,
          role: i.role,
          by: i.createdBy,
          until: dateText(i.expiresAt.toISOString(), {
            style: "monthDay",
            today,
          }),
          expired: i.expired,
        })),
      ),
    ),
  ])
  return {
    today,
    role: s.role,
    me: s.operatorId,
    page,
    q,
    roleFilter,
    total: filtered ? all : members.ok ? members.data.total : null,
    members,
    invites,
  }
}
