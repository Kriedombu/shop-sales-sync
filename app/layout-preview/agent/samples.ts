// 에이전트 견본 데이터(뒤 순서 12-E — SC-2.1 서랍 · SC-2.4 제안 카드 · SC-2.5 확인 창 · SC-10 기록 · SC-10.1 한 건)
// 숫자는 모의 데이터의 꼴(급증 = 어제 ≥ 앞 7일 평균 × 2.5 · 1만 원 이상 · 제안 0.3-1.0배 · 1만 원 단위)을 따른 지어낸 것
import type { AskSample, Turn } from "@/app/(app)/agent/drawer"
import type { DialogSample } from "@/app/(app)/agent/proposal-card"
import type { History, HistoryRow } from "@/lib/agent/history"
import type { ProposalView, RunView, StepView } from "@/lib/agent/runs"

const T0 = Date.parse("2026-12-21T00:12:03Z")
const iso = (sec: number) => new Date(T0 + sec * 1000).toISOString()
const uuid = (n: number) =>
  `5b1e7c20-0000-4000-8000-${String(n).padStart(12, "0")}`

export const LONG_CAMPAIGN =
  "브랜드 A1 겨울 시즌 한정 협업 라인 · 해외 직구 전용관 제외 · 검색 광고 확장 캠페인"

export function proposal(
  n: number,
  o: Partial<ProposalView> = {},
): ProposalView {
  const base: Record<number, Partial<ProposalView>> = {
    1: {
      source: "ad-g",
      sourceName: "매체 G",
      campaign: "G1-03",
      campaignName: "겨울 시즌 검색",
      currentWon: 300000,
      proposedWon: 180000,
      evidence: {
        day: "2026-12-20",
        spendWon: 612000,
        avg7Won: 198000,
        ratio: 3.1,
        from: "2026-12-13",
        to: "2026-12-19",
      },
    },
    2: {
      source: "ad-m",
      sourceName: "매체 M",
      campaign: "M1-C2",
      campaignName: "재방문 유도",
      currentWon: 900000,
      proposedWon: 540000,
      evidence: {
        day: "2026-12-20",
        spendWon: 1830000,
        avg7Won: 590000,
        ratio: 3.1,
        from: "2026-12-13",
        to: "2026-12-19",
      },
    },
    3: {
      source: "ad-g",
      sourceName: "매체 G",
      campaign: "G1-05",
      campaignName: "브랜드 키워드",
      currentWon: 500000,
      proposedWon: 350000,
      evidence: {
        day: "2026-12-20",
        spendWon: 1120000,
        avg7Won: 402000,
        ratio: 2.8,
        from: "2026-12-13",
        to: "2026-12-19",
      },
    },
  }
  return {
    id: uuid(100 + n),
    runId: uuid(7),
    source: "ad-g",
    sourceName: "매체 G",
    brand: "b1",
    brandName: "브랜드 A1",
    campaign: "G1-03",
    campaignName: "겨울 시즌 검색",
    currentWon: 300000,
    proposedWon: 180000,
    evidence: {
      day: "2026-12-20",
      spendWon: 612000,
      avg7Won: 198000,
      ratio: 3.1,
      from: "2026-12-13",
      to: "2026-12-19",
    },
    reason:
      "어제 광고비가 앞 7일 평균의 3배를 넘었습니다. 지금 예산의 60%로 줄여 하루 광고비를 기준 안으로 돌립니다.",
    status: "pending",
    createdAt: iso(5),
    // 견본은 늘 「몇 시간 뒤 만료」가 보이게(지금 + 20시간)
    expiresAt: new Date(Date.now() + 20 * 3_600_000).toISOString(),
    decidedBy: null,
    decidedAt: null,
    decisionNote: null,
    executedAt: null,
    result: null,
    errorType: null,
    ...base[n],
    ...o,
  }
}

