// SC-7 비용 · 목표 · SC-9 멤버 · SC-2 지표 칸의 입력 검사(DB 없음 — 단위 시험이 그대로 부른다)
// 범위는 docs/spec/data-model.md 「비용 · 목표」 · 예외 E30 · api.md 「Server Actions」
// 틀리면 칸마다 까닭 코드를 돌려준다 — 화면 글은 app/copy.ts가 코드로 고른다

export const COST_KINDS = ["fee_rate", "cogs_rate", "shipping_won"] as const
export type CostKind = (typeof COST_KINDS)[number]
export const TARGET_METRICS = ["sales", "ad_cost", "roas"] as const
export type TargetMetric = (typeof TARGET_METRICS)[number]
export const ROLES = ["admin", "viewer"] as const
export type MemberRole = (typeof ROLES)[number]

/** SC-2 지표 칸(REQ-24). 순서가 기본 순서 */
export const TILE_IDS = [
  "sales",
  "ad_cost",
  "roas",
  "simple_profit",
  "net_profit",
  "contribution",
  "breakeven_roas",
  "target",
  "reported_roas",
] as const
export type TileId = (typeof TILE_IDS)[number]
export type Tile = { id: TileId; pinned: boolean }
/** 담당자가 고른 적 없을 때: 시안 B의 여덟 칸(와이어프레임 판정 D-015 「여덟 칸 한 묶음 — 1280 4 + 4」 · 여섯이면 4 + 2로 끊김).
 *  매체 보고 광고 대비 매출은 매체별 표에 있고(REQ-29) 칸은 고르기 창에서 켠다 */
export const DEFAULT_TILES: Tile[] = TILE_IDS.filter(
  (id) => id !== "reported_roas",
).map((id) => ({ id, pinned: false }))

export const SHIPPING_MAX_WON = 1_000_000
export const INVITE_NAME_MAX = 40
export const INVITE_TTL_DAYS = 7
/** 비용을 한꺼번에 넣는 줄 수 한도(표 저장 · 엑셀 · CSV) */
export const COST_ROWS_MAX = 500
/** 한 쪽 줄 수 — 멤버 목록 · 비용 바뀐 내역(명세 「많음」 20줄씩) */
export const MEMBERS_PAGE = 20
export const HISTORY_PAGE = 20

export type FieldError = {
  field: string
  code: "required" | "format" | "range" | "unknown" | "duplicate"
  /** 한꺼번에 넣을 때 몇째 줄(0부터) — 화면은 1부터 보인다 */
  row?: number
}
export type Parsed<T> =
  { ok: true; value: T } | { ok: false; errors: FieldError[] }

/** 엄격한 날짜 꼴 — 2026-02-31처럼 넘어가는 날은 틀림 */
export function isStrictDay(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const t = Date.parse(`${s}T00:00:00Z`)
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s
}

/** 달 꼴 YYYY-MM → 그 달 1일 */
export function monthStart(s: unknown): string | null {
  if (typeof s !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) return null
  return `${s}-01`
}

/** 소수 자리 수 */
const decimals = (n: number) => {
  const m = /\.(\d+)$/.exec(String(n))
  return m ? m[1].length : 0
}

const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v)

export type CostInput = {
  kind: CostKind
  target: string
  value: number
  effectiveFrom: string
}

/**
 * 비용(E30): 수수료율 · 원가율 0 이상 100 미만(%) · 소수 넷째 자리까지 · 배송비 0-1,000,000원 정수.
 * 대상(곳 · 브랜드)이 DB에 있는지는 쓰기 층이 본다
 */
export function parseCost(input: unknown): Parsed<CostInput> {
  const x = (input ?? {}) as Record<string, unknown>
  const errors: FieldError[] = []
  const kind = x.kind
  if (!COST_KINDS.includes(kind as CostKind))
    errors.push({ field: "kind", code: "unknown" })
  if (typeof x.target !== "string" || x.target === "")
    errors.push({ field: "target", code: "required" })
  const v = x.value
  if (!isNum(v)) errors.push({ field: "value", code: "format" })
  else if (kind === "shipping_won") {
    if (!Number.isInteger(v) || v < 0 || v > SHIPPING_MAX_WON)
      errors.push({ field: "value", code: "range" })
  } else if (v < 0 || v >= 100 || decimals(v) > 4)
    errors.push({ field: "value", code: "range" })
  if (!isStrictDay(x.effectiveFrom))
    errors.push({ field: "effectiveFrom", code: "format" })
  if (errors.length) return { ok: false, errors }
  return {
    ok: true,
    value: {
      kind: kind as CostKind,
      target: x.target as string,
      value: v as number,
      effectiveFrom: x.effectiveFrom as string,
    },
  }
}

