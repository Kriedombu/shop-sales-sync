import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { MOCK_FAULTS, MOCK_SOURCES } from "../../lib/mock/sources.mjs"
import {
  checkFaultCatalog,
  checkMock,
  checkSpec,
  INCIDENTS,
} from "../../scripts/spec-check.mjs"
import { FAULT_CATALOG, FAULT_SOURCES } from "../../lib/faults/catalog.mjs"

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

  it("세 자리 시험 ID(뒤 순서 14부터)도 같은 규칙: 목록에 없으면 · 추적표에 안 걸리면 걸림", () => {
    const d = sample()
    d["api.md"] += " T-107"
    d["README.md"] = d["README.md"].replace(
      "| T-02 | 둘 |",
      "| T-02 | 둘 |\n| T-100 | 셋 |",
    )
    const p = checkSpec(d)
    expect(p).toContain("api.md: T-107는 시험 목록에 없음")
    expect(p.some((x) => x.includes("T-100"))).toBe(true)
    d["README.md"] = d["README.md"].replace(
      "| REQ-02 | 가 | T-02 |",
      "| REQ-02 | 가 | T-02 T-100 |",
    )
    d["api.md"] = d["api.md"].replace(" T-107", "")
    expect(checkSpec(d)).toEqual([])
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

// M2 계약 문서(api.md 「한눈에」 · 「사고 손잡이」) ↔ 모의 서버의 정한 값(lib/mock/sources.mjs)
describe("모의 서버 계약 대조", () => {
  const api = readFileSync(
    join(import.meta.dirname, "../../docs/spec/api.md"),
    "utf8",
  ).normalize("NFC")
  const copy = () => ({
    sources: MOCK_SOURCES.map((s) => ({ ...s })),
    faults: MOCK_FAULTS.map((f) => ({ ...f })),
  })

  it("지금 문서와 코드는 같다", () => {
    expect(checkMock(api)).toEqual([])
  })

  it("코드의 페이지 크기를 바꾸면(50 → 60) 걸림", () => {
    const g = copy()
    const p = /** @type {any} */ (g.sources.find((s) => s.code === "mall-p"))
    p.pageSize = 60
    expect(checkMock(api, g)).toContain(
      "api.md 한눈에 mall-p: 페이지 크기 50 ≠ 60",
    )
  })

  it("토큰 수명 · 수정 정보 · 겹침이 어긋나면 걸림", () => {
    const g = copy()
    const l = /** @type {any} */ (g.sources.find((s) => s.code === "mall-l"))
    l.tokenTtlSec = 900
    const c = /** @type {any} */ (g.sources.find((s) => s.code === "mall-c"))
    c.revisionField = "modified_at"
    const o = /** @type {any} */ (g.sources.find((s) => s.code === "mall-o"))
    o.overlap = 10
    const p = checkMock(api, g)
    expect(p).toContain("api.md 한눈에 mall-l: 토큰 수명이 15분가 아님")
    expect(p).toContain("api.md 한눈에 mall-c: 수정 정보가 modified_at와 다름")
    expect(p).toContain("api.md: mall-o 겹침이 10건이 아님")
  })

  it("사고의 곳 · 횟수 · 매개변수가 어긋나면 걸림", () => {
    const g = copy()
    const f2 = /** @type {any} */ (g.faults.find((f) => f.id === "F02"))
    f2.count = () => 2
    const f9 = /** @type {any} */ (g.faults.find((f) => f.id === "F09"))
    f9.sources = ["P", "C"]
    const f10 = /** @type {any} */ (g.faults.find((f) => f.id === "F10"))
    f10.params = []
    const p = checkMock(api, g)
    expect(p).toContain("api.md 사고 손잡이 F02: 횟수 「3번」 ≠ 「2번」")
    expect(p).toContain("api.md 사고 손잡이 F09: 곳 P ≠ P·C")
    expect(p).toContain(
      "api.md 사고 손잡이 F10: 매개변수 many,edge,over ≠ 없음",
    )
  })

  it("문서에서 곳 · 사고 줄이 빠지면 걸림", () => {
    const d = api
      .replace(/^\| 매체 G `ad-g`.*\n/m, "")
      .replace(/^\| F12 .*\n/m, "")
    const p = checkMock(d)
    expect(p).toContain("api.md 한눈에 ad-g: 줄이 없음")
    expect(p).toContain("api.md 사고 손잡이 F12: 줄이 없음")
  })
})

describe("앱의 사고 스위치 표 ↔ 모의 서버(M15 — 앱은 lib/mock을 가져오지 않음)", () => {
  const app = () => ({
    appSources: FAULT_SOURCES.map((s) => ({ ...s })),
    appFaults: FAULT_CATALOG.map((f) => ({ ...f, sources: [...f.sources] })),
  })

  it("지금 표와 모의 서버는 같다", () => {
    expect(checkFaultCatalog()).toEqual([])
  })

  it("곳 · 코드 · 사고가 어긋나거나 빠지면 걸림", () => {
    const g = app()
    const f9 = /** @type {any} */ (g.appFaults.find((f) => f.id === "F09"))
    f9.sources = ["P", "C"]
    const f1 = /** @type {any} */ (g.appFaults.find((f) => f.id === "F01"))
    f1.code = "expire"
    g.appFaults = g.appFaults.filter((f) => f.id !== "F12")
    g.appSources = g.appSources.filter((s) => s.code !== "ad-m")
    const p = checkFaultCatalog({ ...g, ttlMin: 20 })
    expect(p).toContain("lib/faults/catalog.mjs F09: 곳 P·C ≠ P")
    expect(p).toContain(
      "lib/faults/catalog.mjs F01: 코드가 expire_token가 아님",
    )
    expect(p).toContain("lib/faults/catalog.mjs: 사고 F12가 없음")
    expect(p).toContain("lib/faults/catalog.mjs: 곳 ad-m가 없음")
    expect(p).toContain(
      "lib/faults/catalog.mjs: 저절로 꺼지는 시간 20분 ≠ 30분",
    )
  })
})
