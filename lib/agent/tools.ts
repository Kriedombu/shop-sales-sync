// 에이전트 도구(docs/spec/api.md 「AI 에이전트」 도구 표) — 모의 · 실제 모드가 같은 도구를 같은 고리로 부른다.
// - 모두 세션의 고객사 DB만 읽는다. 입력에 고객사가 없다(E50 — 다른 고객사를 말해도 읽을 수 없음)
// - 모델은 데이터를 바꾸는 도구를 갖지 않는다. 제안을 만드는 도구까지만이고, 실행은 관리자 승인 뒤 서버가 한다(README N7)
// - 입력이 틀리면 오류 글을 돌려준다(is_error — 모델이 고쳐 다시 부를 수 있음 · E43). 예상 못 한 실패(DB · 코드)는 던진다
//   → 고리가 실행을 tool_error로 끝낸다
// - 지표 숫자는 통합 매출과 같은 SQL 조각(lib/sales/read.ts salesRows · adRows · totals)으로 읽는다(T-51)
import { Prisma, type PrismaClient } from "@prisma/client"
import type { HttpCtx } from "../collect/http.mjs"
import { adRows, brands, salesRows, totals } from "../sales/read"
import { daysBetween, ratio2 } from "../sales/query"
import { isStrictDay } from "../settings/rules"
import {
  BUDGET_SOURCES,
  METRIC_MAX_DAYS,
  PROPOSAL,
  REASON_MAX,
} from "./config.mjs"
import { readBudget } from "./media.mjs"
import { findSpikes, type Spike } from "./spikes.mjs"

export const METRICS = ["sales", "ad_cost", "roas", "simple_profit"] as const
export type MetricKey = (typeof METRICS)[number]
export const METRIC_GROUPS = ["day", "channel", "campaign"] as const
export type ToolName = "read_metrics" | "find_spikes" | "propose_budget_change"

/** 근거 표 한 줄(도구 결과에서 옮김 — 화면 근거 표가 그대로 씀) */
export type Evidence = {
  tool: ToolName
  metric: MetricKey | "ad_cost_avg7"
  from: string
  to: string
  brand: string | null
  group: (typeof METRIC_GROUPS)[number] | null
  key: string | null
  label: string | null
  value: number | string | null
}

export type ToolCtx = {
  db: PrismaClient
  runId: string
  /** 한국 날짜 — 「어제」의 기준 */
  today: string
  http: HttpCtx
  now: () => number
}

export type ToolOut =
  | { ok: true; result: unknown; evidence: Evidence[] }
  | { ok: false; error: string }

const fail = (error: string): ToolOut => ({ ok: false, error })
const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10)

/** 도구 정의(strict — 모델이 꼴에 맞는 입력만 냄 · 값의 뜻은 서버가 다시 본다) */
// copy-check: 모델 지시문 — 도구 설명은 모델이 읽는 글이라 화면 글 규칙(합니다체)을 따르지 않음
export const TOOL_DEFS = [
  {
    name: "read_metrics",
    description:
      "이 고객사의 매출 · 광고비 지표를 읽는다. 통합 매출 화면과 같은 집계다. 기간은 한국 날짜 YYYY-MM-DD, 31일까지. " +
      "metrics: sales(매출) · ad_cost(광고비 · 부가세 포함) · roas(매출 ÷ 광고비) · simple_profit(매출 − 광고비). " +
      "group을 주면 날(day) · 곳(channel) · 캠페인(campaign)별 줄도 준다(캠페인별은 광고비만). brand는 브랜드 ID나 이름(없으면 모든 브랜드).",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        from: { type: "string", description: "시작 날짜 YYYY-MM-DD" },
        to: { type: "string", description: "끝 날짜 YYYY-MM-DD(포함)" },
        brand: { type: "string", description: "브랜드 ID나 이름" },
        metrics: {
          type: "array",
          items: { type: "string", enum: [...METRICS] },
        },
        group: { type: "string", enum: [...METRIC_GROUPS] },
      },
      required: ["from", "to", "metrics"],
      additionalProperties: false,
    },
  },
  {
    name: "find_spikes",
    description:
      "광고비가 급증한 캠페인을 찾는다. 기준: 그날 광고비 ≥ 앞 7일 평균 × 2.5 그리고 1만 원 이상(앞 7일 가운데 빠진 날이 있는 캠페인은 견주지 않음). " +
      "day를 주지 않으면 어제(한국 날짜). 결과마다 매체에서 읽은 지금 일 예산 budgetWon과 제안 금액 범위 proposalMinWon – proposalMaxWon을 준다(예산을 읽지 못하면 모두 null).",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        day: { type: "string", description: "견줄 날 YYYY-MM-DD(기본 어제)" },
      },
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "propose_budget_change",
    description:
      "어제 광고비가 급증한 캠페인의 일 예산 조정을 제안한다. 실행하지 않는다 — 관리자가 승인해야 서버가 매체 예산을 바꾼다. " +
      "proposedWon은 지금 예산의 0.3배 이상 1배 이하 · 1만 원 단위. 같은 캠페인에 대기 중 제안이 있으면 그 제안을 돌려준다.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        source: { type: "string", enum: [...BUDGET_SOURCES] },
        campaign: {
          type: "string",
          description: "캠페인 ID(find_spikes 결과)",
        },
        proposedWon: { type: "integer", description: "제안 일 예산(원)" },
        reason: { type: "string", description: "제안 까닭(300자까지)" },
      },
      required: ["source", "campaign", "proposedWon", "reason"],
      additionalProperties: false,
    },
  },
] as const

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v)

