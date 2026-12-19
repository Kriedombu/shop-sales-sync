// 먼저 순서 7-G — 표 → CSV · 엑셀(lib/export/file.ts)
// - CSV: UTF-8 BOM · 쉼표 · CRLF · 따옴표 · 쉼표 · 줄바꿈 칸은 따옴표로(RFC 4180)
// - 식 막기(OWASP CSV Injection): = + - @ 탭 · CR로 시작하는 글 칸 앞에 ' · 수 칸은 그대로 · 비용 넣기는 '를 떼고 읽음
import { readSheet } from "read-excel-file/node"
import { describe, expect, it } from "vitest"
import { safeText, toCsv, toXlsx } from "../../lib/export/file"
import { parseCsv, readCostSheet } from "../../lib/settings/sheet"

/** BOM을 남기고 읽음(TextDecoder 기본은 BOM을 뗌) */
const text = (/** @type {Uint8Array} */ b) =>
  new TextDecoder("utf-8", { ignoreBOM: true }).decode(b)

describe("CSV", () => {
  it("BOM · CRLF · 빈 칸 · 따옴표 이스케이프", () => {
    const b = toCsv({
      sheet: "t",
      headers: ["이름", "값"],
      rows: [
        ['쉼표, "따옴표"', 1200],
        ["줄\n바꿈", null],
      ],
    })
    expect([...b.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(text(b)).toBe(
      '\uFEFF이름,값\r\n"쉼표, ""따옴표""",1200\r\n"줄\n바꿈",\r\n',
    )
    expect(parseCsv(text(b))).toEqual([
      ["이름", "값"],
      ['쉼표, "따옴표"', "1200"],
      ["줄\n바꿈", ""],
    ])
  })

  it("식으로 시작하는 글 칸 앞에 ' · 수 칸(음수 포함)은 그대로", () => {
    for (const s of ["=1+1", "+1", "-1", "@SUM(A1)", "\tx", "\rx"])
      expect(safeText(s)).toBe(`'${s}`)
    expect(safeText("모의몰 P")).toBe("모의몰 P")
    expect(
      text(
        toCsv({
          sheet: "t",
          headers: ["a", "b"],
          rows: [["=HYPERLINK(1)", -5]],
        }),
      ),
    ).toBe("\uFEFFa,b\r\n'=HYPERLINK(1),-5\r\n")
  })
})

describe("엑셀", () => {
  it("시트 하나 · 수는 수 · 글은 글(식 막기 ' 없음 — 글 형식이라 식이 되지 않음)", async () => {
    const b = await toXlsx({
      sheet: "채널별",
      headers: ["채널", "매출(원)"],
      rows: [
        ["=1+1", 48000],
        ["모의몰 C", null],
      ],
    })
    expect(await readSheet(Buffer.from(b))).toEqual([
      ["채널", "매출(원)"],
      ["=1+1", 48000],
      ["모의몰 C", null],
    ])
  })
})

describe("비용 넣기와 맞물림", () => {
  it("내보내기가 붙인 '는 떼고 읽는다 — 다른 '는 그대로", async () => {
    const b = toCsv({
      sheet: "t",
      headers: ["대상", "값", "적용 시작일"],
      rows: [
        ["=몰", 10, "2026-12-01"],
        ["'몰", 11, "2026-12-01"],
      ],
    })
    expect(await readCostSheet("fee.csv", b)).toEqual({
      ok: true,
      lines: [
        { line: 2, target: "=몰", value: 10, effectiveFrom: "2026-12-01" },
        { line: 3, target: "'몰", value: 11, effectiveFrom: "2026-12-01" },
      ],
    })
  })
})
