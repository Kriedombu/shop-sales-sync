// 입금 대조 견본 데이터(뒤 순서 13-E — SC-11 목록 · SC-11.1 한 건 서랍 · SC-11.2 처리 · 되돌리기 · SC-11.3 이어 붙이기)
// 숫자는 모의 정산서 · 은행의 꼴(지급액 = 판매액 − 수수료 − 공제 · 입금자 표기 「<곳> 정산」)을 따른 지어낸 것
import type { DrawerSample } from "@/app/(app)/recon/case-drawer"
import type { DrawerCase } from "@/app/(app)/recon/page"
import { COPY } from "@/app/copy"
import type {
  CaseDeposit,
  CaseEvent,
  CaseLine,
  CaseStatement,
  LinkCandidate,
  ReconCase,
  ReconPage,
  ReconRow,
} from "@/lib/data/recon"
import type { ReconQuery, ReconTab } from "@/lib/data/recon-query"

const R = COPY.screens.recon

export const TODAY = "2026-12-22"
export const LONG_BRAND =
  "브랜드 A1 겨울 시즌 한정 협업 라인 · 해외 직구 전용관 제외 · 온라인 단독"
export const LONG_NOTE =
  "모의몰 P가 12월 정산부터 카테고리 수수료를 10.5%에서 11.2%로 올렸다는 공지(12.01)를 늦게 확인했습니다. 차액 1,230원은 오른 수수료만큼이고 정산서 줄 견줌에서도 같은 주문 세 건이 다릅니다. 다음 정산부터 넣은 수수료율을 11.2%로 고칩니다. 판매 곳 담당자에게도 메일로 확인을 받아 둠. 같은 꼴이 1월 정산에도 나오면 다시 적습니다."

const MALLS = [
  { code: "mall-p", name: "모의몰 P" },
  { code: "mall-c", name: "모의몰 C" },
  { code: "mall-o", name: "모의몰 O" },
  { code: "mall-l", name: "모의몰 L" },
]
const BRANDS = [
  { id: "b-a1", name: "브랜드 A1" },
  { id: "b-a2", name: "브랜드 A2" },
]

/** 정산서 곳마다 마지막으로 받은 시각 — 정산서 O만 12.19(한국)에 멈춤 → 「3일째 받지 못했습니다」 */
const SETTLE = MALLS.map((m) => ({
  code: m.code.replace("mall-", "settle-"),
  name: m.name.replace("모의몰", "정산서"),
  mallName: m.name,
  at: m.code === "mall-o" ? "2026-12-19T02:10:00Z" : "2026-12-21T21:10:40Z",
}))
const FRESH = SETTLE.map((x) => ({ ...x, at: "2026-12-21T21:10:40Z" }))

const uuid = (n: number) =>
  `7c3d9e10-0000-4000-8000-${String(n).padStart(12, "0")}`

function row(n: number, o: Partial<ReconRow>): ReconRow {
  return {
    id: uuid(n),
    status: "amount_diff",
    resolved: false,
    matchKind: null,
    mall: "mall-p",
    mallName: "모의몰 P",
    brand: "b-a1",
    brandName: "브랜드 A1",
    payDate: "2026-12-18",
    receivedOn: "2026-12-18",
    periodFrom: "2026-12-01",
    periodTo: "2026-12-15",
    statements: 1,
    txns: 1,
    expected: 4_812_340,
    received: 4_811_110,
    counterparty: "모의몰P 정산",
    diff: -1_230,
    ...o,
  }
}

