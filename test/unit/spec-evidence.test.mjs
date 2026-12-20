// 추적표 증거 칸(docs/spec/README.md)이 시험 소스에서 만든 값과 같은지 — scripts/spec-evidence.mjs(먼저 순서 11 · 계획 11-D)
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  BY_HAND,
  DOC,
  IN_PROD,
  idsOfTest,
  testsById,
  traceRows,
  withEvidence,
} from "../../scripts/spec-evidence.mjs"

const doc = readFileSync(DOC, "utf8")

describe("요구사항-검증 추적표 증거 칸", () => {
  it("문서 = 시험 · 운영 확인에서 만든 값(다르면 node scripts/spec-evidence.mjs --write)", () => {
    expect(withEvidence(doc).changed).toBe(0)
    expect(doc).not.toContain("| 구현 때 |")
  })
  it("추적표의 시험 ID마다 증거가 되는 시험 파일이 있음(없으면 BY_HAND에 파일 · 아직 만들지 않은 순서)", () => {
    const by = testsById()
    const bare = traceRows(doc)
      .flatMap((r) => r.tests)
      .filter((t) => !by.has(t) && !BY_HAND[t])
    expect(bare).toEqual([])
  })
  it("BY_HAND · 운영 칸이 가리키는 것이 있음", () => {
    for (const v of Object.values(BY_HAND))
      if (typeof v !== "string")
        for (const f of v)
          expect(
            existsSync(join(import.meta.dirname, "..", `${f}.test.mjs`)),
            f,
          ).toBe(true)
    const reqs = new Set(traceRows(doc).map((r) => r.req))
    for (const r of Object.keys(IN_PROD)) expect(reqs.has(r), r).toBe(true)
  })
  it("시험 이름 · 머리 주석의 ID만 셈 — 본문 견본 표 · 지나가는 주석은 세지 않음", () => {
    const src = [
      "// 머리 주석(T-01)",
      'import { it } from "vitest"',
      "// 본문 주석 T-02",
      'it("이름에 T-03", () => {',
      '  const fixture = "| T-04 | 견본 |"',
      "})",
      "describe(`줄을 넘는",
      " 이름 T-05`, () => {})",
    ].join("\n")
    expect([...idsOfTest(src)].sort()).toEqual(["T-01", "T-03", "T-05"])
  })
})