const step = (
  seq: number,
  kind: StepView["kind"],
  tool: string | null,
  input: unknown,
  output: unknown,
  isError = false,
): StepView => ({
  seq,
  kind,
  tool,
  input,
  output,
  isError,
  startedAt: iso(seq),
  durationMs: 300,
})

const SPIKE_STEPS: StepView[] = [
  step(
    1,
    "model",
    null,
    { round: 1 },
    {
      stopReason: "tool_use",
      text: "",
      tools: ["find_spikes"],
    },
  ),
  step(
    2,
    "tool",
    "find_spikes",
    { day: "2026-12-20" },
    {
      day: "2026-12-20",
      rule: "앞 7일 평균 × 2.5 · 1만 원 이상",
      spikes: [
        { campaign: "G1-03", ratio: 3.1, budgetWon: 300000 },
        { campaign: "M1-C2", ratio: 3.1, budgetWon: 900000 },
      ],
    },
  ),
  step(
    3,
    "model",
    null,
    { round: 2 },
    {
      stopReason: "tool_use",
      text: "",
      tools: ["propose_budget_change", "propose_budget_change"],
    },
  ),
  step(
    4,
    "tool",
    "propose_budget_change",
    { source: "ad-g", campaign: "G1-03", proposedWon: 180000, reason: "…" },
    {
      proposalId: uuid(101),
      currentWon: 300000,
      proposedWon: 180000,
      status: "pending",
    },
  ),
  step(
    5,
    "model",
    null,
    { round: 3 },
    {
      stopReason: "end_turn",
      text: "…",
      tools: [],
    },
  ),
]

const METRIC_STEPS: StepView[] = [
  step(
    1,
    "model",
    null,
    { round: 1 },
    {
      stopReason: "tool_use",
      text: "",
      tools: ["read_metrics"],
    },
  ),
  step(
    2,
    "tool",
    "read_metrics",
    { from: "2026-12-14", to: "2026-12-20", metrics: ["sales", "ad_cost"] },
    {
      from: "2026-12-14",
      to: "2026-12-20",
      brand: "모든 브랜드",
      metrics: ["sales", "ad_cost"],
      total: { sales: 8412300000, ad_cost: 344904300 },
      vat: "부가세 포함",
    },
  ),
  step(
    3,
    "model",
    null,
    { round: 2 },
    {
      stopReason: "end_turn",
      text: "…",
      tools: [],
    },
  ),
]

export function run(o: Partial<RunView> = {}): RunView {
  return {
    id: uuid(7),
    conversationId: uuid(900),
    question: "광고비가 급증한 캠페인이 있습니까?",
    status: "done",
    errorType: null,
    answer:
      "어제(12월 20일) 광고비가 기준을 넘은 캠페인이 2개 있습니다. 제안 2건을 만들었습니다 — 관리자가 승인해야 매체 예산이 바뀝니다.",
    evidence: [
      {
        tool: "find_spikes",
        metric: "ad_cost",
        from: "2026-12-20",
        to: "2026-12-20",
        brand: "브랜드 A1",
        group: "campaign",
        key: "G1-03",
        label: "겨울 시즌 검색",
        value: 612000,
      },
      {
        tool: "find_spikes",
        metric: "ad_cost_avg7",
        from: "2026-12-13",
        to: "2026-12-19",
        brand: "브랜드 A1",
        group: "campaign",
        key: "G1-03",
        label: "겨울 시즌 검색",
        value: 198000,
      },
    ],
    unverified: [],
    mode: "mock",
    model: "mock",
    operatorName: "관리자 A",
    inputTokens: 0,
    outputTokens: 0,
    startedAt: iso(0),
    finishedAt: iso(6),
    steps: SPIKE_STEPS,
    proposals: [proposal(1), proposal(2)],
    ...o,
  }
}

