import { describe, expect, it } from "vitest"
import { checkSpec, INCIDENTS } from "../../scripts/spec-check.mjs"

// 작은 견본 문서 한 벌. 시험마다 한 곳을 어긋나게 바꾼다
function sample() {
  const incidentRows = INCIDENTS.map(
    (i) => `| ${i.id} | ${i.key} 견본 | 처리 | T-02 |`,
  ).join("\n")
  return {
    "README.md": [
      "## 요구 ID",
      "| ID | 요구 |",
      "| --- | --- |",
      "| REQ-01 | 하나 |",
      "| REQ-02 | 둘 |",
      "## 시험 목록",
      "| ID | 시험 |",
      "| --- | --- |",
      "| T-01 | 하나 |",
      "| T-02 | 둘 |",
      "## 요구사항-검증 추적표",
      "| 요구 | 시나리오 | 시험 | 판정 | 증거 |",
      "| --- | --- | --- | --- | --- |",
      "| REQ-01 | 가 | T-01 | 나 | 다 |",
      "| REQ-02 | 가 | T-02 | 나 | 다 |",
    ].join("\n"),
    "screens.md": "화면 REQ-01",
    "api.md": "계약 REQ-02 · F01-F12 · E01",
    "data-model.md": "모델 REQ-01 · T-01",
    "exceptions.md": [
      "| ID | 예외 | 처리 | 시험 |",
      "| --- | --- | --- | --- |",
      incidentRows,
      "| E01 | 겹침 | 처리 | T-01 |",
    ].join("\n"),
  }
}

describe("문서 검사", () => {
  it("어긋남이 없으면 통과", () => {
    expect(checkSpec(sample())).toEqual([])
  })

  it("S1 요구 ID 표의 ID가 추적표에 없으면 걸림", () => {
    const d = sample()
    d["README.md"] = d["README.md"].replace(
      "| REQ-02 | 가 | T-02 | 나 | 다 |",
      "",
    )
    expect(checkSpec(d)).toContain("추적표: REQ-02 줄이 없음")
  })

  it("S2 표에 없는 요구 ID를 쓰면 걸림", () => {
    const d = sample()
    d["screens.md"] += " REQ-09"
    expect(checkSpec(d)).toContain("screens.md: REQ-09는 요구 ID 표에 없음")
  })

  it("S3 사고 하나를 예외 문서에서 지우면 걸림", () => {
    const d = sample()
    d["exceptions.md"] = d["exceptions.md"].replace(/^\| F05 .*\n/m, "")
    expect(checkSpec(d)).toContain(
      "exceptions.md: 사고 F05(타임아웃) 줄이 없음",
    )
  })

  it("사고 줄의 이름이 바뀌면 걸림", () => {
    const d = sample()
    d["exceptions.md"] = d["exceptions.md"].replace(
      "| F02 | 호출 제한 견본",
      "| F02 | 다른 것",
    )
    expect(checkSpec(d)).toContain(
      "exceptions.md: F02 줄이 「호출 제한」가 아님",
    )
  })

  it("시험 목록에 없는 시험 ID · 추적표에 걸리지 않은 시험 · 시험 없는 요구를 잡음", () => {
    const d = sample()
    d["api.md"] += " T-07"
    d["README.md"] = d["README.md"].replace(
      "| REQ-02 | 가 | T-02 |",
      "| REQ-02 | 가 | 없음 |",
    )
    const p = checkSpec(d)
    expect(p).toContain("api.md: T-07는 시험 목록에 없음")
    expect(p).toContain("추적표: REQ-02에 시험이 없음")
    expect(p).toContain("exceptions.md: T-02가 추적표에 없음")
  })

  it("예외 문서에 없는 예외 ID를 가리키면 걸림", () => {
    const d = sample()
    d["data-model.md"] += " E30"
    expect(checkSpec(d)).toContain("data-model.md: E30는 예외 문서에 없음")
  })

  it("절이 빠지면 걸림", () => {
    const d = sample()
    d["README.md"] = d["README.md"].replace("## 시험 목록", "## 시험")
    expect(checkSpec(d)).toContain("README: 「## 시험 목록」 절이 없음")
  })
})
