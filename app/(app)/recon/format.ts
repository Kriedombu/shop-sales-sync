// SC-11 입금 대조 글 꼴 — 금액 · 부호 금액(빼는 값은 U+2212 「−」 · 시안 W13 w13-data.ts와 같음) · 짧은 날짜 · 건 이름
import { dateRangeText, dateText } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import type { ReconRow } from "@/lib/data/recon"
import type { ReconStatus } from "@/lib/data/recon-query"

const R = COPY.screens.recon

const U = COPY.unit

export const won = (n: number) => `${n.toLocaleString("ko-KR")}${U.won}`

export const signed = (n: number) =>
  n === 0
    ? `0${U.won}`
    : `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("ko-KR")}${U.won}`

/** 날짜 하나(12.18) — 없으면 「—」 */
export const day = (v: string | null) =>
  v ? dateText(v, { style: "short" }) : "—"

/** 정산 기간(12.01 - 12.15) — 없으면 null */
export const period = (from: string | null, to: string | null) =>
  from && to ? dateRangeText(from, to, { style: "short" }) : null

/** 판매 곳 · 브랜드 */
export const placeOf = (r: Pick<ReconRow, "mall" | "mallName" | "brandName">) =>
  [r.mallName ?? r.mall ?? "—", r.brandName ?? R.cols.allBrands].join(" · ")

/** 건 이름(서랍 제목 · 되돌리기 창) — 판매 곳 · 브랜드 · 정산 기간 */
export const caseTitle = (
  r: Pick<
    ReconRow,
    "mall" | "mallName" | "brandName" | "periodFrom" | "periodTo" | "receivedOn"
  >,
) =>
  [placeOf(r), period(r.periodFrom, r.periodTo) ?? day(r.receivedOn)].join(
    " · ",
  )

export type StatusKind = "success" | "warning" | "danger" | "info"

/** 상태 칸 — 아이콘 + 글(색에 기대지 않음 · 판정 W13-7) */
export function statusOf(
  r: Pick<ReconRow, "status" | "resolved" | "matchKind">,
): { label: string; kind: StatusKind } {
  if (r.resolved) return { label: R.status.resolved, kind: "info" }
  const s: ReconStatus = r.status
  if (s === "matched")
    return {
      label:
        r.matchKind === "batch"
          ? R.status.batch
          : r.matchKind === "manual"
            ? R.status.manual
            : R.status.matched,
      kind: "success",
    }
  if (s === "late") return { label: R.status.late, kind: "success" }
  if (s === "waiting") return { label: R.status.waiting, kind: "info" }
  if (s === "missing" || s === "no_statement")
    return { label: R.status[s], kind: "danger" }
  return { label: R.status[s], kind: "warning" }
}
