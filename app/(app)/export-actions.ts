// SC-2 「내보내기」(REQ-21 · 결정 7-2 ①) — 브라우저 쪽 도우미. 서버 모듈을 값으로 가져오지 않는다(client-imports 검사)
// - 표: /api/export/<표>로 내려받기(서버가 화면과 같은 함수로 만든 파일 · 기간은 늘 밝혀 보냄 — 자정 경계에 서버 「오늘」과 어긋나지 않게)
// - PDF: 브라우저 인쇄(kriedombu-ui 인쇄 규칙이 옆 칸 · 머리 띠 · data-print-hide를 뺌)
// - 그림: html-to-image로 본문(main)을 PNG로 — 누를 때만 불러온다
import type { SalesQuery, SalesTable } from "@/lib/sales/query"
import { toSearch } from "@/lib/sales/query"

export type ExportFormat = "csv" | "xlsx"

export function exportHref(
  table: SalesTable,
  format: ExportFormat,
  q: SalesQuery,
  today: string,
) {
  const p = new URLSearchParams(toSearch(q, today).slice(1))
  p.set("from", q.from)
  p.set("to", q.to)
  p.set("format", format)
  return `/api/export/${table}?${p.toString()}`
}

/** 내려받기 — 응답의 Content-Disposition이 파일 이름을 정한다 */
export function download(href: string, name = "") {
  const a = document.createElement("a")
  a.href = href
  a.download = name
  a.rel = "noopener"
  document.body.append(a)
  a.click()
  a.remove()
}

const solid = (c: string) =>
  c && c !== "transparent" && c !== "rgba(0, 0, 0, 0)"

/** 본문을 PNG로 내려받는다. 실패하면 거짓 */
export async function savePng(name: string): Promise<boolean> {
  const node = document.querySelector<HTMLElement>("main") ?? document.body
  try {
    const { toPng } = await import("html-to-image")
    const bg = [node, document.body, document.documentElement]
      .map((n) => getComputedStyle(n).backgroundColor)
      .find(solid)
    const url = await toPng(node, {
      backgroundColor: bg,
      pixelRatio: Math.min(2, window.devicePixelRatio || 1),
      filter: (n) =>
        !(n instanceof HTMLElement && n.hasAttribute("data-print-hide")),
    })
    download(url, name)
    return true
  } catch (e) {
    console.error("그림 내보내기 실패", e)
    return false
  }
}
