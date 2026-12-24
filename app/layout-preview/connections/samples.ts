// SC-6 연결 상태 견본의 견본 데이터(먼저 순서 8 · 8-G) — DB를 쓰지 않는다. 실제 부품(app/(app)/connections)에 넣는다
// 긴 이름 · 큰 수 · 많은 줄로 넘침을 본다. ID는 고정 UUID(주소 · 링크가 실제 꼴)
import type {
  ConnView,
  DayView,
  DetailView,
  HistoryView,
} from "@/app/(app)/connections/conn-view"
import type { ConnList } from "@/app/(app)/connections/connections-view"
import type { SourceTile } from "@/app/(app)/connections/new/add-view"
import { COPY } from "@/app/copy"
import type { FilePreview } from "@/lib/ops/files"

const C = COPY.screens.connections
const J = COPY.screens.job
const DASH = C.dash
const FILE_KIND = C.kind.file
const FILE_EVERY = C.every.file

export const TODAY = "2026-12-18"
const uuid = (n: number) =>
  `5b0e7c10-0000-4000-8000-${String(n).padStart(12, "0")}`
export const ID = uuid(1)
export const FILE_ID = uuid(2)

const row = (n: number, o: Partial<ConnView> = {}): ConnView => ({
  id: uuid(n),
  name: "모의몰 P · 브랜드 A1",
  kind: C.kind.sales,
  every: C.every.api,
  last: "2026-12-18 06:12",
  reflected: C.reflected("2026-12-17"),
  next: "2026-12-18 18:00",
  state: "ok",
  auto: false,
  ...o,
})

const BASE_ROWS: ConnView[] = [
  row(1),
  row(3, {
    name: "모의몰 C · 브랜드 A1",
    state: "running",
    last: "2026-12-18 06:13",
  }),
  row(4, {
    name: "모의몰 O · 브랜드 A2",
    state: "retry",
    reflected: C.reflected("2026-12-16"),
  }),
  row(5, {
    name: "모의몰 L · 브랜드 A2",
    state: "failed",
    last: "2026-12-17 18:09",
    reflected: C.reflected("2026-12-16"),
  }),
  row(6, {
    name: "매체 G · 브랜드 A1",
    kind: C.kind.ad,
    state: "late",
    reflected: C.reflected("2026-12-15"),
  }),
  row(7, {
    name: "매체 M · 브랜드 A2",
    kind: C.kind.ad,
    state: "paused",
    auto: true,
    next: DASH,
  }),
  row(8, {
    name: "모의몰 P · 브랜드 A2",
    state: "paused",
    next: DASH,
  }),
  // 뒤 순서 13 — 정산서 · 은행 통장(브랜드 없음 「고객사 전체」 · 시안 W13 BankListSian)
  row(10, { name: "정산서 P · 브랜드 A1", kind: C.kind.settlement }),
  row(11, { name: "모의은행 K · 고객사 전체", kind: C.kind.bank }),
  row(2, {
    name: "오프라인 행사 매출(파일)",
    kind: FILE_KIND,
    every: FILE_EVERY,
    last: DASH,
    reflected: DASH,
    next: DASH,
    state: "never",
  }),
]

const LONG =
  "브랜드 A1 겨울 한정 팝업 스토어 · 성수동 · 현장 결제 매출(카드 · 현금 · 상품권 합) 파일"

export function listSample(state: string | undefined): ConnList {
  if (state === "error") return { error: true }
  if (state === "empty")
    return {
      rows: [],
      total: 0,
      all: 0,
      sales: 0,
      ad: 0,
      settlement: 0,
      bank: 0,
      failed: 0,
      page: 1,
    }
  if (state === "none")
    return {
      rows: [],
      total: 0,
      all: 10,
      sales: 5,
      ad: 2,
      settlement: 1,
      bank: 1,
      failed: 1,
      page: 1,
    }
  if (state === "many") {
    const rows = Array.from({ length: 20 }, (_, i) =>
      row(100 + i, {
        name: `${["모의몰 P", "모의몰 C", "모의몰 O", "모의몰 L", "매체 G", "매체 M"][i % 6]} · 브랜드 B${i + 1}`,
        state: (
          [
            "ok",
            "late",
            "retry",
            "failed",
            "running",
            "paused",
            "never",
          ] as const
        )[i % 7],
      }),
    )
    return {
      rows,
      total: 87,
      all: 87,
      sales: 50,
      ad: 26,
      settlement: 8,
      bank: 1,
      failed: 9,
      page: 2,
    }
  }
  if (state === "long")
    return {
      rows: [
        row(9, {
          name: `${LONG} · 브랜드 A1`,
          kind: FILE_KIND,
          every: FILE_EVERY,
          next: DASH,
        }),
        ...BASE_ROWS,
      ],
      total: 11,
      all: 11,
      sales: 5,
      ad: 2,
      settlement: 1,
      bank: 1,
      failed: 1,
      page: 1,
    }
  return {
    rows: BASE_ROWS,
    total: 10,
    all: 10,
    sales: 5,
    ad: 2,
    settlement: 1,
    bank: 1,
    failed: 1,
    page: 1,
  }
}