/** 기본 — 안 맞음 7줄(꼴 다섯) */
const OPEN_ROWS: ReconRow[] = [
  row(1, {}),
  row(2, {
    status: "missing",
    mall: "mall-o",
    mallName: "모의몰 O",
    brand: "b-a2",
    brandName: "브랜드 A2",
    payDate: "2026-12-16",
    receivedOn: null,
    periodFrom: "2026-11-24",
    periodTo: "2026-11-30",
    txns: 0,
    expected: 1_204_500,
    received: null,
    counterparty: null,
    diff: -1_204_500,
  }),
  row(3, {
    status: "no_statement",
    mall: "mall-c",
    mallName: "모의몰 C",
    brand: null,
    brandName: null,
    payDate: null,
    receivedOn: "2026-12-19",
    periodFrom: null,
    periodTo: null,
    statements: 0,
    expected: null,
    received: 2_431_500,
    counterparty: "모의몰C 정산대금",
    diff: 2_431_500,
  }),
  row(4, {
    status: "duplicate",
    mall: "mall-l",
    mallName: "모의몰 L",
    brand: "b-a2",
    brandName: "브랜드 A2",
    payDate: "2026-12-15",
    receivedOn: "2026-12-15",
    txns: 2,
    expected: 980_000,
    received: 1_960_000,
    counterparty: "모의몰L 정산",
    diff: 980_000,
  }),
  row(5, {
    status: "ambiguous",
    mall: "mall-c",
    mallName: "모의몰 C",
    payDate: "2026-12-17",
    receivedOn: "2026-12-17",
    expected: 3_150_000,
    received: 3_150_000,
    counterparty: "모의몰C 정산",
    diff: 0,
  }),
  row(6, {
    status: "amount_diff",
    mall: "mall-o",
    mallName: "모의몰 O",
    brand: "b-a1",
    payDate: "2026-12-11",
    receivedOn: "2026-12-12",
    periodFrom: "2026-11-17",
    periodTo: "2026-11-23",
    statements: 2,
    expected: 2_640_000,
    received: 2_618_000,
    counterparty: "모의몰O 정산",
    diff: -22_000,
  }),
  row(7, {
    status: "missing",
    mall: "mall-p",
    mallName: "모의몰 P",
    brand: "b-a2",
    brandName: "브랜드 A2",
    payDate: "2026-12-19",
    receivedOn: null,
    periodFrom: "2026-12-01",
    periodTo: "2026-12-15",
    txns: 0,
    expected: 812_300,
    received: null,
    counterparty: null,
    diff: -812_300,
  }),
]

const COUNTS = (open: number): Record<ReconTab, number> => ({
  mismatch: open,
  waiting: 3,
  matched: 41,
  resolved: 2,
  all: open + 46,
})

const page = (rows: ReconRow[], o: Partial<ReconPage> = {}): ReconPage => ({
  rows,
  total: rows.length,
  page: 1,
  pages: 1,
  counts: COUNTS(rows.length),
  summary: {
    expected: 118_420_300,
    expectedCount: 51,
    matched: 104_356_200,
    matchedCount: 41,
    open: rows.length,
    waiting: 3,
    diff: -2_455_330,
  },
  lastAt: {
    bank: "2026-12-22T00:05:12Z",
    statement: "2026-12-21T21:10:40Z",
  },
  statementSources: SETTLE,
  brands: BRANDS,
  malls: MALLS,
  ...o,
})