const METRIC_RUN = (n: number, o: Partial<RunView> = {}) =>
  run({
    id: uuid(n),
    question: "지난 7일 매출과 광고비는?",
    answer:
      "12월 14일 – 12월 20일 모든 브랜드 매출: 8,412,300,000원\n12월 14일 – 12월 20일 모든 브랜드 광고비: 344,904,300원",
    evidence: [
      {
        tool: "read_metrics",
        metric: "sales",
        from: "2026-12-14",
        to: "2026-12-20",
        brand: null,
        group: null,
        key: null,
        label: null,
        value: 8412300000,
      },
      {
        tool: "read_metrics",
        metric: "ad_cost",
        from: "2026-12-14",
        to: "2026-12-20",
        brand: null,
        group: null,
        key: null,
        label: null,
        value: 344904300,
      },
    ],
    steps: METRIC_STEPS,
    proposals: [],
    ...o,
  })

const turn = (r: RunView): Turn => ({
  runId: r.id,
  question: r.question,
  run: r,
})

/** SC-2.1 · SC-2.4 견본 — /layout-preview/sales?ask=<상태>&dialog=<확인 창> */
export function askSample(
  ask: string | undefined,
  dialog: string | undefined,
): AskSample | undefined {
  if (!ask) return undefined
  const d = ["open", "pending", "error", "already"].includes(dialog ?? "")
    ? (dialog as DialogSample)
    : undefined
  const one = (r: RunView, extra: Partial<AskSample> = {}): AskSample => ({
    turns: [turn(r)],
    ...(d ? { dialog: d } : {}),
    ...extra,
  })
  switch (ask) {
    case "empty":
      return { turns: [] }
    case "base":
      return { turns: [turn(METRIC_RUN(1))] }
    case "loading":
      return {
        turns: [
          turn(METRIC_RUN(1)),
          {
            runId: uuid(2),
            question: "광고비가 급증한 캠페인이 있습니까?",
            run: run({
              id: uuid(2),
              status: "running",
              answer: null,
              finishedAt: null,
              evidence: [],
              steps: SPIKE_STEPS.slice(0, 1),
              proposals: [],
            }),
          },
        ],
      }
    case "error":
      return one(
        METRIC_RUN(3, {
          status: "failed",
          errorType: "model_unavailable",
          answer: null,
          evidence: [],
          steps: [
            step(
              1,
              "model",
              null,
              { round: 1 },
              { error: "model_unavailable" },
              true,
            ),
          ],
        }),
      )
    case "rejected":
      return {
        turns: [turn(METRIC_RUN(1))],
        inputError: "1분에 5번까지 물을 수 있습니다. 잠시 뒤 다시 물으십시오.",
      }
    case "warn":
      return one(
        METRIC_RUN(4, {
          answer:
            "12월 14일 – 12월 20일 모든 브랜드 매출: 8,412,300,000원\n지난주보다 약 1,200,000원 늘었습니다.",
          unverified: ["1,200,000"],
        }),
      )
    case "longq":
      return one(
        METRIC_RUN(6, {
          question:
            "지난 7일 매출과 광고비는? 겨울 시즌 한정 협업 라인과 해외 직구 전용관을 빼고 매체 G · M을 함께 봐 줘",
          evidence: [
            ...METRIC_RUN(6).evidence,
            {
              tool: "read_metrics",
              metric: "ad_cost",
              from: "2026-12-14",
              to: "2026-12-20",
              brand:
                "브랜드 A1(고객사 A 온라인 사업부 · 자사몰 외 위탁 판매 채널 묶음)",
              group: "campaign",
              key: "G1-09",
              label: LONG_CAMPAIGN,
              value: 1234000,
            },
          ],
        }),
      )
    case "many":
      return {
        turns: Array.from({ length: 20 }, (_, i) => turn(METRIC_RUN(200 + i))),
      }
    case "nospike":
      return one(
        run({
          id: uuid(5),
          answer:
            "기준(앞 7일 평균의 2.5배 · 1만 원 이상)을 넘은 캠페인이 없습니다",
          evidence: [],
          steps: SPIKE_STEPS.slice(0, 2),
          proposals: [],
        }),
      )
    case "proposal":
      return one(run())
    case "three":
      return one(
        run({
          answer:
            "어제(12월 20일) 광고비가 기준을 넘은 캠페인이 3개 있습니다. 제안 3건을 만들었습니다 — 관리자가 승인해야 매체 예산이 바뀝니다.",
          proposals: [proposal(1), proposal(2), proposal(3)],
        }),
      )
    case "long":
      return one(
        run({
          proposals: [
            proposal(1, { campaignName: LONG_CAMPAIGN }),
            proposal(2),
          ],
        }),
      )
    case "done":
      return one(
        run({
          proposals: [
            proposal(1, {
              status: "executed",
              decidedBy: "관리자 A",
              decidedAt: iso(500),
              executedAt: iso(501),
              result: {
                before: 300000,
                after: 180000,
                mediaRequestId: "ad-g-7f3c2a91",
              },
            }),
            proposal(2, {
              status: "rejected",
              decidedBy: "관리자 A",
              decidedAt: iso(520),
              decisionNote: "다음 주 행사 준비로 유지",
            }),
          ],
        }),
      )
    case "failed":
      return one(
        run({
          proposals: [
            proposal(1, {
              status: "failed",
              errorType: "media_error",
              decidedBy: "관리자 A",
              decidedAt: iso(500),
              executedAt: iso(501),
              result: { error: "media 500" },
            }),
            proposal(2, {
              status: "failed",
              errorType: "budget_changed",
              decidedBy: "관리자 A",
              decidedAt: iso(520),
              executedAt: iso(521),
              result: { before: 950000, after: 950000 },
            }),
            proposal(3, {
              status: "approved",
              errorType: "media_unreachable",
              decidedBy: "관리자 A",
              decidedAt: iso(540),
            }),
          ],
        }),
      )
    case "live":
      return { turns: [turn(METRIC_RUN(1, { mode: "live" }))] }
    default:
      return { turns: [] }
  }
}

