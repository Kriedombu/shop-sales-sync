// R-361 e2e 시험이 실패하면 사고 스위치를 그 시험 시작 때 모양으로 — 공용 준비(test/setup/e2e-each.mjs)가 e2e 묶음에 걸려 있어야 한다.
// 고치기 전: 사고 스위치 e2e의 첫 시험이 늦음으로 끊기자 켠 스위치가 남아 다음 시험이 「2개 켜짐」으로 빨강(연쇄).
// 멈추지 않음(R-362): 다른 연결이 표를 잠근 채 실패 → 새 꼴 20초 · 제한 없는 옛 꼴은 훅 180초씩 두 번(2026-12-26 잼)
// 동작 확인(위반 주입): 스위치를 켜고 실패하는 시험 → 다음 시험이 0개를 봄 — 공용 준비를 빼면 다음 시험도 빨강(2026-12-25 잼 · 재현 기록 R-361)
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import config from "../../vitest.config.mjs"

const ROOT = join(import.meta.dirname, "../..")

describe("R-361 e2e 실패 때 사고 스위치 되돌림", () => {
  it("e2e 묶음의 setupFiles에 공용 준비가 있음(db 묶음 · 단위 묶음에는 없음)", () => {
    const projects = /** @type {any[]} */ (config.test?.projects ?? [])
    const of = (/** @type {string} */ name) =>
      projects.find((p) => p.test?.name === name)?.test ?? {}
    expect(of("e2e").setupFiles ?? []).toContain("test/setup/e2e-each.mjs")
    expect(of("unit").setupFiles ?? []).not.toContain("test/setup/e2e-each.mjs")
  })

  it("공용 준비는 시험마다 두 고객사의 스위치를 떠 두고 실패할 때만 되돌림", () => {
    const src = readFileSync(join(ROOT, "test/setup/e2e-each.mjs"), "utf8")
    expect(src).toMatch(/beforeEach\(/)
    expect(src).toMatch(/onTestFailed\(/)
    expect(src).toContain("DATABASE_URL_A")
    expect(src).toContain("DATABASE_URL_B")
    expect(src).toMatch(/FROM mock\.fault/)
    expect(src).not.toMatch(/afterEach\(/) // 성공한 시험의 정리 길은 건드리지 않음
  })

  it("R-362 공용 준비는 멈추지 않음 — 연결 · 문장 · 잠금 제한 · 훅 제한 시간 · 바뀌었을 때만 씀 · 실패는 알리기만", () => {
    const src = readFileSync(join(ROOT, "test/setup/e2e-each.mjs"), "utf8")
    for (const k of [
      "connectionTimeoutMillis",
      "statement_timeout",
      "lock_timeout",
      "query_timeout",
    ])
      expect(src, k).toContain(k)
    expect(src).not.toMatch(/\bq\(/) // 제한 없는 공용 도우미를 쓰지 않음
    expect(src).toMatch(/\}, \d+ \* LIMIT_MS\)\s*$/) // beforeEach 자체 제한 시간
    expect(src).toMatch(/=== before\) return false/)
    expect(src).toMatch(/\.catch\(/)
  })
})
