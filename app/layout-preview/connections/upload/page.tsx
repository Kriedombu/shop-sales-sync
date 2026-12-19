// SC-6.5 파일 올리기 상태 견본(먼저 순서 8 · 8-G) — LAYOUT_PREVIEW=1일 때만. 실제 부품(UploadView · loading)에 견본 데이터
// 주소 /layout-preview/connections/upload?state= 기본(고른 파일 없음) · ready(머리 맞음 · 미리 보기 · 넣기 켜짐) · bad(틀린 줄 셋 · 칸 오류 넷)
// · sheet(넣을 수 없는 파일 — 머리 없음) · done(넣음) · failed(서버에 닿지 못함) · notfile(API 곳) · notfound(거절) · error
// · loading · forbidden(조회자)
import Loading from "@/app/(app)/connections/[id]/upload/loading"
import {
  UploadView,
  type UploadInitial,
} from "@/app/(app)/connections/[id]/upload/upload-view"
import { COPY } from "@/app/copy"
import { FILE_ID, previewSample } from "../samples"

const U = COPY.screens.connections.uploadFlow
const conn = {
  id: FILE_ID,
  name: "오프라인 행사 매출(파일) · 브랜드 A1",
  kind: "sales" as const,
  file: true,
}
const NAME = "팝업-성수-12월-매출.csv"

export default async function UploadPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state } = await searchParams
  if (state === "loading") return <Loading />
  if (state === "notfound") return <UploadView viewer={false} conn={null} />
  if (state === "error")
    return <UploadView viewer={false} conn={{ error: true }} />
  if (state === "notfile")
    return <UploadView viewer={false} conn={{ ...conn, file: false }} />
  const initial: UploadInitial | undefined =
    state === "ready"
      ? { fileName: NAME, preview: previewSample("ready") }
      : state === "bad"
        ? { fileName: NAME, preview: previewSample("bad") }
        : state === "sheet"
          ? {
              fileName: "매출-머리없음.xlsx",
              preview: {
                head: [{ header: "2026-12-13", field: null }],
                sheet: "header",
                total: 0,
                sample: [],
                errors: [],
              },
              sheet: U.sheet.header,
            }
          : state === "done"
            ? {
                fileName: NAME,
                preview: previewSample("ready"),
                done: { rows: 1240, inserted: 1228, deduped: 12 },
              }
            : state === "failed"
              ? {
                  fileName: NAME,
                  preview: previewSample("ready"),
                  failed: true,
                }
              : undefined
  return (
    <UploadView viewer={state === "forbidden"} conn={conn} initial={initial} />
  )
}
