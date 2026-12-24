// 입금 대조 내려받기(SC-11 · docs/spec/api.md 「입금 대조」 내보내기) — 화면 표와 같은 읽기 함수(lib/data/recon reconRowsForExport)
// 같은 거르기(기간 · 탭 status · 판매 곳 · 브랜드 · 안 맞는 꼴) · 같은 줄 차례(T-98 — 화면 요약 = 표 = 파일)
import { COPY } from "../../app/copy"
import type { Session } from "../auth/session-core"
import {
  reconQueryOf,
  reconRowsForExport,
  type ReconQuery,
  type ReconRow,
} from "../data/recon"
import type { Table } from "./file"

const R = COPY.screens.recon
const X = COPY.exports
const RX = X.recon

const HEADERS = [
  RX.id,
  R.cols.payDate,
  RX.mall,
  X.brand,
  RX.periodFrom,
  RX.periodTo,
  RX.statements,
  R.cols.expected,
  R.cols.receivedOn,
  RX.txns,
  R.cols.received,
  R.cols.counterparty,
  R.cols.diff,
  R.cols.status,
  R.tabs.resolved,
] as const

/** 상태 글(화면 상태 칸과 같은 이름 — 처리함은 따로 칸) */
function statusText(r: ReconRow) {
  if (r.status === "matched")
    return r.matchKind === "batch"
      ? R.status.batch
      : r.matchKind === "manual"
        ? R.status.manual
        : R.status.matched
  return R.status[r.status]
}

/** 주소 → 거르기(탭은 status · 기간이 틀리면 거절) */
export function reconExportQuery(
  params: URLSearchParams,
  today: string,
): ReconQuery | { error: "range" } {
  const sp: Record<string, string> = {}
  for (const [k, v] of params)
    if (k !== "format") sp[k === "status" ? "tab" : k] = v
  const { rejected, ...q } = reconQueryOf(sp, today)
  if (rejected || !params.get("from") || !params.get("to"))
    return { error: "range" }
  return q
}

export async function reconTable(
  s: Pick<Session, "db">,
  q: ReconQuery,
): Promise<Table> {
  const rows = await reconRowsForExport(s, q)
  return {
    sheet: "입금 대조",
    headers: HEADERS,
    rows: rows.map((r) => [
      r.id,
      r.payDate,
      r.mallName ?? r.mall,
      r.brandName ?? R.cols.allBrands,
      r.periodFrom,
      r.periodTo,
      r.statements,
      r.expected,
      r.receivedOn,
      r.txns,
      r.received,
      r.counterparty,
      r.status === "waiting" ? null : r.diff,
      statusText(r),
      r.resolved ? "Y" : null,
    ]),
  }
}