/** ?state= → 목록 */
export function reconSample(state: string | undefined): ReconPage {
  if (state === "empty")
    return page([], {
      counts: { mismatch: 0, waiting: 0, matched: 0, resolved: 0, all: 0 },
      summary: {
        expected: 0,
        expectedCount: 0,
        matched: 0,
        matchedCount: 0,
        open: 0,
        waiting: 0,
        diff: 0,
      },
      lastAt: { bank: null, statement: "2026-12-21T21:10:40Z" },
      statementSources: FRESH,
    })
  if (state === "many") {
    const kinds = [
      "amount_diff",
      "missing",
      "no_statement",
      "duplicate",
      "ambiguous",
    ] as const
    const rows = Array.from({ length: 20 }, (_, i) =>
      row(100 + i, {
        status: kinds[i % kinds.length],
        mall: MALLS[i % 4]!.code,
        mallName: MALLS[i % 4]!.name,
        payDate: `2026-12-${String(19 - (i % 18)).padStart(2, "0")}`,
        diff: -1_000 * (i + 1),
      }),
    )
    return page(rows, {
      total: 64,
      pages: 4,
      counts: COUNTS(64),
      summary: { ...page(rows).summary, open: 64 },
      statementSources: SETTLE.map((x) => ({
        ...x,
        at: "2026-12-18T02:10:00Z",
      })),
    })
  }
  if (state === "long")
    return page(
      OPEN_ROWS.map((r, i) =>
        i < 3
          ? {
              ...r,
              brandName: LONG_BRAND,
              counterparty: "모의몰P 정산대금(2026년 12월 1차 · 브랜드 A1)",
            }
          : r,
      ),
    )
  if (state === "filtered")
    return page([], {
      counts: COUNTS(7),
      summary: page(OPEN_ROWS).summary,
      statementSources: FRESH,
    })
  return page(OPEN_ROWS)
}

// ── 한 건
const stmt = (o: Partial<CaseStatement> = {}): CaseStatement => ({
  accountId: uuid(900),
  settleId: "P-2612-01",
  payDate: "2026-12-18",
  periodFrom: "2026-12-01",
  periodTo: "2026-12-15",
  gross: 5_480_000,
  fee: 575_400,
  deduction: 92_260,
  payout: 4_812_340,
  revision: 1,
  ...o,
})

const dep = (n: number, o: Partial<CaseDeposit> = {}): CaseDeposit => ({
  txnId: `K-20261218-${String(n).padStart(4, "0")}`,
  day: "2026-12-18",
  amount: 4_811_110,
  counterparty: "모의몰P 정산",
  manual: false,
  ...o,
})

const line = (n: number, theirs: number, ours: number | null): CaseLine => ({
  orderId: `P-OD-2612${String(n).padStart(5, "0")}`,
  theirs,
  ours,
})

const ev = (
  n: number,
  kind: string,
  at: string,
  detail: Record<string, unknown> = {},
  who: string | null = null,
): CaseEvent => ({ id: `e${n}`, at, kind, who, detail })

function caseOf(r: ReconRow, o: Partial<ReconCase> = {}): ReconCase {
  return {
    ...r,
    caseKey: `s:${r.id}`,
    statementList: r.statements > 0 ? [stmt()] : [],
    deposits: r.txns > 0 ? [dep(1)] : [],
    lines: [
      line(1, 128_000, 127_590),
      line(2, 64_500, 64_090),
      line(3, 33_000, 32_590),
    ],
    linesDiff: 3,
    feeDiff: 1_230,
    resolveReason: null,
    resolveNote: null,
    resolvedAt: null,
    resolvedBy: null,
    lateBiz: 0,
    overdueBiz: null,
    events: [ev(1, "opened", "2026-12-18T03:10:00Z", { status: r.status })],
    ...o,
  }
}