/** 상세 머리 · 탭의 연결 — ?state= ok · failed · auto · paused · file · file-empty · long */
export function detailSample(state: string | undefined): DetailView {
  const base: DetailView = {
    ...row(1),
    source: "mall-p",
    brand: "b1",
    sourceName: "모의몰 P",
    brandName: "브랜드 A1",
    fileName: null,
    file: false,
    meta: C.detail.meta("모의몰 P", "고객사 A", C.every.api),
    pausedAt: null,
    autoPaused: null,
    failures: 0,
    threshold: 3,
    fix: null,
    credential: {
      clientId: "tenant-a-mall-p-b1",
      secret: C.detail.settings.secretValue("3f9c", "12.02"),
    },
    hasFileRows: false,
  }
  if (state === "failed")
    return {
      ...base,
      id: uuid(5),
      name: "모의몰 L · 브랜드 A2",
      sourceName: "모의몰 L",
      meta: C.detail.meta("모의몰 L", "고객사 A", C.every.api),
      state: "failed",
      last: "2026-12-17 18:09",
      failures: 2,
      fix: { ...J.fix.auth_invalid, reconnect: true },
    }
  if (state === "auto")
    return {
      ...base,
      state: "paused",
      auto: true,
      next: DASH,
      pausedAt: "2026-12-18 06:31",
      autoPaused: { failures: 3, at: "2026-12-18 06:31" },
      failures: 3,
      fix: { ...J.fix.http_5xx, reconnect: false },
    }
  if (state === "paused")
    return {
      ...base,
      state: "paused",
      next: DASH,
      pausedAt: "2026-12-18 09:02",
    }
  if (state === "file" || state === "file-empty")
    return {
      ...base,
      id: FILE_ID,
      name: "오프라인 행사 매출(파일) · 브랜드 A1",
      kind: FILE_KIND,
      every: FILE_EVERY,
      next: DASH,
      source: "file-sales",
      sourceName: "파일로 넣는 매출",
      fileName: "오프라인 행사 매출(파일)",
      file: true,
      meta: C.detail.meta("파일로 넣는 매출", "고객사 A", FILE_EVERY),
      credential: null,
      state: state === "file" ? "ok" : "never",
      last: state === "file" ? "2026-12-17 14:20" : DASH,
      reflected: state === "file" ? C.reflected("2026-12-17") : DASH,
      hasFileRows: state === "file",
    }
  if (state === "long")
    return {
      ...base,
      name: `${LONG} · 브랜드 A1`,
      meta: C.detail.meta(LONG, "고객사 A", C.every.api),
      fix: {
        title: J.fix.http_5xx.title,
        help: `${J.fix.http_5xx.help} ${J.fix.http_5xx.help}`,
        reconnect: false,
      },
    }
  return base
}

export function daysSample(): DayView[] {
  const tones: DayView["tone"][] = [
    "success",
    "success",
    "warning",
    "success",
    "danger",
    "accent",
    "success",
  ]
  return tones.map((tone, i) => ({
    label: `12.${String(12 + i).padStart(2, "0")}`,
    jobs: [2, 2, 3, 2, 4, 1, 2][i],
    tone,
  }))
}

const hist = (i: number, o: Partial<HistoryView> = {}): HistoryView => ({
  id: `7a2d3b50-0000-4000-8000-${String(i).padStart(12, "0")}`,
  at: `2026-12-${String(18 - Math.floor(i / 2)).padStart(2, "0")} ${i % 2 ? "18" : "06"}:12`,
  status: "done",
  statusLabel: J.status.done,
  trigger: "예약",
  took: "41초",
  fetched: 1284 - i * 7,
  inserted: 12 + i,
  deduped: 1272 - i * 8,
  error: null,
  past: null,
  ...o,
})

