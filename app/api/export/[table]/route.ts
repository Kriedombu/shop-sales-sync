// GET /api/export/<표>?format=csv|xlsx&… — 표를 파일로(docs/spec/api.md 「내보내기 주소」 · REQ-21 · E31 · T-53)
// - 세션(없으면 401) · 고객사는 세션에서 · 조회자도 됨(읽기만)
// - 통합 매출 표(channels · ads · daily · products)는 화면과 같은 조건 글(from · to · brand · group · vat · compare · campaign · product · status)
// - 비용 표(costs)는 kind=fee_rate|cogs_rate|shipping_won — 비용 넣기의 꼴 그대로
// - 수집 로그(runs)는 from · to(92일까지 · 오늘까지) · 화면 거르기(trigger · status · q) · jobs=1이면 작업마다 한 줄(결정 8-5 ①)
// - 입금 대조(recon)는 from · to(90일까지 · 오늘까지 · 없으면 400) · status=<탭> · source · brand · kind — 화면 표와 같은 줄(SC-11 · T-98)
// - 사건 줄(events)은 job=<작업 ID> 하나 · 화면 거르기(group · error · q). 없거나 다른 고객사의 작업은 404(E14)
// - 틀린 요청은 400 · 파일을 만들지 않고 기록도 남기지 않는다
import { randomUUID } from "node:crypto"
import { readSession } from "@/lib/auth/guard"
import { attachment, CONTENT_TYPE, toCsv, toXlsx } from "@/lib/export/file"
import {
  costTable,
  isCostKind,
  SALES_TABLES,
  salesTable,
  type SalesTable,
} from "@/lib/export/sales"
import { eventFilterOf, getJobDetail } from "@/lib/data/job"
import { runFilterOf } from "@/lib/data/runs"
import { reconExportQuery, reconTable } from "@/lib/export/recon"
import { checkRange, eventsTable, runsTable } from "@/lib/export/runs"
import { kstToday, parseSalesQuery, type Params } from "@/lib/sales/query"
import { recordExport } from "@/lib/settings/write"

export const dynamic = "force-dynamic"

const FORMATS = ["csv", "xlsx"] as const
type Format = (typeof FORMATS)[number]

const invalid = (reason: string) =>
  Response.json({ code: "INVALID", reason }, { status: 400 })

export async function GET(
  req: Request,
  ctx: { params: Promise<{ table: string }> },
) {
  const s = await readSession()
  if (!s) return Response.json({ code: "UNAUTHENTICATED" }, { status: 401 })
  const requestId = req.headers.get("x-request-id") ?? randomUUID()
  const { table } = await ctx.params
  const url = new URL(req.url)
  const format = url.searchParams.get("format") ?? ""
  if (!(FORMATS as readonly string[]).includes(format)) return invalid("format")
  const fmt = format as Format
  const today = kstToday()

  let file: Awaited<ReturnType<typeof salesTable>>
  let name: string
  let detail: Record<string, unknown>
  if (table === "costs") {
    const kind = url.searchParams.get("kind") ?? ""
    if (!isCostKind(kind)) return invalid("kind")
    file = await costTable(s, kind)
    name = `costs-${kind}-${today}.${fmt}`
    detail = { table, format: fmt, kind, rows: file.rows.length }
  } else if (table === "runs") {
    const range = checkRange(
      url.searchParams.get("from"),
      url.searchParams.get("to"),
      today,
    )
    if ("error" in range) return invalid(range.error)
    const filter = runFilterOf(Object.fromEntries(url.searchParams))
    const perJob = url.searchParams.get("jobs") === "1"
    file = await runsTable(s, filter, range, perJob)
    name = `collect-runs-${range.from}-${range.to}.${fmt}`
    detail = {
      table,
      format: fmt,
      from: range.from,
      to: range.to,
      jobs: perJob,
      rows: file.rows.length,
    }
  } else if (table === "recon") {
    const q = reconExportQuery(url.searchParams, today)
    if ("error" in q) return invalid(q.error)
    file = await reconTable(s, q)
    name = `recon-${q.from}-${q.to}.${fmt}`
    detail = {
      table,
      format: fmt,
      from: q.from,
      to: q.to,
      status: q.tab,
      rows: file.rows.length,
    }
  } else if (table === "events") {
    const job = await getJobDetail(s, url.searchParams.get("job") ?? "")
    if (!job) return Response.json({ code: "NOT_FOUND" }, { status: 404 })
    const filter = eventFilterOf(Object.fromEntries(url.searchParams))
    file = await eventsTable(s, job.id, filter)
    name = `collect-events-${job.id.slice(0, 8)}.${fmt}`
    detail = { table, format: fmt, job: job.id, rows: file.rows.length }
  } else if ((SALES_TABLES as readonly string[]).includes(table)) {
    const params: Params = {}
    for (const [k, v] of url.searchParams) if (k !== "format") params[k] = v
    const q = parseSalesQuery(params, today)
    if (!q.ok) return invalid(q.error)
    file = await salesTable(s, table as SalesTable, q.value, today)
    name = `sales-${table}-${q.value.from}-${q.value.to}.${fmt}`
    detail = {
      table,
      format: fmt,
      from: q.value.from,
      to: q.value.to,
      rows: file.rows.length,
    }
  } else return invalid("table")

  const body = fmt === "csv" ? toCsv(file) : await toXlsx(file)
  await recordExport(s, requestId, detail)
  return new Response(body, {
    headers: {
      "Content-Type": CONTENT_TYPE[fmt],
      "Content-Disposition": attachment(name),
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
    },
  })
}