const DIFF = caseOf(OPEN_ROWS[0]!)
const MISSING = caseOf(OPEN_ROWS[1]!, {
  statementList: [
    stmt({
      settleId: "O-2611-04",
      payDate: "2026-12-16",
      periodFrom: "2026-11-24",
      periodTo: "2026-11-30",
      gross: 1_380_000,
      fee: 151_800,
      deduction: 23_700,
      payout: 1_204_500,
    }),
  ],
  lines: [],
  linesDiff: 0,
  feeDiff: null,
  lateBiz: null,
  overdueBiz: 4,
})
const NO_STMT = caseOf(OPEN_ROWS[2]!, {
  deposits: [
    dep(7, {
      day: "2026-12-19",
      amount: 2_431_500,
      counterparty: "모의몰C 정산대금",
    }),
  ],
  lines: [],
  linesDiff: null,
  feeDiff: null,
  lateBiz: null,
})
const RESOLVED = caseOf(OPEN_ROWS[0]!, {
  resolved: true,
  resolveReason: "fee_adjust",
  resolveNote: "12월부터 수수료율 11.2% — 오른 수수료만큼",
  resolvedAt: "2026-12-21T05:20:00Z",
  resolvedBy: "관리자 A",
  events: [
    ev(1, "opened", "2026-12-18T03:10:00Z", { status: "amount_diff" }),
    ev(
      2,
      "resolved",
      "2026-12-21T05:20:00Z",
      {
        reason: "fee_adjust",
        note: "12월부터 수수료율 11.2% — 오른 수수료만큼",
      },
      "관리자 A",
    ),
  ],
})
/** 사람 짝 입금 셋 · 줄 견줌 12줄 */
const MANUAL = caseOf(OPEN_ROWS[5]!, {
  matchKind: "manual",
  statementList: [
    stmt({ settleId: "O-2611-03", payout: 1_320_000 }),
    stmt({ settleId: "O-2611-05", payout: 1_320_000, revision: 2 }),
  ],
  deposits: [
    dep(11, { amount: 1_000_000, counterparty: "모의몰O 정산", manual: true }),
    dep(12, { amount: 1_000_000, counterparty: "모의몰O 정산", manual: true }),
    dep(13, {
      amount: 618_000,
      counterparty: "모의몰O 정산 잔액",
      manual: true,
    }),
  ],
  lines: Array.from({ length: 12 }, (_, i) =>
    line(
      20 + i,
      50_000 + i * 1_000,
      i === 11 ? null : 50_000 + i * 1_000 - 1_000,
    ),
  ),
  linesDiff: 12,
  feeDiff: null,
  lateBiz: 1,
  events: [
    ev(1, "opened", "2026-12-12T03:10:00Z", { status: "amount_diff" }),
    ev(2, "linked", "2026-12-13T02:00:00Z", {}, "관리자 A"),
  ],
})

const stmtCand = (
  n: number,
  amount: number,
  o: Partial<Extract<LinkCandidate, { kind: "statement" }>> = {},
): LinkCandidate => ({
  kind: "statement",
  id: `st-${n}`,
  accountId: uuid(901),
  settleId: `C-2612-${String(n).padStart(2, "0")}`,
  payDate: `2026-12-${String(19 - n).padStart(2, "0")}`,
  brandName: n % 2 ? "브랜드 A1" : "브랜드 A2",
  periodFrom: "2026-12-01",
  periodTo: "2026-12-07",
  amount,
  ...o,
})
const txnCand = (n: number, amount: number, cp: string): LinkCandidate => ({
  kind: "txn",
  id: `tx-${n}`,
  txnId: `K-20261217-${String(n).padStart(4, "0")}`,
  day: `2026-12-${String(18 - n).padStart(2, "0")}`,
  counterparty: cp,
  amount,
})

/** 정산서 없는 입금(2,431,500원)의 짝 후보 — 위 둘을 고르면 0 */
const STMT_CANDS = [
  stmtCand(1, 1_620_000),
  stmtCand(2, 811_500),
  stmtCand(3, 1_602_000),
  stmtCand(4, 905_000),
]
const MANY_CANDS = Array.from({ length: 12 }, (_, i) =>
  stmtCand(i + 1, 400_000 + i * 37_500),
)
const TXN_CANDS = [
  txnCand(1, 1_204_500, "모의몰 O 정산(표기 바뀜)"),
  txnCand(2, 1_200_000, "주식회사 오 정산"),
  txnCand(3, 980_000, "모의몰L 정산"),
]

export type DrawerPreview = {
  drawer: DrawerCase | null
  step: ReconQuery["step"]
  sample?: DrawerSample
}

