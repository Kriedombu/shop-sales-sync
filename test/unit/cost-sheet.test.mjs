// SC-7 비용 엑셀 · CSV 넣기(W7-2 · D-022)의 파일 읽기 — lib/settings/sheet.ts
// 엑셀은 write-excel-file로 만든 실제 .xlsx를 read-excel-file로 다시 읽는다(내보내기 7-G와 같은 두 라이브러리)
import { describe, expect, it } from "vitest"
import writeExcelFile from "write-excel-file/node"
import {
  COST_SHEET_MAX_BYTES,
  parseCsv,
  readCostSheet,
} from "../../lib/settings/sheet"

const enc = (/** @type {string} */ s) => new TextEncoder().encode(s)

describe("CSV", () => {
  it("BOM · 따옴표 · 따옴표 안 쉼표 · CRLF · 빈 줄은 건너뛰되 줄 번호는 셈", async () => {
    const csv =
      '\uFEFF적용 시작일,대상,값,바꾼 사람\r\n2026-12-01,모의몰 P,10.5%,"가, 나"\r\n\r\n2026-12-01,"모의몰 ""C""","1,000원",\r\n'
    expect(await readCostSheet("costs.csv", enc(csv))).toEqual({
      ok: true,
      lines: [
        {
          line: 2,
          target: "모의몰 P",
          value: 10.5,
          effectiveFrom: "2026-12-01",
        },
        {
          line: 4,
          target: '모의몰 "C"',
          value: 1000,
          effectiveFrom: "2026-12-01",
        },
      ],
    })
  })

  it("숫자가 아닌 값은 글 그대로(쓰기 층이 format으로 거절)", async () => {
    const r = await readCostSheet(
      "a.CSV",
      enc("대상,값,적용 시작일\nb1,열,2026-12-01\n"),
    )
    expect(r).toMatchObject({ ok: true, lines: [{ value: "열" }] })
  })

  it("따옴표 안 줄바꿈은 한 칸", () => {
    expect(parseCsv('a,"b\nc"\nd,e')).toEqual([
      ["a", "b\nc"],
      ["d", "e"],
    ])
  })

  it("머리 없음 · 줄 없음 · UTF-8 아님 · 크기 넘음 · 501줄 · 모르는 꼴 → 까닭", async () => {
    expect(await readCostSheet("a.csv", enc("이름,값\nb1,3\n"))).toEqual({
      ok: false,
      error: "header",
    })
    expect(
      await readCostSheet("a.csv", enc("대상,값,적용 시작일\n,,\n")),
    ).toEqual({ ok: false, error: "empty" })
    expect(
      await readCostSheet("a.csv", new Uint8Array([0xff, 0xfe, 0x00])),
    ).toEqual({ ok: false, error: "read" })
    expect(
      await readCostSheet("a.csv", new Uint8Array(COST_SHEET_MAX_BYTES + 1)),
    ).toEqual({ ok: false, error: "size" })
    const many = "대상,값,적용 시작일\n" + "b1,1,2026-12-01\n".repeat(501)
    expect(await readCostSheet("a.csv", enc(many))).toEqual({
      ok: false,
      error: "rows",
    })
    expect(await readCostSheet("a.txt", enc("대상,값"))).toEqual({
      ok: false,
      error: "type",
    })
  })
})

describe("엑셀(.xlsx)", () => {
  it("첫 시트 · 숫자 칸 · 날짜 칸 · 글 날짜 칸 · 다른 열 무시", async () => {
    const buf = await writeExcelFile(
      [
        ["대상", "값", "적용 시작일", "메모"],
        ["브랜드 A1", 35, new Date(Date.UTC(2026, 11, 1)), "x"],
        ["b2", "42%", "2026-12-10", null],
      ],
      { dateFormat: "yyyy-mm-dd" },
    ).toBuffer()
    expect(await readCostSheet("원가.xlsx", new Uint8Array(buf))).toEqual({
      ok: true,
      lines: [
        {
          line: 2,
          target: "브랜드 A1",
          value: 35,
          effectiveFrom: "2026-12-01",
        },
        { line: 3, target: "b2", value: 42, effectiveFrom: "2026-12-10" },
      ],
    })
  })

  it("확장자만 xlsx인 다른 파일 · 깨진 zip → read", async () => {
    expect(await readCostSheet("a.xlsx", enc("대상,값,적용 시작일"))).toEqual({
      ok: false,
      error: "read",
    })
    expect(
      await readCostSheet("a.xlsx", new Uint8Array([0x50, 0x4b, 1, 2, 3])),
    ).toEqual({ ok: false, error: "read" })
  })
})
