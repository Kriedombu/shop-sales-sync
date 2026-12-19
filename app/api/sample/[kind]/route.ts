// GET /api/sample/<sales|ad>?format=csv|xlsx — 파일로 넣는 곳의 견본 파일(SC-6.5 「견본 파일 내려받기」 · REQ-27)
// - 세션(없으면 401) · 조회자도 됨(고객사 데이터가 없는 견본) · 머리는 그 종류의 칸 그대로 · 줄은 어제 · 그제(그대로 올려도 들어감)
import { readSession } from "@/lib/auth/guard"
import { attachment, CONTENT_TYPE, toCsv, toXlsx } from "@/lib/export/file"
import { fileSample } from "@/lib/ops/files"
import { kstToday } from "@/lib/sales/query"

export const dynamic = "force-dynamic"

export async function GET(
  req: Request,
  { params }: { params: Promise<{ kind: string }> },
) {
  const s = await readSession()
  if (!s) return Response.json({ code: "UNAUTHENTICATED" }, { status: 401 })
  const { kind } = await params
  if (kind !== "sales" && kind !== "ad")
    return Response.json({ code: "NOT_FOUND" }, { status: 404 })
  const format = new URL(req.url).searchParams.get("format") ?? "csv"
  if (format !== "csv" && format !== "xlsx")
    return Response.json({ code: "INVALID", reason: "format" }, { status: 400 })
  const t = fileSample(kind, kstToday())
  const body = format === "csv" ? toCsv(t) : await toXlsx(t)
  return new Response(body, {
    headers: {
      "Content-Type": CONTENT_TYPE[format],
      "Content-Disposition": attachment(`sample-${kind}.${format}`),
      "Cache-Control": "no-store",
    },
  })
}
