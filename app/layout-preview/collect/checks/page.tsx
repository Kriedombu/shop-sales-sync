// 「확인 필요」 칸의 상태 견본(먼저 순서 6 결정 6-2 ① · 그림 판정용) — LAYOUT_PREVIEW=1일 때만 열린다.
// 실제 화면(app/(app)/collect)과 같은 부품(CollectView · ChecksBlock · loading.tsx)에 견본 데이터를 넣는다.
// 주소 /layout-preview/collect/checks?state= 기본(없음) · empty · loading · error · many · long — 실제 데이터 화면은 test/e2e/checks-screen.test.mjs가 찍는다
import { dateTimeText } from "kriedombu-ui"
import { checkRow, type ChecksPage } from "@/lib/data/checks"
import { CollectView } from "@/app/(app)/collect/collect-view"
import Loading from "@/app/(app)/collect/loading"

const AT = (min: number) =>
  new Date(Date.parse("2026-12-18T23:15:00Z") - min * 60000)

type Raw = Parameters<typeof checkRow>[0]
const conflict = (
  id: number,
  o: Partial<Raw> & { source: string; brand: string; external_id: string },
): Raw => ({
  kind: "conflict",
  id: String(id),
  at: AT(id * 7),
  rule: "same_revision",
  current_won: "48900",
  incoming_won: "52300",
  revision: 2,
  revised_at: null,
  gap: null,
  acked_at: null,
  acked_by: null,
  ...o,
})
const gap = (id: number, source: string, brand: string): Raw => ({
  kind: "gap",
  id: String(id),
  at: AT(id * 7),
  source,
  brand,
  external_id: null,
  rule: null,
  current_won: null,
  incoming_won: null,
  revision: null,
  revised_at: null,
  gap: {
    from: "2026-12-09",
    to: "2026-12-17",
    first_total: 412,
    last_total: 382,
  },
  acked_at: null,
  acked_by: null,
})

const BASE: Raw[] = [
  conflict(1, {
    source: "모의몰 P",
    brand: "브랜드 A1",
    external_id: "261216-0012",
  }),
  gap(2, "모의몰 O", "브랜드 A2"),
  conflict(3, {
    source: "모의몰 C",
    brand: "브랜드 A1",
    external_id: "70412",
    rule: "same_revised_at",
    revision: null,
    revised_at: new Date("2026-12-17T02:14:09Z"),
    current_won: "129000",
    incoming_won: "119000",
  }),
  conflict(4, {
    source: "매체 M",
    brand: "브랜드 A2",
    external_id: "2026-12-15|M1-08",
    current_won: "432600",
    incoming_won: "495500",
    revision: 3,
    acked_at: new Date("2026-12-18T23:40:00Z"),
    acked_by: "김운영",
  }),
]

const LONG_BRAND =
  "브랜드 A1(고객사 A 온라인 사업부 · 자사몰 외 위탁 판매 채널 묶음)"

function pageOf(state: string | undefined): ChecksPage | { error: true } {
  if (state === "empty") return { rows: [], total: 0, page: 1 }
  if (state === "error") return { error: true }
  if (state === "many")
    return {
      rows: Array.from({ length: 20 }, (_, i) =>
        checkRow(
          i % 5 === 1
            ? gap(i + 1, "모의몰 O", `브랜드 A${(i % 2) + 1}`)
            : conflict(i + 1, {
                source: ["모의몰 P", "매체 M", "모의몰 L", "모의몰 C"][i % 4],
                brand: `브랜드 A${(i % 2) + 1}`,
                external_id: `2612${String(10 + (i % 8)).padStart(2, "0")}-${String(100 + i * 3).padStart(4, "0")}`,
                current_won: String(10000 + i * 1300),
                incoming_won: String(10900 + i * 1300),
              }),
        ),
      ),
      total: 47,
      page: 1,
    }
  if (state === "long")
    return {
      rows: [
        checkRow({
          ...BASE[0],
          brand: LONG_BRAND,
          external_id: "261216-0012-PARTIAL-REFUND-RETRY-000000000047",
          current_won: "1234567890",
          incoming_won: "1234568890",
        }),
        checkRow({ ...BASE[1], brand: LONG_BRAND }),
        ...BASE.slice(2).map(checkRow),
      ],
      total: 4,
      page: 1,
    }
  return { rows: BASE.map(checkRow), total: BASE.length, page: 1 }
}

export default async function ChecksPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state } = await searchParams
  if (state === "loading") return <Loading />
  return (
    <CollectView
      viewer={false}
      today="2026-12-19"
      next={dateTimeText("2026-12-19T09:00:00Z")}
      alerts={{
        failed: { count: 0, where: null, error: null, jobId: null },
        paused: 0,
        sources: [
          { value: "mall_p", label: "모의몰 P" },
          { value: "media_m", label: "매체 M" },
        ],
        unchecked: 3,
      }}
      filter={{ page: 1, trigger: "all", status: "all", q: "" }}
      runs={{
        rows: [
          {
            type: "run",
            id: "6f1c2a40-0000-4000-8000-000000000001",
            at: dateTimeText("2026-12-18T21:00:04Z"),
            trigger: "예약",
            jobs: 12,
            fetched: 12040,
            inserted: 11982,
            deduped: 58,
            retries: 0,
            took: "3분 12초",
            state: "ok",
            open: 0,
            jobId: "6f1c2a40-0000-4000-8000-0000000000a1",
          },
        ],
        total: 1,
        page: 1,
        filter: { page: 1, trigger: "all", status: "all", q: "" },
      }}
      hours={Array.from({ length: 12 }, (_, i) => ({
        hour: String(i * 2).padStart(2, "0"),
        jobs: i === 3 ? 12 : 0,
        tone: i === 3 ? ("success" as const) : null,
      }))}
      job={null}
      active={0}
      checks={pageOf(state)}
      last={{
        trigger: "예약",
        at: dateTimeText("2026-12-18T21:00:00Z"),
        jobs: 12,
        done: 12,
        waiting: 0,
        failed: 0,
      }}
    />
  )
}
