// 추적표 증거 칸(docs/spec/README.md)이 시험 소스에서 만든 값과 같은지 — scripts/spec-evidence.mjs(먼저 순서 11 · 계획 11-D)
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  BY_HAND,
  DOC,
  IN_PROD,
  IN_REPRO,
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
  it("「아직 만들지 않은 몫」으로 적은 시험 ID에 증거 시험 파일이 생기면 그 줄을 지움(낡은 「아직」을 남기지 않음)", () => {
    const by = testsById()
    const stale = Object.entries(BY_HAND)
      .filter(([t, v]) => typeof v === "string" && by.has(t))
      .map(([t]) => `${t} — ${[...(by.get(t) ?? [])].join(" · ")}`)
    expect(stale).toEqual([])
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
  it("재현 칸: 요구가 추적표에 있고 · 사고 ID가 재현 기록의 네 사고(scripts/repro/incidents.mjs) 가운데 하나", async () => {
    const { INCIDENTS } = await import("../../scripts/repro/incidents.mjs")
    const ids = new Set(Object.values(INCIDENTS).map((i) => i.id))
    expect(ids.size).toBe(4)
    const reqs = new Set(traceRows(doc).map((r) => r.req))
    for (const [r, list] of Object.entries(IN_REPRO)) {
      expect(reqs.has(r), r).toBe(true)
      for (const id of list) expect(ids.has(id), `${r} ${id}`).toBe(true)
    }
    // 네 사고가 모두 어느 요구의 증거에 듦
    expect(new Set(Object.values(IN_REPRO).flat())).toEqual(ids)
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

  it("세 자리 시험 ID를 두 자리로 잘라 읽지 않음(뒤 순서 14부터)", () => {
    // 견본 ID는 이어 붙여 만든다 — 이 파일 소스에 시험 이름 꼴로 나오면 증거로 셈
    const [t10, t100, t101] = ["10", "100", "101"].map((n) => `T-${n}`)
    expect([...idsOfTest(`it("${t100} · ${t10}", () => {})`)].sort()).toEqual([
      t10,
      t100,
    ])
    const doc = [
      "## 요구사항-검증 추적표",
      "| 요구 | 시나리오 | 시험 | 판정 | 증거 |",
      `| REQ-50 | 가 | ${t100} ${t101} | 나 | 다 |`,
      "## 다음",
    ].join("\n")
    expect(traceRows(doc)[0].tests).toEqual([t100, t101])
  })
})
