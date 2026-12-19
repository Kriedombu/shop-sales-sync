// SC-6.1 연결 추가 상태 견본(먼저 순서 8 · 8-G) — LAYOUT_PREVIEW=1일 때만. 실제 부품(AddView · loading)에 견본 데이터
// 주소 /layout-preview/connections/new?state= 기본(곳 고르기) · api(API 곳 — 연결된 브랜드 표) · file(파일 곳 — 이름 · 브랜드)
// · exists(같은 이름이 이미 있음) · invalid(칸 오류) · unknown(없는 곳) · pick-error(곳 표를 못 읽음) · error(고른 곳을 못 읽음)
// · loading · forbidden(조회자)
import { AddView, type AddProps } from "@/app/(app)/connections/new/add-view"
import Loading from "@/app/(app)/connections/new/loading"
import { COPY } from "@/app/copy"
import { API_ROWS, BRANDS, TILES } from "../samples"

const A = COPY.screens.connections.addFlow

export default async function NewPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state } = await searchParams
  if (state === "loading") return <Loading />
  const viewer = state === "forbidden"
  if (state === "pick-error")
    return <AddView viewer={false} tiles={{ error: true }} pick={null} />
  const file = TILES.find((t) => t.code === "file-sales")!
  const pick: AddProps["pick"] =
    state === "api"
      ? { api: TILES[0], rows: API_ROWS }
      : state === "file" || state === "exists" || state === "invalid"
        ? { file, brands: BRANDS }
        : state === "unknown"
          ? { unknown: true }
          : state === "error"
            ? { error: true }
            : null
  const initial: AddProps["initial"] =
    state === "exists"
      ? {
          name: "오프라인 행사 매출(파일)",
          err: { form: A.file.exists },
        }
      : state === "invalid"
        ? {
            brand: null,
            err: { name: A.file.required, brand: A.file.brandUnknown },
          }
        : undefined
  return <AddView viewer={viewer} tiles={TILES} pick={pick} initial={initial} />
}
