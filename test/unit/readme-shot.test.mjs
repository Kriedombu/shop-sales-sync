// R-355 README 대표 그림의 설명 = 찍을 때 남긴 기록(docs/readme/sales-1280.json — 화면의 날 · 찍은 날)
// 고치기 전: 그림을 다시 찍어도 손으로 적은 설명(「하루(12월 22일) · 2026-12-24 찍음」)이 그대로였다(블랙박스 4회차)
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  IMAGE_LINE,
  imageLineOf,
  SHOT_JSON,
} from "../../scripts/readme/shot-caption.mjs"

const ROOT = join(import.meta.dirname, "../..")

describe("R-355 README 대표 그림 설명은 찍은 기록에서", () => {
  it("README 그림 줄 = 기록으로 만든 줄 · 찍는 스크립트가 기록 · README를 함께 고침", () => {
    const rec = JSON.parse(readFileSync(join(ROOT, SHOT_JSON), "utf8"))
    expect(rec.day).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(rec.shotDay).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const readme = readFileSync(join(ROOT, "README.md"), "utf8")
    expect(readme.match(IMAGE_LINE)?.[0]).toBe(imageLineOf(rec))
    const shot = readFileSync(join(ROOT, "scripts/readme-shot.mjs"), "utf8")
    expect(shot).toContain("writeFileSync(join(root, SHOT_JSON)")
    expect(shot).toContain("imageLineOf(rec)")
  })

  it("옛 꼴(손으로 적은 설명 — 날이 기록과 다름)은 다름으로 잡힘", () => {
    const rec = { day: "2026-12-23", shotDay: "2026-12-25" }
    const old =
      "![통합 매출 첫 화면 — 고객사 A 관리자 · 하루(12월 22일) 매출 · 광고비 · ROAS · 간이 손익 · 매출 추이 · 수집 상태(2026-12-24 공개 주소에서 찍음 · scripts/readme-shot.mjs)](docs/readme/sales-1280.png)"
    expect(old.match(IMAGE_LINE)?.[0]).not.toBe(imageLineOf(rec))
  })
})