export type TargetInput = {
  brand: string
  month: string
  metric: TargetMetric
  value: number | null
}

/** 목표(E30): 매출 · 광고비는 원 정수 > 0 · 광고 대비 매출은 소수 둘째 자리까지 > 0 · null이면 지움 */
export function parseTarget(input: unknown): Parsed<TargetInput> {
  const x = (input ?? {}) as Record<string, unknown>
  const errors: FieldError[] = []
  if (typeof x.brand !== "string" || x.brand === "")
    errors.push({ field: "brand", code: "required" })
  const month = monthStart(x.month)
  if (!month) errors.push({ field: "month", code: "format" })
  const metric = x.metric
  if (!TARGET_METRICS.includes(metric as TargetMetric))
    errors.push({ field: "metric", code: "unknown" })
  const v = x.value
  if (v !== null) {
    if (!isNum(v)) errors.push({ field: "value", code: "format" })
    else if (v <= 0) errors.push({ field: "value", code: "range" })
    else if (
      metric === "roas"
        ? decimals(v) > 2 || v > 1000
        : !Number.isInteger(v) || v > 1e12
    )
      errors.push({ field: "value", code: "range" })
  }
  if (errors.length) return { ok: false, errors }
  return {
    ok: true,
    value: {
      brand: x.brand as string,
      month: month as string,
      metric: metric as TargetMetric,
      value: v as number | null,
    },
  }
}

export type InviteInput = { name: string; role: MemberRole }

/** 초대: 이름 앞뒤 공백을 뺀 1-40자(글자 단위) · 역할 둘 중 하나 */
export function parseInvite(input: unknown): Parsed<InviteInput> {
  const x = (input ?? {}) as Record<string, unknown>
  const errors: FieldError[] = []
  const name = typeof x.name === "string" ? x.name.trim() : ""
  const len = [...name].length
  if (len === 0) errors.push({ field: "name", code: "required" })
  else if (len > INVITE_NAME_MAX) errors.push({ field: "name", code: "range" })
  if (!ROLES.includes(x.role as MemberRole))
    errors.push({ field: "role", code: "unknown" })
  if (errors.length) return { ok: false, errors }
  return { ok: true, value: { name, role: x.role as MemberRole } }
}

/** 지표 칸: 1개 이상 · 모르는 칸 · 같은 칸 두 번은 틀림 */
export function parseTiles(input: unknown): Parsed<Tile[]> {
  const x = (input ?? {}) as Record<string, unknown>
  const list = x.tiles
  if (!Array.isArray(list) || list.length === 0)
    return { ok: false, errors: [{ field: "tiles", code: "required" }] }
  const seen = new Set<string>()
  const out: Tile[] = []
  for (const t of list) {
    const id = (t as Record<string, unknown>)?.id
    const pinned = (t as Record<string, unknown>)?.pinned
    if (!TILE_IDS.includes(id as TileId) || typeof pinned !== "boolean")
      return { ok: false, errors: [{ field: "tiles", code: "unknown" }] }
    if (seen.has(id as string))
      return { ok: false, errors: [{ field: "tiles", code: "duplicate" }] }
    seen.add(id as string)
    out.push({ id: id as TileId, pinned })
  }
  return { ok: true, value: out }
}

/** 저장된 지표 칸(DB jsonb)을 읽음 — 모르는 칸은 버리고 아무것도 없으면 기본 */
export function tilesOf(stored: unknown): Tile[] {
  const p = parseTiles({
    tiles: Array.isArray(stored)
      ? stored.filter((t) => TILE_IDS.includes((t as Tile)?.id))
      : [],
  })
  return p.ok ? p.value : DEFAULT_TILES
}
