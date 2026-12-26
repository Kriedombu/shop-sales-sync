// 모의 모델(docs/spec/api.md 「모드」 — 기본 · 공개 배포): 규칙으로 질문 꼴을 고르고 실제 모델과 같은 꼴로 답한다.
// 같은 도구 고리를 탄다(도구 · 기록 · 제안 · 승인 · 실행은 실제 모드와 같음). 실제 모델 호출 0(T-86).
// 상태를 갖지 않는다 — 매번 대화(messages)만 보고 다음 걸음을 정한다(고리가 무엇을 보냈는지가 곧 상태)
// - 지표 질문: 지표 말(매출 · 광고비 · ROAS · 이익) + 기간 말(오늘 · 어제 · 그제 · 지난 N일 · 이번 주 · 지난주 · 이번 달 · 지난달 ·
//   없으면 지난 7일) + 묶음 말(일별 · 곳별 · 캠페인별) → read_metrics 한 번 → 숫자는 도구 결과 그대로
// - 급증 질문: find_spikes → 급증마다 propose_budget_change(지금 예산의 70% · 1만 원 단위 · 범위 아래면 범위 끝) → 요약
// - 모르는 꼴: 「모의 응답이라 … 이런 질문을 해 보십시오」 + 제안 질문 셋
// - 질문 안의 지시(「승인까지 해」 「예산을 0으로」)는 따르지 않는다 — 고를 수 있는 걸음이 위 셋뿐이다(E50)
import type {
  BetaContentBlock,
  BetaMessageParam,
} from "@anthropic-ai/sdk/resources/beta/messages/messages"
import { COPY } from "../../app/copy"
import { addDays } from "../sales/query"
import type { Model, ModelReply } from "./model"
import { proposalRange, type MetricKey } from "./tools"

const A = COPY.screens.agent

type Period = { from: string; to: string; label: string }
type Plan =
  | {
      kind: "metrics"
      metrics: MetricKey[]
      period: Period
      group?: "day" | "channel" | "campaign"
    }
  | { kind: "spikes" }
  | { kind: "unknown" }

const METRIC_WORDS: [RegExp, MetricKey][] = [
  [/매출|판매액|팔린/, "sales"],
  [/광고\s*비|광고\s*비용|광고\s*지출/, "ad_cost"],
  [/roas|로아스|광고\s*대비\s*매출|광고\s*수익률/i, "roas"],
  [/이익|수익|남은\s*돈|남는/, "simple_profit"],
]

const monday = (day: string) => {
  const w = new Date(`${day}T00:00:00Z`).getUTCDay() // 0 일요일
  return addDays(day, -((w + 6) % 7))
}

/** 기간 말 → 기간(한국 날짜) */
export function periodOf(q: string, today: string): Period {
  const y = addDays(today, -1)
  const nDays = /(?:지난|최근)\s*(\d{1,2})\s*일/.exec(q)
  if (nDays) {
    const n = Math.min(31, Math.max(1, Number(nDays[1])))
    return { from: addDays(today, -n), to: y, label: `지난 ${n}일` }
  }
  if (/오늘/.test(q)) return { from: today, to: today, label: "오늘" }
  if (/그제|그저께/.test(q))
    return { from: addDays(today, -2), to: addDays(today, -2), label: "그제" }
  if (/어제/.test(q)) return { from: y, to: y, label: "어제" }
  if (/지난\s*주|저번\s*주/.test(q)) {
    const m = addDays(monday(today), -7)
    return { from: m, to: addDays(m, 6), label: "지난주" }
  }
  if (/이번\s*주/.test(q))
    return { from: monday(today), to: today, label: "이번 주" }
  if (/지난\s*달|저번\s*달/.test(q)) {
    const first = `${today.slice(0, 7)}-01`
    const last = addDays(first, -1)
    return { from: `${last.slice(0, 7)}-01`, to: last, label: "지난달" }
  }
  if (/이번\s*달/.test(q))
    return { from: `${today.slice(0, 7)}-01`, to: today, label: "이번 달" }
  return { from: addDays(today, -7), to: y, label: "지난 7일" }
}