/** 브랜드 ID · 이름 → ID(없으면 null) */
async function brandOf(db: PrismaClient, v: unknown) {
  if (v === undefined || v === null || v === "" || v === "all")
    return { id: "all", name: null as string | null }
  if (typeof v !== "string") return null
  const list = await brands(db)
  const b = list.find((x) => x.id === v || x.name === v)
  return b ? { id: b.id, name: b.name } : null
}

const n = (v: bigint | null | undefined) => (v == null ? null : Number(v))

// ── read_metrics ──

async function readMetrics(ctx: ToolCtx, input: unknown): Promise<ToolOut> {
  if (!isObj(input)) return fail("입력이 객체가 아닙니다")
  const { from, to, metrics, group } = input
  if (!isStrictDay(from) || !isStrictDay(to))
    return fail("from · to는 YYYY-MM-DD 날짜여야 합니다")
  if (from > to) return fail("from이 to보다 늦습니다")
  if (to > ctx.today)
    return fail(`오늘(${ctx.today})보다 늦은 날은 데이터가 없습니다`)
  if (daysBetween(from, to) > METRIC_MAX_DAYS)
    return fail(`기간은 ${METRIC_MAX_DAYS}일까지입니다`)
  if (
    !Array.isArray(metrics) ||
    metrics.length === 0 ||
    metrics.some((m) => !METRICS.includes(m as MetricKey))
  )
    return fail(`metrics는 ${METRICS.join(" · ")} 가운데 하나 이상입니다`)
  const ms = [...new Set(metrics as MetricKey[])]
  if (
    group !== undefined &&
    !METRIC_GROUPS.includes(group as (typeof METRIC_GROUPS)[number])
  )
    return fail(`group은 ${METRIC_GROUPS.join(" · ")} 가운데 하나입니다`)
  const g = (group ?? null) as (typeof METRIC_GROUPS)[number] | null
  const brand = await brandOf(ctx.db, input.brand)
  if (!brand) return fail("그런 브랜드가 없습니다")
  const q = {
    brand: brand.id,
    campaign: null,
    product: null,
    status: null,
  }
  const p = { from, to }
  const t = await totals(ctx.db, q, p)
  const val = (m: MetricKey, sales: bigint | null, ad: bigint | null) =>
    m === "sales"
      ? n(sales)
      : m === "ad_cost"
        ? n(ad)
        : m === "roas"
          ? sales === null || ad === null
            ? null
            : ratio2(sales, ad)
          : sales === null || ad === null
            ? null
            : Number(sales - ad)
  // 받은 줄이 없는 쪽은 0원이 아니라 null(R-366 — 화면 지표 칸과 같은 규칙)
  const total = Object.fromEntries(
    ms.map((m) => [
      m,
      val(m, t.salesRows > 0 ? t.sales : null, t.adRows > 0 ? t.adCost : null),
    ]),
  )
  const ev = (
    m: MetricKey,
    value: number | string | null,
    key: string | null = null,
    label: string | null = null,
    f = from,
    tt = to,
  ): Evidence => ({
    tool: "read_metrics",
    metric: m,
    from: f,
    to: tt,
    brand: brand.name,
    group: key === null ? null : g,
    key,
    label,
    value,
  })
  const evidence: Evidence[] = ms.map((m) => ev(m, total[m] ?? null))
  /** @type {Record<string, unknown>[]} */
  let rows: Record<string, unknown>[] = []
  let note: string | null = null
  if (g === "day") {
    const r = await ctx.db.$queryRaw<
      { d: string; sales: bigint | null; ad: bigint | null }[]
    >`
      WITH days AS (SELECT generate_series(${from}::date, ${to}::date, interval '1 day')::date AS d),
      s AS (SELECT d, sum(amt)::bigint AS sales FROM (${salesRows(q, p)}) x GROUP BY d),
      a AS (SELECT d, sum(amt)::bigint AS ad FROM (${adRows(q, p)}) y GROUP BY d)
      SELECT d::text AS d, s.sales, a.ad
      FROM days LEFT JOIN s USING (d) LEFT JOIN a USING (d) ORDER BY d`
    rows = r.map((x) => ({
      day: x.d,
      ...Object.fromEntries(ms.map((m) => [m, val(m, x.sales, x.ad)])),
    }))
    for (const x of r)
      for (const m of ms)
        evidence.push(ev(m, val(m, x.sales, x.ad), x.d, x.d, x.d, x.d))
  } else if (g === "channel") {
    const r = await ctx.db.$queryRaw<
      { source: string; name: string; kind: string; amt: bigint | null }[]
    >`
      SELECT s.code AS source, s.display_name AS name, s.kind::text AS kind, sum(x.amt)::bigint AS amt
      FROM source s LEFT JOIN (
        SELECT source_code, amt FROM (${salesRows(q, p)}) a1
        UNION ALL SELECT source_code, amt FROM (${adRows(q, p)}) a2
      ) x ON x.source_code = s.code
      WHERE s.transport = 'api' OR x.source_code IS NOT NULL
      GROUP BY s.code, s.display_name, s.kind ORDER BY s.kind DESC, s.code`
    // 곳은 매출 곳 · 광고 곳으로 나뉜다 — 곳별 ROAS · 이익은 없다(매출과 광고비가 다른 곳)
    const wanted = ms.filter((m) => m === "sales" || m === "ad_cost")
    if (wanted.length < ms.length)
      note = "곳별 줄에는 매출(판매 곳) · 광고비(광고 곳)만 있습니다"
    rows = r
      .filter((x) =>
        x.kind === "sales"
          ? wanted.includes("sales")
          : wanted.includes("ad_cost"),
      )
      .map((x) => ({
        source: x.source,
        name: x.name,
        [x.kind === "sales" ? "sales" : "ad_cost"]: n(x.amt),
      }))
    for (const x of r)
      if (
        x.kind === "sales"
          ? wanted.includes("sales")
          : wanted.includes("ad_cost")
      )
        evidence.push(
          ev(
            x.kind === "sales" ? "sales" : "ad_cost",
            n(x.amt),
            x.source,
            x.name,
          ),
        )
  } else if (g === "campaign") {
    const r = await ctx.db.$queryRaw<
      { source: string; campaign: string; name: string; amt: bigint }[]
    >`
      SELECT a.source_code AS source, g.group_key AS campaign, coalesce(max(g.group_name), g.group_key) AS name,
        sum(g.amount_won)::bigint AS amt
      FROM daily_group_total g JOIN source_account a ON a.id = g.account_id
      WHERE g.group_kind = 'campaign' AND g.business_day BETWEEN ${from}::date AND ${to}::date
        AND ${brand.id === "all" ? Prisma.sql`TRUE` : Prisma.sql`a.brand_id = ${brand.id}`}
      GROUP BY a.source_code, g.group_key ORDER BY amt DESC, source, campaign LIMIT 40`
    if (ms.some((m) => m !== "ad_cost"))
      note = "캠페인별 줄에는 광고비만 있습니다(매출은 캠페인으로 나뉘지 않음)"
    if (ms.includes("ad_cost")) {
      rows = r.map((x) => ({
        source: x.source,
        campaign: x.campaign,
        name: x.name,
        ad_cost: Number(x.amt),
      }))
      for (const x of r)
        evidence.push(ev("ad_cost", Number(x.amt), x.campaign, x.name))
    }
  }
  return {
    ok: true,
    result: {
      from,
      to,
      brand: brand.name ?? "모든 브랜드",
      metrics: ms,
      total,
      ...(g ? { group: g, rows } : {}),
      ...(note ? { note } : {}),
      vat: "부가세 포함",
    },
    evidence,
  }
}

