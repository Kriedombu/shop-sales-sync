// 표 하나를 CSV · 엑셀 파일로(docs/spec/api.md 「내보내기 주소」 · 결정 7-2 ①)
// - CSV: UTF-8 BOM(엑셀이 한글을 깨뜨리지 않음) + 쉼표 + CRLF(RFC 4180)
// - 엑셀: .xlsx 시트 하나(write-excel-file — 비용 넣기가 읽는 read-excel-file과 같은 저자 · D-026)
// - 글 칸이 = + - @ 탭 · CR로 시작하면 앞에 '를 붙인다(OWASP 「CSV Injection」 — 표 프로그램이 식으로 실행하지 않게).
//   수 칸은 건드리지 않는다. 엑셀은 글 칸을 글 형식으로 쓰므로(식이 되지 않음) 그대로 둔다. 비용 넣기는 이 '를 떼고 읽는다(lib/settings/sheet.ts)
import writeExcelFile from "write-excel-file/node"

export type Cell = string | number | null
export type Table = {
  sheet: string
  headers: readonly string[]
  rows: Cell[][]
}

const FORMULA = /^[=+\-@\t\r]/
export const safeText = (v: string) => (FORMULA.test(v) ? `'${v}` : v)

function csvCell(c: Cell): string {
  if (c === null) return ""
  const s = typeof c === "number" ? String(c) : safeText(c)
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function toCsv(t: Table): Uint8Array<ArrayBuffer> {
  const lines = [t.headers, ...t.rows].map((r) => r.map(csvCell).join(","))
  return new TextEncoder().encode(`\uFEFF${lines.join("\r\n")}\r\n`)
}

export async function toXlsx(t: Table): Promise<Uint8Array<ArrayBuffer>> {
  const buf = await writeExcelFile([[...t.headers], ...t.rows], {
    sheet: t.sheet,
  }).toBuffer()
  return new Uint8Array(buf)
}

export const CONTENT_TYPE = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const

/** Content-Disposition — 파일 이름은 ASCII만(표 이름 · 날짜)이라 filename 하나로 충분 */
export const attachment = (name: string) => `attachment; filename="${name}"`
