// README 「성능 기록 — 주문 30만 건」 절 = 지금 코드(T-106 · E63 · 결정 D-049)
// 절은 사람 실행기 pnpm perf만 다시 쓴다. 읽기 SQL · 다시 세는 SQL · 측정 SQL · 생성기(scripts/perf/measure.mjs PRINT_FILES)가 바뀌었는데
// 절이 그대로면 빨강 → pnpm perf를 다시 돌린다. 결과 파일(.test-tmp/perf.txt — 레포 밖)이 같은 지문의 통과 기록이면 표 숫자도 견줌
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  perfFingerprint,
  sectionOf,
  sectionProblems,
  tableRows,
} from "../../scripts/perf/measure.mjs"

const ROOT = join(import.meta.dirname, "../..")
const readme = readFileSync(join(ROOT, "README.md"), "utf8")

describe("README 성능 기록 절(T-106)", () => {
  it("칸 일곱 · 측정 줄이 있고 잰 코드 지문이 지금 코드와 같음", () => {
    expect(sectionProblems(readme, perfFingerprint())).toEqual([])
  })

  it("결과 파일이 같은 지문의 통과 기록이면 표의 p50 · p95가 같음", () => {
    const file = join(ROOT, ".test-tmp/perf.txt")
    const s = sectionOf(readme) ?? ""
    const print = /잰 코드 지문: `([0-9a-f]{12})`/.exec(s)?.[1]
    if (!existsSync(file)) return
    const txt = readFileSync(file, "utf8")
    if (
      !txt.startsWith("판정: 통과") ||
      !print ||
      !txt.includes(`잰 코드 지문 ${print}`)
    )
      return
    // 결과 파일 줄 「summary | 7일 | ⓐ … | 첫 회 | p50 | p95 | …」 ↔ README 표 줄(소수 자리만 다름)
    const fromFile = txt
      .split("\n")
      .filter((l) => /^\S+ \| \d+일 \| /.test(l))
      .map((l) => l.split(" | ").slice(0, 6))
    expect(fromFile.length).toBeGreaterThan(0)
    for (const [id, days, form, , p50, p95] of fromFile) {
      // 칸 너비는 prettier가 채움 — 칸으로 나눠 견줌(R-308)
      const cells = tableRows(s).find(
        (c) => c[0] === id && c[1] === days && c[2] === form,
      )
      expect(cells, `${id} ${days} ${form}`).toBeDefined()
      const near = (
        /** @type {string | undefined} */ a,
        /** @type {string | undefined} */ b,
      ) => Math.abs(Number(a) - Number(b)) <= Math.max(0.01, Number(b) * 0.005)
      expect(near(cells?.[4], p50), `${id} ${days} ${form} p50`).toBe(true)
      expect(near(cells?.[5], p95), `${id} ${days} ${form} p95`).toBe(true)
    }
  })
})