// ── SC-10 · SC-10.1

const ROW = (
  n: number,
  min: number,
  o: Partial<HistoryRow> = {},
): HistoryRow => ({
  id: uuid(n),
  startedAt: new Date(T0 - min * 60000).toISOString(),
  asker: "관리자 A",
  question: "광고비가 급증한 캠페인이 있습니까?",
  mode: "mock",
  status: "done",
  errorType: null,
  proposals: 1,
  first: null,
  ...o,
})

const first = (
  p: ProposalView,
  o: Partial<NonNullable<HistoryRow["first"]>> = {},
): NonNullable<HistoryRow["first"]> => ({
  campaign: p.campaign,
  campaignName: p.campaignName,
  currentWon: p.currentWon,
  proposedWon: p.proposedWon,
  status: p.status,
  decidedBy: p.decidedBy,
  decidedAt: p.decidedAt,
  errorType: p.errorType,
  shownAgainIn: null,
  ...o,
})

export const ROWS: HistoryRow[] = [
  ROW(8, 0, {
    asker: "관리자 B",
    question: "이번 주 광고비가 늘어난 곳은?",
    first: first(proposal(3)),
  }),
  ROW(7, 19, {
    proposals: 2,
    first: first(proposal(1), {
      status: "approved",
      decidedBy: "관리자 A",
      decidedAt: iso(500),
    }),
  }),
  ROW(6, 44, {
    first: first(proposal(2), {
      status: "executed",
      decidedBy: "관리자 A",
      decidedAt: iso(-1500),
      // 결정 전에 다른 실행(맨 위 줄)에서 다시 보인 제안(R-360)
      shownAgainIn: { runId: uuid(8), startedAt: new Date(T0).toISOString() },
    }),
  }),
  ROW(5, 900, {
    asker: "관리자 B",
    question: "어제 광고비가 왜 늘었습니까?",
    first: first(proposal(3), {
      status: "failed",
      errorType: "budget_changed",
      decidedBy: "관리자 B",
      decidedAt: iso(-53000),
    }),
  }),
  ROW(4, 1300, {
    asker: "조회자 C",
    question: "지난 7일 광고비는?",
    mode: "live",
    proposals: 0,
  }),
  ROW(3, 2900, {
    asker: "관리자 B",
    first: first(proposal(1), {
      proposedWon: 210000,
      status: "rejected",
      decidedBy: "관리자 B",
      decidedAt: iso(-170000),
    }),
  }),
  ROW(2, 4000, {
    first: first(proposal(2), { proposedWon: 630000, status: "expired" }),
  }),
  ROW(9, 4100, {
    question: "어제 ROAS는?",
    status: "failed",
    errorType: "timeout",
    proposals: 0,
  }),
  ROW(1, 5000, { question: "어제 매출은?", proposals: 0 }),
]

