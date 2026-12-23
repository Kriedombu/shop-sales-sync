// 에이전트 화면 공용 글 — 돈 · 만 원 · 증감률 · 근거 줄(서버 · 클라이언트 모두 쓴다 · "use client" 없음)
import { dateRangeText, dateText, dateTimeText } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import type { Evidence } from "@/lib/agent/tools"

const E = COPY.screens.agent.evidence
const U = COPY.unit

export const won = (n: number) => `${n.toLocaleString("ko-KR")}${U.won}`

/** 만 원 단위 짧은 글(18만 원) — 만 원으로 나눠떨어지지 않으면 원 */
export const man = (n: number) =>
  n % 10000 === 0
    ? `${(n / 10000).toLocaleString("ko-KR")}${U.man} ${U.won}`
    : won(n)

/** 지금 → 제안 증감률(−40%) */
export const pctText = (current: number, next: number) =>
  current === 0 ? "—" : `${Math.round(((next - current) / current) * 100)}%`

export const at = (iso: string | null) => (iso ? dateTimeText(iso) : "—")

/** 근거 한 줄 → 표 칸 글(도구 결과 그대로 — 모델 글에서 옮기지 않음) */
export function evidenceRow(e: Evidence) {
  const metric = E.metrics[e.metric] ?? e.metric
  return {
    metric: e.label ? `${metric} — ${e.label}` : metric,
    period: e.from === e.to ? dateText(e.from) : dateRangeText(e.from, e.to),
    brand: e.brand ?? E.all,
    value:
      e.value === null || e.value === undefined
        ? "—"
        : typeof e.value === "string"
          ? e.value
          : e.metric === "roas"
            ? E.times(String(e.value))
            : won(e.value),
  }
}
