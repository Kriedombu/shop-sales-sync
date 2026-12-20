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

/** Content-Disposition의 파일 이름(filename*=UTF-8'' 먼저) */
export function fileNameOf(header: string | null) {
  if (!header) return ""
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (star) {
    try {
      return decodeURIComponent(star[1].trim())
    } catch {
      return ""
    }
  }
  return /filename="?([^";]+)"?/i.exec(header)?.[1] ?? ""
}

/**
 * 서버가 만드는 표 파일 내려받기(E31): 응답을 받아 본 뒤 저장 — 요청이 틀려(400) · 로그인이 끝나(401) · 서버가 못 만들면
 * 거짓을 돌려줘 화면이 「내보내지 못했습니다」를 보인다(<a download>는 실패해도 화면이 알 수 없음)
 */
export async function downloadChecked(href: string): Promise<boolean> {
  try {
    const r = await fetch(href, { credentials: "same-origin" })
    if (!r.ok) return false
    const url = URL.createObjectURL(await r.blob())
    download(url, fileNameOf(r.headers.get("content-disposition")))
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return true
  } catch {
    return false
  }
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