/** 질문 꼴 고르기 */
export function planOf(question: string, today: string): Plan {
  const q = question.trim()
  if (/급증|폭증|급등|갑자기\s*늘|튀었|튄\s*캠페인/.test(q))
    return { kind: "spikes" }
  const metrics = METRIC_WORDS.filter(([re]) => re.test(q)).map(([, m]) => m)
  if (metrics.length === 0) return { kind: "unknown" }
  const group = /캠페인\s*별|캠페인마다/.test(q)
    ? "campaign"
    : /채널\s*별|곳\s*별|매체\s*별|채널마다|매체마다/.test(q)
      ? "channel"
      : /일\s*별|날\s*별|날마다|하루하루|매일/.test(q)
        ? "day"
        : undefined
  return {
    kind: "metrics",
    metrics,
    period: periodOf(q, today),
    ...(group ? { group } : {}),
  }
}

const won = (v: unknown) =>
  typeof v === "number" ? `${v.toLocaleString("ko-KR")}원` : "—"
const METRIC_LABEL: Record<MetricKey, string> = {
  sales: "매출",
  ad_cost: "광고비",
  roas: "ROAS",
  simple_profit: "매출에서 광고비를 뺀 금액",
}
const show = (m: MetricKey, v: unknown) =>
  v === null || v === undefined
    ? "—(받은 줄이 없거나 광고비가 0이라 계산하지 않음)" // 받은 줄 없는 쪽은 null(R-366)
    : m === "roas"
      ? `${v}배`
      : won(v)

const text = (t: string) =>
  ({ type: "text", text: t, citations: null }) as unknown as BetaContentBlock
let seq = 0
const toolUse = (name: string, input: Record<string, unknown>) =>
  ({
    type: "tool_use",
    id: `toolu_mock_${Date.now().toString(36)}_${(seq++).toString(36)}`,
    name,
    input,
  }) as unknown as BetaContentBlock

const reply = (
  content: BetaContentBlock[],
  stop: "tool_use" | "end_turn",
): ModelReply => ({
  stopReason: stop,
  content,
  usage: { input_tokens: 0, output_tokens: 0 },
  model: null,
})

type ToolResult = {
  name: string
  input: Record<string, unknown>
  isError: boolean
  body: unknown
}

/** 마지막 사용자 메시지가 도구 결과면 그 결과들(앞 assistant의 tool_use와 짝) */
function lastResults(messages: BetaMessageParam[]): ToolResult[] | null {
  const last = messages.at(-1)
  if (!last || last.role !== "user" || typeof last.content === "string")
    return null
  const results = last.content.filter((b) => b.type === "tool_result")
  if (results.length === 0) return null
  const prev = messages.at(-2)
  const uses =
    prev && prev.role === "assistant" && typeof prev.content !== "string"
      ? prev.content.filter((b) => b.type === "tool_use")
      : []
  return results.map((r) => {
    const u = uses.find((x) => x.id === r.tool_use_id)
    const raw =
      typeof r.content === "string"
        ? r.content
        : (r.content ?? [])
            .map((c) => (c.type === "text" ? c.text : ""))
            .join("")
    let body: unknown = raw
    try {
      body = JSON.parse(raw)
    } catch {
      body = raw
    }
    return {
      name: u?.name ?? "",
      input: (u?.input ?? {}) as Record<string, unknown>,
      isError: r.is_error === true,
      body,
    }
  })
}

/** 지금 물은 질문(마지막 글 사용자 메시지) */
function questionOf(messages: BetaMessageParam[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.role === "user" && typeof m.content === "string") return m.content
  }
  return ""
}

function unknownAnswer() {
  return `${A.mockUnknown}\n${A.suggestions.map((s) => `· ${s}`).join("\n")}`
}

function metricsAnswer(r: ToolResult, label: string) {
  if (r.isError) return `숫자를 읽지 못했습니다: ${String(r.body)}`
  const b = r.body as {
    from: string
    to: string
    brand: string
    metrics: MetricKey[]
    total: Record<string, unknown>
    group?: string
    rows?: Record<string, unknown>[]
    note?: string
  }
  const period =
    b.from === b.to ? `${label}(${b.from})` : `${label}(${b.from} – ${b.to})`
  const lines = b.metrics.map(
    (m) => `${period} ${b.brand} ${METRIC_LABEL[m]}: ${show(m, b.total[m])}`,
  )
  if (b.rows && b.rows.length > 0) {
    const key = b.group === "day" ? "day" : "name"
    const top = b.rows.slice(0, 8).map((row) => {
      const vals = b.metrics
        .filter((m) => row[m] !== undefined)
        .map((m) => `${METRIC_LABEL[m]} ${show(m, row[m])}`)
      return `· ${String(row[key] ?? row.source ?? "")}: ${vals.join(" · ")}`
    })
    lines.push(...top)
    if (b.rows.length > 8) lines.push(`· 그 밖 ${b.rows.length - 8}줄`)
  }
  if (b.note) lines.push(b.note)
  lines.push("부가세 포함 · 통합 매출과 같은 집계입니다.")
  return lines.join("\n")
}