// ── find_spikes ──

/** 모델에 주는 급증 한 줄(계정 ID는 내부용이라 뺌) · 제안 범위는 서버가 셈해 준다 —
 * 모델이 0.3배를 스스로 셈하면 그 숫자가 근거에 없어 「확인 못 한 숫자」가 됨(재현 R-089) */
export const spikeOut = (s: Spike, budgetWon: number | null) => ({
  source: s.source,
  sourceName: s.sourceName,
  brand: s.brand,
  brandName: s.brandName,
  campaign: s.campaign,
  campaignName: s.campaignName,
  day: s.day,
  spendWon: s.spendWon,
  avg7Won: s.avg7Won,
  ratio: s.ratio,
  from: s.from,
  to: s.to,
  budgetWon,
  proposalMinWon: budgetWon === null ? null : proposalRange(budgetWon).min,
  proposalMaxWon: budgetWon === null ? null : proposalRange(budgetWon).max,
})

async function spikesTool(ctx: ToolCtx, input: unknown): Promise<ToolOut> {
  if (!isObj(input)) return fail("입력이 객체가 아닙니다")
  const day = input.day ?? addDays(ctx.today, -1)
  if (!isStrictDay(day)) return fail("day는 YYYY-MM-DD 날짜여야 합니다")
  if (day > ctx.today)
    return fail(`오늘(${ctx.today})보다 늦은 날은 데이터가 없습니다`)
  const spikes = await findSpikes(ctx.db, day)
  const out = []
  const evidence: Evidence[] = []
  for (const s of spikes) {
    let budget: number | null = null
    try {
      budget = await readBudget(ctx.db, ctx.http, s.accountId, s.campaign)
    } catch {
      budget = null
    }
    out.push(spikeOut(s, budget))
    const base = {
      tool: "find_spikes" as const,
      brand: s.brandName,
      group: "campaign" as const,
      key: s.campaign,
      label: s.campaignName,
    }
    evidence.push(
      { ...base, metric: "ad_cost", from: day, to: day, value: s.spendWon },
      {
        ...base,
        metric: "ad_cost_avg7",
        from: s.from,
        to: s.to,
        value: s.avg7Won,
      },
    )
  }
  return {
    ok: true,
    result: { day, rule: "앞 7일 평균 × 2.5 · 1만 원 이상", spikes: out },
    evidence,
  }
}

