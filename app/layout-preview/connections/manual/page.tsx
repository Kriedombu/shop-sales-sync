// SC-6.6 손 입력 상태 견본(먼저 순서 8 · 8-G) — LAYOUT_PREVIEW=1일 때만. 실제 부품(ManualView · loading)에 견본 데이터
// 주소 /layout-preview/connections/manual?state= 기본(빈 줄 하나) · rows(세 줄) · errors(칸 오류 — 서버가 돌려준 줄 · 칸)
// · done(넣음) · failed(넣지 못함) · ad(광고비 곳 — 칸 다섯) · notfile(API 곳) · notfound(거절) · error · loading · forbidden(조회자)
// 좁은 폭(줄마다 묶음 꼴)은 폭에 따라 저절로(useWidth) — 360에서 본다
import Loading from "@/app/(app)/connections/[id]/manual/loading"
import {
  ManualView,
  type ManualInitial,
  type ManualRow,
} from "@/app/(app)/connections/[id]/manual/manual-view"
import { COPY } from "@/app/copy"
import { FILE_ID, TODAY } from "../samples"

const C = COPY.screens.connections
const U = C.uploadFlow
const conn = {
  id: FILE_ID,
  name: "오프라인 행사 매출(파일) · 브랜드 A1",
  kind: "sales" as const,
  file: true,
}
const ROWS: ManualRow[] = [
  {
    id: "r1",
    day: "2026-12-16",
    key: "팝업-성수-1",
    amount: "1,204,000",
    orders: "81",
  },
  {
    id: "r2",
    day: "2026-12-17",
    key: "팝업-성수-2",
    amount: "1,235,500",
    orders: "82",
  },
  { id: "r3", day: TODAY, key: "", amount: "987,000", orders: "" },
]

export default async function ManualPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state } = await searchParams
  if (state === "loading") return <Loading />
  if (state === "notfound")
    return <ManualView viewer={false} conn={null} today={TODAY} />
  if (state === "error")
    return <ManualView viewer={false} conn={{ error: true }} today={TODAY} />
  if (state === "notfile")
    return (
      <ManualView
        viewer={false}
        conn={{ ...conn, file: false }}
        today={TODAY}
      />
    )
  const initial: ManualInitial | undefined =
    state === "rows"
      ? { rows: ROWS }
      : state === "errors"
        ? {
            rows: [
              ROWS[0],
              { ...ROWS[1], day: "12/17", amount: "1,235,500원" },
              { ...ROWS[2], day: "2026-09-01" },
            ],
            errs: {
              r2: { day: U.why["day:format"], amount: C.manual.number },
              r3: { day: U.why["day:range"] },
            },
          }
        : state === "done"
          ? { rows: ROWS, done: { rows: 3, inserted: 2, deduped: 1 } }
          : state === "failed"
            ? { rows: ROWS, formError: C.manual.errorHelp }
            : undefined
  return (
    <ManualView
      viewer={state === "forbidden"}
      conn={state === "ad" ? { ...conn, kind: "ad" } : conn}
      today={TODAY}
      initial={initial}
    />
  )
}