/** &drawer= → 서랍(목록 위에 연 채) */
export function drawerSample(name: string | undefined): DrawerPreview | null {
  const d = (data: ReconCase, candidates: LinkCandidate[] | null = null) => ({
    data,
    candidates,
  })
  switch (name) {
    case undefined:
      return null
    case "diff":
      return { drawer: d(DIFF), step: null }
    case "missing":
      return { drawer: d(MISSING), step: null }
    case "manual":
      return { drawer: d(MANUAL), step: null }
    case "resolved":
      return { drawer: d(RESOLVED), step: null }
    case "resolved-done":
      return {
        drawer: d(RESOLVED),
        step: null,
        sample: {
          flash: {
            tone: "success",
            title: R.resolve.done,
            description: R.resolve.doneHelp,
          },
        },
      }
    case "loading":
      return { drawer: null, step: null, sample: { loading: true } }
    case "notfound":
      return { drawer: { notFound: true }, step: null }
    case "error":
      return { drawer: { loadError: true }, step: null }
    case "resolve":
      return {
        drawer: d(DIFF),
        step: "resolve",
        sample: {
          resolve: { reason: "fee_adjust", note: "12월부터 수수료율 11.2%" },
        },
      }
    case "resolve-pending":
      return {
        drawer: d(DIFF),
        step: "resolve",
        sample: {
          resolve: {
            reason: "fee_adjust",
            note: "12월부터 수수료율 11.2%",
            pending: true,
          },
        },
      }
    case "resolve-invalid":
      return {
        drawer: d(DIFF),
        step: "resolve",
        sample: { resolve: { errors: { reason: true, note: true } } },
      }
    case "resolve-failed":
      return {
        drawer: d(DIFF),
        step: "resolve",
        sample: {
          resolve: {
            reason: "bank_fee",
            note: "은행 이체 수수료 1,230원",
            failed: R.resolve.failedHelp,
          },
        },
      }
    case "resolve-long":
      return {
        drawer: d(DIFF),
        step: "resolve",
        sample: { resolve: { reason: "other", note: LONG_NOTE.slice(0, 198) } },
      }
    case "undo":
      return { drawer: d(RESOLVED), step: null, sample: { undo: "open" } }
    case "undo-pending":
      return { drawer: d(RESOLVED), step: null, sample: { undo: "pending" } }
    case "undo-error":
      return { drawer: d(RESOLVED), step: null, sample: { undo: "error" } }
    case "undo-conflict":
      return { drawer: d(RESOLVED), step: null, sample: { undo: "conflict" } }
    case "undo-done":
      return {
        drawer: d(DIFF),
        step: null,
        sample: { flash: { tone: "success", title: R.undo.done } },
      }
    case "link":
      return {
        drawer: d(NO_STMT, STMT_CANDS),
        step: "link",
        sample: { link: { picked: ["st-1", "st-2"] } },
      }
    case "link-one":
      return {
        drawer: d(NO_STMT, STMT_CANDS),
        step: "link",
        sample: { link: { picked: ["st-1"] } },
      }
    case "link-pending":
      return {
        drawer: d(NO_STMT, STMT_CANDS),
        step: "link",
        sample: { link: { picked: ["st-1", "st-2"], pending: true } },
      }
    case "link-failed":
      return {
        drawer: d(NO_STMT, STMT_CANDS),
        step: "link",
        sample: { link: { failed: R.conflict.linked } },
      }
    case "link-empty":
      return { drawer: d(NO_STMT, []), step: "link" }
    case "link-many":
      return {
        drawer: d(NO_STMT, MANY_CANDS),
        step: "link",
        sample: { link: { picked: MANY_CANDS.slice(0, 10).map((c) => c.id) } },
      }
    case "link-missing":
      return {
        drawer: d(MISSING, TXN_CANDS),
        step: "link",
        sample: { link: { picked: ["tx-1"] } },
      }
    case "link-done":
      return {
        drawer: d({
          ...NO_STMT,
          status: "matched",
          matchKind: "manual",
          diff: 0,
        }),
        step: null,
        sample: { flash: { tone: "success", title: R.link.done } },
      }
    default:
      return { drawer: { notFound: true }, step: null }
  }
}