export function historySample(state: string | undefined) {
  if (state === "history-error") return { error: true as const }
  if (state === "history-empty")
    return { rows: [], total: 0, page: 1, pages: 1 }
  const rows: HistoryView[] = [
    hist(0, {
      status: "running",
      statusLabel: J.status.running,
      trigger: "지금 수집 — 김운영",
      took: "도는 중 · 12초",
    }),
    hist(1, {
      status: "retry_wait",
      statusLabel: J.status.retry_wait,
      took: "3분 04초",
    }),
    hist(2, {
      status: "failed_final",
      statusLabel: J.status.failed_final,
      error: J.fix.auth_invalid.title,
      fetched: 0,
      inserted: 0,
      deduped: 0,
    }),
    hist(3, { trigger: "기간 다시 수집 — 김운영" }),
    hist(4, {
      status: "cancelled",
      statusLabel: J.status.cancelled,
      trigger: "처음부터 다시 받기 — 김운영",
    }),
    hist(5),
    hist(6),
  ]
  if (state === "history-many")
    return {
      rows: Array.from({ length: 20 }, (_, i) => hist(i + 20)),
      total: 214,
      page: 3,
      pages: 11,
    }
  return { rows, total: rows.length, page: 1, pages: 1 }
}

export const TILES: SourceTile[] = [
  {
    code: "mall-p",
    name: "모의몰 P",
    kind: "sales",
    transport: "api",
    connected: 2,
  },
  {
    code: "mall-c",
    name: "모의몰 C",
    kind: "sales",
    transport: "api",
    connected: 2,
  },
  {
    code: "mall-o",
    name: "모의몰 O",
    kind: "sales",
    transport: "api",
    connected: 2,
  },
  {
    code: "mall-l",
    name: "모의몰 L",
    kind: "sales",
    transport: "api",
    connected: 2,
  },
  { code: "ad-g", name: "매체 G", kind: "ad", transport: "api", connected: 2 },
  { code: "ad-m", name: "매체 M", kind: "ad", transport: "api", connected: 2 },
  {
    code: "file-sales",
    name: "파일로 넣는 매출",
    kind: "sales",
    transport: "file",
    connected: 1,
  },
  {
    code: "file-ad",
    name: "파일로 넣는 광고비",
    kind: "ad",
    transport: "file",
    connected: 0,
  },
]

export const API_ROWS: ConnView[] = [
  row(1),
  row(8, {
    name: "모의몰 P · 브랜드 A2",
    state: "failed",
    reflected: C.reflected("2026-12-16"),
  }),
]

export const BRANDS = [
  { id: "b1", name: "브랜드 A1" },
  { id: "b2", name: "브랜드 A2" },
]

/** 파일 올리기 미리 보기 — ?state= ready(틀린 줄 0) · bad(틀린 줄 셋) */
export function previewSample(state: string | undefined): FilePreview {
  const head: FilePreview["head"] = [
    { header: "날짜", field: "day" },
    { header: "줄 키", field: "key" },
    { header: "금액", field: "amount" },
    { header: "주문 수", field: "orders" },
    { header: "메모", field: null },
  ]
  const sample = [1, 2, 3, 4, 5].map((i) => ({
    line: i + 1,
    cells: {
      day: `2026-12-${String(12 + i).padStart(2, "0")}`,
      key: `팝업-성수-${i}`,
      amount: String(1_204_000 + i * 31_500),
      orders: String(80 + i),
    },
  }))
  if (state === "bad")
    return {
      head,
      sheet: null,
      total: 1240,
      sample: [
        ...sample.slice(0, 2),
        {
          line: 4,
          cells: {
            day: "12/15",
            key: "팝업-성수-3",
            amount: "1,298,500",
            orders: "83",
          },
        },
        ...sample.slice(3),
      ],
      errors: [
        { line: 4, field: "day", code: "format" },
        { line: 4, field: "amount", code: "format" },
        { line: 118, field: "day", code: "range" },
        { line: 902, field: "key", code: "duplicate" },
      ],
    }
  return { head, sheet: null, total: 1240, sample, errors: [] }
}