// ── propose_budget_change ──

const CAMPAIGN = /^[A-Za-z0-9-]{1,40}$/

/** 제안 범위(지금 예산의 0.3배 이상 1배 이하 · 1만 원 단위) */
export function proposalRange(currentWon: number) {
  const step = PROPOSAL.stepWon
  const min =
    Math.ceil((currentWon * PROPOSAL.minNum) / PROPOSAL.minDen / step) * step
  return { min: Math.max(step, min), max: currentWon, step }
}

async function proposeTool(ctx: ToolCtx, input: unknown): Promise<ToolOut> {
  if (!isObj(input)) return fail("입력이 객체가 아닙니다")
  const { source, campaign, proposedWon } = input
  const reason = typeof input.reason === "string" ? input.reason.trim() : ""
  if (!BUDGET_SOURCES.includes(source as (typeof BUDGET_SOURCES)[number]))
    return fail(`source는 ${BUDGET_SOURCES.join(" · ")} 가운데 하나입니다`)
  if (typeof campaign !== "string" || !CAMPAIGN.test(campaign))
    return fail("campaign은 find_spikes 결과의 캠페인 ID여야 합니다")
  if (!Number.isSafeInteger(proposedWon) || (proposedWon as number) <= 0)
    return fail("proposedWon은 양의 정수(원)여야 합니다")
  if (reason.length < 1 || [...reason].length > REASON_MAX)
    return fail(`reason은 1-${REASON_MAX}자입니다`)
  const yesterday = addDays(ctx.today, -1)
  // 급증 다시 보기(E43) — 없는 캠페인 · 다른 고객사 캠페인도 여기서 걸린다(이 고객사 DB에 줄이 없음)
  const [spike] = await findSpikes(ctx.db, yesterday, {
    source: source as string,
    campaign,
  })
  if (!spike)
    return fail(
      `${yesterday}에 급증한 캠페인이 아닙니다 — 제안은 어제 급증 기준에 걸린 캠페인만 만들 수 있습니다`,
    )
  const evidence: Evidence[] = []
  const existing = async () => {
    // 만료된 대기 제안은 먼저 만료로 적는다(24시간 — 읽을 때 판정). 근거 날이 이번 급증 날보다 앞인 대기 제안도
    // 만료로 — 다시 보이면 하루 낡은 근거로 승인된다(블랙박스 5회차 · R-360). 그때는 결과에 새 급증 날(superseded)과
    // 만료로 적은 시각(supersededAt — 기록 서랍 결정 칸이 24시간 만료 예정 시각을 쓰지 않게 · R-366)
    await ctx.db.$executeRaw`
      UPDATE agent_proposal SET status = 'expired',
        result = CASE WHEN expires_at > now()
          THEN coalesce(result, '{}'::jsonb) || jsonb_build_object('superseded', ${spike.day}::text, 'supersededAt', now())
          ELSE result END
      WHERE account_id = ${spike.accountId}::uuid AND campaign_id = ${campaign}
        AND status = 'pending' AND (expires_at <= now() OR evidence->>'day' < ${spike.day})`
    const rows = await ctx.db.$queryRaw<
      { id: string; current_won: bigint; proposed_won: bigint }[]
    >`
      SELECT id::text AS id, current_won, proposed_won FROM agent_proposal
      WHERE account_id = ${spike.accountId}::uuid AND campaign_id = ${campaign} AND status = 'pending'`
    return rows[0] ?? null
  }
  const same = (r: {
    id: string
    current_won: bigint
    proposed_won: bigint
  }) => ({
    ok: true as const,
    result: {
      proposalId: r.id,
      currentWon: Number(r.current_won),
      proposedWon: Number(r.proposed_won),
      status: "pending",
      existing: true,
      note: "같은 캠페인에 대기 중 제안이 이미 있어 새로 만들지 않았습니다",
    },
    evidence,
  })
  const before = await existing()
  if (before) return same(before)
  // 지금 예산은 매체에서 읽는다(트랜잭션 밖)
  let current: number | null
  try {
    current = await readBudget(ctx.db, ctx.http, spike.accountId, campaign)
  } catch {
    return fail("매체 예산을 읽지 못했습니다 — 잠시 뒤 다시 부르십시오")
  }
  if (current === null) return fail("매체에 그 캠페인이 없습니다")
  const range = proposalRange(current)
  const p = proposedWon as number
  if (p % range.step !== 0 || p < range.min || p > range.max)
    return fail(
      `proposedWon은 지금 예산 ${current}원의 0.3배 이상 1배 이하 · 1만 원 단위여야 합니다(${range.min}-${range.max}원)`,
    )
  const ev = {
    day: spike.day,
    spendWon: spike.spendWon,
    avg7Won: spike.avg7Won,
    ratio: spike.ratio,
    from: spike.from,
    to: spike.to,
  }
  const expires = new Date(ctx.now() + PROPOSAL.ttlMs)
  const made = await ctx.db.$queryRaw<{ id: string }[]>`
    INSERT INTO agent_proposal (run_id, account_id, campaign_id, current_won, proposed_won, evidence, reason, expires_at)
    VALUES (${ctx.runId}::uuid, ${spike.accountId}::uuid, ${campaign}, ${current}, ${p},
      ${JSON.stringify(ev)}::jsonb, ${reason}, ${expires})
    ON CONFLICT (account_id, campaign_id) WHERE status = 'pending' DO NOTHING
    RETURNING id::text AS id`
  if (!made[0]) {
    // 같은 때 다른 실행이 먼저 만듦(부분 고유 인덱스 — E44)
    const other = await existing()
    if (other) return same(other)
    return fail("제안을 만들지 못했습니다 — 다시 부르십시오")
  }
  return {
    ok: true,
    result: {
      proposalId: made[0].id,
      currentWon: current,
      proposedWon: p,
      status: "pending",
    },
    evidence,
  }
}

/** 도구 하나를 돌린다(모르는 도구는 오류 글) */
export async function runTool(
  ctx: ToolCtx,
  name: string,
  input: unknown,
): Promise<ToolOut> {
  if (name === "read_metrics") return readMetrics(ctx, input)
  if (name === "find_spikes") return spikesTool(ctx, input)
  if (name === "propose_budget_change") return proposeTool(ctx, input)
  return fail(`모르는 도구 ${name}`)
}