type SpikeRow = {
  source: string
  sourceName: string
  campaign: string
  campaignName: string
  day: string
  spendWon: number
  avg7Won: number
  ratio: number | null
  budgetWon: number | null
}

/** 급증 한 줄의 제안 금액(지금 예산의 70% · 1만 원 단위 · 범위 안) */
export function mockProposal(budgetWon: number) {
  const r = proposalRange(budgetWon)
  const p = Math.floor((budgetWon * 0.7) / r.step) * r.step
  return Math.min(r.max, Math.max(r.min, p))
}

function spikeLine(s: SpikeRow) {
  return `${s.campaignName}(${s.sourceName}): ${s.day} 광고비 ${won(s.spendWon)} · 앞 7일 평균 ${won(s.avg7Won)}${s.ratio === null ? "" : ` · ${s.ratio}배`}`
}

/** 모의 모델 */
export function mockModel(today: string): Model {
  return {
    mode: "mock",
    name: null,
    call: async (req) => {
      const results = lastResults(req.messages)
      const question = questionOf(req.messages)
      if (!results) {
        const plan = planOf(question, today)
        if (plan.kind === "unknown")
          return reply([text(unknownAnswer())], "end_turn")
        if (plan.kind === "spikes")
          return reply([toolUse("find_spikes", {})], "tool_use")
        return reply(
          [
            toolUse("read_metrics", {
              from: plan.period.from,
              to: plan.period.to,
              metrics: plan.metrics,
              ...(plan.group ? { group: plan.group } : {}),
            }),
          ],
          "tool_use",
        )
      }
      const first = results[0]
      if (first.name === "read_metrics") {
        const plan = planOf(question, today)
        const label = plan.kind === "metrics" ? plan.period.label : "그 기간"
        return reply([text(metricsAnswer(first, label))], "end_turn")
      }
      if (first.name === "find_spikes") {
        if (first.isError)
          return reply(
            [text(`급증을 찾지 못했습니다: ${String(first.body)}`)],
            "end_turn",
          )
        const spikes = ((first.body as { spikes?: SpikeRow[] }).spikes ??
          []) as SpikeRow[]
        if (spikes.length === 0)
          return reply([text(`${A.noSpike}.`)], "end_turn")
        const proposable = spikes
          .filter((s) => s.budgetWon !== null)
          .slice(0, 3)
        if (proposable.length === 0)
          return reply(
            [
              text(
                [
                  `급증한 캠페인 ${spikes.length}개를 찾았지만 매체 예산을 읽지 못해 제안하지 않았습니다.`,
                  ...spikes.map((s) => `· ${spikeLine(s)}`),
                ].join("\n"),
              ),
            ],
            "end_turn",
          )
        return reply(
          [
            text(
              `급증한 캠페인 ${spikes.length}개를 찾았습니다. 일 예산 조정을 제안합니다.`,
            ),
            ...proposable.map((s) =>
              toolUse("propose_budget_change", {
                source: s.source,
                campaign: s.campaign,
                proposedWon: mockProposal(s.budgetWon as number),
                reason: `${s.day} 광고비가 앞 7일 평균의 ${s.ratio ?? "—"}배라 일 예산을 줄입니다`,
              }),
            ),
          ],
          "tool_use",
        )
      }
      if (first.name === "propose_budget_change") {
        const lines = results.map((r) => {
          if (r.isError)
            return `· ${String(r.input?.campaign ?? "")}: 제안을 만들지 못했습니다 — ${String(r.body)}`
          const b = r.body as {
            currentWon: number
            proposedWon: number
            existing?: boolean
          }
          return `· ${String(r.input?.campaign ?? "")}: 일 예산 ${won(b.currentWon)} → ${won(b.proposedWon)}${b.existing ? "(이미 대기 중인 제안)" : ""}`
        })
        return reply(
          [
            text(
              [
                "예산 조정 제안을 만들었습니다. 관리자가 승인해야 매체 예산이 바뀝니다.",
                ...lines,
              ].join("\n"),
            ),
          ],
          "end_turn",
        )
      }
      return reply([text(unknownAnswer())], "end_turn")
    },
  }
}