const ASKERS = [
  { id: "op-a", name: "관리자 A" },
  { id: "op-b", name: "관리자 B" },
  { id: "op-c", name: "조회자 C" },
]

/** SC-10 견본 — /layout-preview/agent?state= */
export function historySample(state: string | undefined): History {
  const long = state === "long"
  const rows = long
    ? ROWS.map((r, i) =>
        i === 1 && r.first
          ? {
              ...r,
              question: `${r.question} 겨울 시즌 한정 협업 라인과 해외 직구 전용관을 빼고 매체 G · M을 함께 봐 줘`,
              first: { ...r.first, campaignName: LONG_CAMPAIGN },
            }
          : r,
      )
    : ROWS
  if (state === "empty")
    return {
      rows: [],
      total: 0,
      unknown: { count: 0, runId: null },
      askers: [],
    }
  return {
    rows,
    total: state === "many" ? 137 : rows.length,
    unknown: { count: 1, runId: uuid(7) },
    askers: ASKERS,
  }
}

/** SC-10.1 견본 — ?run= executed(기본) · unknown · failed · rejected · pending · empty · error · missing */
export function runSample(
  v: string | undefined,
): RunView | { notFound: true } | { loadError: true } | null {
  if (!v) return null
  if (v === "missing") return { notFound: true }
  if (v === "error") return { loadError: true }
  if (v === "empty")
    return run({
      id: uuid(5),
      answer:
        "기준(앞 7일 평균의 2.5배 · 1만 원 이상)을 넘은 캠페인이 없습니다",
      evidence: [],
      steps: SPIKE_STEPS.slice(0, 2),
      proposals: [],
    })
  if (v === "failedrun")
    return METRIC_RUN(9, {
      status: "failed",
      errorType: "timeout",
      answer: null,
      evidence: [],
      steps: METRIC_STEPS.slice(0, 2),
    })
  if (v === "live")
    return METRIC_RUN(4, {
      mode: "live",
      model: "claude-opus-5-5",
      inputTokens: 18234,
      outputTokens: 412,
      operatorName: "조회자 C",
    })
  const p1: Record<string, Partial<ProposalView>> = {
    executed: {
      status: "executed",
      decidedBy: "관리자 A",
      decidedAt: iso(500),
      executedAt: iso(501),
      result: {
        before: 300000,
        after: 180000,
        mediaRequestId: "ad-g-7f3c2a91",
      },
    },
    unknown: {
      status: "approved",
      errorType: "media_unreachable",
      decidedBy: "관리자 A",
      decidedAt: iso(500),
    },
    failed: {
      status: "failed",
      errorType: "media_error",
      decidedBy: "관리자 A",
      decidedAt: iso(500),
      executedAt: iso(501),
      result: { error: "media 500" },
    },
    rejected: {
      status: "rejected",
      decidedBy: "관리자 B",
      decidedAt: iso(500),
      decisionNote: "다음 주 행사 준비로 유지",
    },
    pending: {},
  }
  return run({
    proposals: [proposal(1, p1[v] ?? p1.executed)],
    ...(v === "long"
      ? {
          question: `광고비가 급증한 캠페인이 있습니까? ${LONG_CAMPAIGN}만 빼고 봐 줘`,
        }
      : {}),
  })
}
