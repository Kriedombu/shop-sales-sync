// W12 시안 자료 — 승인형 에이전트(SC-2.4 제안 카드 · SC-2.5 승인 확인 창 · SC-10 기록 목록 · SC-10.1 기록 한 건)
// 숫자는 모의 데이터의 꼴(급증 = 어제 ≥ 앞 7일 평균 × 2.5 · 1만 원 이상 · 제안 0.3-1.0배 · 1만 원 단위 — 명세 「정한 값」)을 따른다

export type Proposal = {
  id: string
  media: string
  campaign: string
  campaignId: string
  /** 원 */
  current: number
  proposed: number
  yesterday: number
  avg7: number
}

export const PROPOSALS: readonly Proposal[] = [
  {
    id: "p1",
    media: "매체 G",
    campaign: "겨울 시즌 검색",
    campaignId: "G1-03",
    current: 300000,
    proposed: 180000,
    yesterday: 612000,
    avg7: 198000,
  },
  {
    id: "p2",
    media: "매체 M",
    campaign: "재방문 유도",
    campaignId: "M1-C2",
    current: 900000,
    proposed: 540000,
    yesterday: 1830000,
    avg7: 590000,
  },
  {
    id: "p3",
    media: "매체 G",
    campaign: "브랜드 키워드",
    campaignId: "G1-05",
    current: 500000,
    proposed: 350000,
    yesterday: 1120000,
    avg7: 402000,
  },
]

export const LONG_CAMPAIGN =
  "브랜드 A1 겨울 시즌 한정 협업 라인 · 해외 직구 전용관 제외 · 검색 광고 확장 캠페인"

export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`

/** 만 원 단위 짧은 글(12만 원) */
export const man = (n: number) =>
  n % 10000 === 0 ? `${(n / 10000).toLocaleString("ko-KR")}만 원` : won(n)

export const ratioOf = (p: Proposal) => (p.yesterday / p.avg7).toFixed(1)

export const pctOf = (p: Proposal) =>
  `${Math.round(((p.proposed - p.current) / p.current) * 100)}%`

export type Decision = "pending" | "approved" | "rejected" | "expired"
export type Outcome = "executed" | "media_error" | "budget_changed" | "unknown"

export type RunRow = {
  id: string
  at: string
  asker: string
  question: string
  proposal?: { campaign: string; current: number; proposed: number }
  decision?: Decision
  decider?: string
  outcome?: Outcome
}

// r7은 실행 서랍(STEPS)이 그리는 실행 — 목록 줄도 서랍과 같게(승인 · 결과 모름 · 위 알림 1건)
export const RUNS: readonly RunRow[] = [
  {
    id: "r8",
    at: "2026-12-21 09:31",
    asker: "관리자 B",
    question: "이번 주 광고비가 늘어난 곳은?",
    proposal: { campaign: "신상품 소개", current: 400000, proposed: 280000 },
    decision: "pending",
  },
  {
    id: "r7",
    at: "2026-12-21 09:12",
    asker: "관리자 A",
    question: "광고비가 급증한 캠페인이 있나요?",
    proposal: { campaign: "겨울 시즌 검색", current: 300000, proposed: 180000 },
    decision: "approved",
    decider: "관리자 A",
    outcome: "unknown",
  },
  {
    id: "r6",
    at: "2026-12-21 08:47",
    asker: "관리자 A",
    question: "광고비가 급증한 캠페인이 있나요?",
    proposal: { campaign: "재방문 유도", current: 900000, proposed: 540000 },
    decision: "approved",
    decider: "관리자 A",
    outcome: "executed",
  },
  {
    id: "r5",
    at: "2026-12-20 18:03",
    asker: "관리자 B",
    question: "어제 광고비가 왜 늘었나요?",
    proposal: { campaign: "브랜드 키워드", current: 500000, proposed: 350000 },
    decision: "approved",
    decider: "관리자 B",
    outcome: "budget_changed",
  },
  {
    id: "r4",
    at: "2026-12-20 11:30",
    asker: "조회자 C",
    question: "지난 7일 광고비는?",
  },
  {
    id: "r3",
    at: "2026-12-19 16:22",
    asker: "관리자 B",
    question: "광고비가 급증한 캠페인이 있나요?",
    proposal: { campaign: "겨울 시즌 검색", current: 300000, proposed: 210000 },
    decision: "rejected",
    decider: "관리자 B",
  },
  {
    id: "r2",
    at: "2026-12-18 10:05",
    asker: "관리자 A",
    question: "광고비가 급증한 캠페인이 있나요?",
    proposal: { campaign: "재방문 유도", current: 900000, proposed: 630000 },
    decision: "expired",
  },
  {
    id: "r1",
    at: "2026-12-17 09:40",
    asker: "관리자 A",
    question: "어제 매출은?",
  },
]

export const RUNS_TOTAL = 137

export type StepKind = "question" | "tool" | "proposal" | "decision" | "execute"

export type Step = {
  id: string
  kind: StepKind
  title: string
  at: string
  /** 한 줄 결과 글 */
  summary: string
  tone: "success" | "warning" | "danger" | "info"
  input?: readonly { label: string; value: string }[]
  output?: string
}

export const STEPS: readonly Step[] = [
  {
    id: "s1",
    kind: "question",
    title: "질문",
    at: "09:12:03",
    summary: "광고비가 급증한 캠페인이 있나요? — 관리자 A",
    tone: "info",
  },
  {
    id: "s2",
    kind: "tool",
    title: "지표 읽기",
    at: "09:12:05",
    summary: "12월 13일 - 12월 20일 캠페인별 광고비 14줄",
    tone: "success",
    input: [
      { label: "지표", value: "광고비" },
      { label: "기간", value: "2026-12-13 - 2026-12-20" },
      { label: "나눔", value: "캠페인" },
    ],
    output: `{\n  "rows": 14,\n  "sum_won": 9840000\n}`,
  },
  {
    id: "s3",
    kind: "tool",
    title: "급증 찾기",
    at: "09:12:06",
    summary: "기준을 넘은 캠페인 2개",
    tone: "success",
    input: [
      { label: "기준", value: "앞 7일 평균 × 2.5 · 1만 원 이상" },
      { label: "날짜", value: "2026-12-20" },
    ],
    output: `{\n  "spikes": [\n    { "campaign": "G1-03", "ratio": 3.1 },\n    { "campaign": "M1-C2", "ratio": 3.1 }\n  ]\n}`,
  },
  {
    id: "s4",
    kind: "proposal",
    title: "제안",
    at: "09:12:08",
    summary: "매체 G · 겨울 시즌 검색 — 일 예산 30만 원 → 18만 원",
    tone: "info",
  },
  {
    id: "s5",
    kind: "decision",
    title: "결정",
    at: "09:20:41",
    summary: "승인 — 관리자 A · 12월 21일 09:20",
    tone: "success",
  },
  {
    id: "s6",
    kind: "execute",
    title: "실행",
    at: "09:20:42",
    summary: "매체 예산을 18만 원으로 바꿨습니다",
    tone: "success",
  },
]

export const REQUEST_ID = "ad-g-7f3c2a91"
