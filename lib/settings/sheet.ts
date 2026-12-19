// SC-7 비용을 엑셀 · CSV로 한꺼번에 넣기(W7-2 · 결정 D-022) — 파일 → 줄. 쓰기는 lib/settings/write.ts setCosts(한 트랜잭션)
// 파일 꼴은 내보내기(먼저 순서 7-G)와 같다: 첫 줄 머리 「대상 · 값 · 적용 시작일」(차례 자유 · 다른 열은 무시) · CSV는 UTF-8(BOM 있어도 됨) · 엑셀은 첫 시트
// 줄 번호는 사람이 파일에서 보는 번호(머리가 1줄) — 빈 줄은 건너뛰되 번호는 센다
import { readSheet } from "read-excel-file/node"
import { COST_ROWS_MAX } from "./rules"

export const COST_SHEET_HEADERS = {
  target: "대상",
  value: "값",
  effectiveFrom: "적용 시작일",
} as const
/** 올리는 파일 크기 한도(Server Action 본문 한도 1MB 안) */
export const COST_SHEET_MAX_BYTES = 900_000

export type SheetLine = {
  line: number
  target: string
  value: number | string
  effectiveFrom: string
}
export type SheetError = "type" | "size" | "read" | "header" | "empty" | "rows"
export type SheetResult =
  { ok: true; lines: SheetLine[] } | { ok: false; error: SheetError }

export type Cell = string | number | boolean | Date | null | undefined

/** RFC 4180 CSV(따옴표 · 따옴표 안 줄바꿈 · "" 이스케이프 · CRLF) */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  const s = text.replace(/^\uFEFF/, "")
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"' && cell === "") quoted = true
    else if (ch === ",") {
      row.push(cell)
      cell = ""
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
    } else cell += ch
  }
  if (cell !== "" || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

/** 칸 → 글(엑셀 날짜 칸은 UTC 날짜 — read-excel-file은 날짜를 UTC 자정으로 준다) */
export const text = (c: Cell) =>
  c instanceof Date
    ? Number.isNaN(c.getTime())
      ? ""
      : c.toISOString().slice(0, 10)
    : c === null || c === undefined
      ? ""
      : unguard(String(c).trim())

/** 내보내기가 식 막기로 붙인 앞 '를 뗀다(lib/export/file.ts safeText — '= '+ '- '@ 꼴만) */
const unguard = (s: string) => (/^'[=+\-@]/.test(s) ? s.slice(1) : s)

/** 값 칸: 숫자 칸은 그대로 · 글이면 「%」 · 「원」 · 천 단위 쉼표를 떼고 숫자로(안 되면 글 그대로 → 쓰기 층이 format) */
export function valueOf(c: Cell): number | string {
  if (typeof c === "number") return c
  const t = text(c)
    .replace(/[,\s]/g, "")
    .replace(/(%|원)$/, "")
  return t !== "" && /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : text(c)
}

/** 2차원 칸 → 줄. 머리에 세 열이 없으면 header */
export function linesOf(grid: Cell[][]): SheetResult {
  const head = (grid[0] ?? []).map(text)
  const col = {
    target: head.indexOf(COST_SHEET_HEADERS.target),
    value: head.indexOf(COST_SHEET_HEADERS.value),
    effectiveFrom: head.indexOf(COST_SHEET_HEADERS.effectiveFrom),
  }
  if (Object.values(col).some((i) => i < 0))
    return { ok: false, error: "header" }
  const lines: SheetLine[] = []
  grid.slice(1).forEach((r, i) => {
    if (r.every((c) => text(c) === "")) return
    lines.push({
      line: i + 2,
      target: text(r[col.target]),
      value: valueOf(r[col.value]),
      effectiveFrom: text(r[col.effectiveFrom]),
    })
  })
  if (lines.length === 0) return { ok: false, error: "empty" }
  if (lines.length > COST_ROWS_MAX) return { ok: false, error: "rows" }
  return { ok: true, lines }
}

/**
 * 올린 파일 → 칸 표. 이름의 확장자로 CSV · 엑셀을 가르고, 엑셀은 zip 머리(PK)도 본다(비용 · 파일 곳이 함께 씀)
 */
export async function readGrid(
  name: string,
  bytes: Uint8Array,
): Promise<
  { ok: true; grid: Cell[][] } | { ok: false; error: "type" | "size" | "read" }
> {
  if (bytes.byteLength > COST_SHEET_MAX_BYTES)
    return { ok: false, error: "size" }
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase()
  if (ext === "csv") {
    try {
      const s = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
      return { ok: true, grid: parseCsv(s) }
    } catch {
      return { ok: false, error: "read" }
    }
  }
  if (ext === "xlsx") {
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b)
      return { ok: false, error: "read" }
    try {
      return {
        ok: true,
        grid: (await readSheet(Buffer.from(bytes))) as Cell[][],
      }
    } catch {
      return { ok: false, error: "read" }
    }
  }
  return { ok: false, error: "type" }
}

/** 올린 비용 파일 → 줄 */
export async function readCostSheet(
  name: string,
  bytes: Uint8Array,
): Promise<SheetResult> {
  const g = await readGrid(name, bytes)
  return g.ok ? linesOf(g.grid) : g
}
