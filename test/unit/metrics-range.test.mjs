// 운영 지표 기간(lib/data/metrics metricsRangeOf) · 실행 목록 거르기 주소(lib/data/runs runFilterOf · runSearch)
// — 뒤 순서 14-C · 명세 api.md 「운영 지표」 · screens.md SC-3 「곳 · 실패 · 기간 거르기」 · T-101 · E59
import { describe, expect, it } from "vitest"
import { isDay } from "../../lib/collect/time.mjs"
import { daysIn, metricsRangeOf } from "../../lib/data/metrics"
import { RUN_FILTER_ALL, runFilterOf, runSearch } from "../../lib/data/runs"

const TODAY = "2026-12-22"

describe("운영 지표 기간 주소(T-101 · E59)", () => {
  it("기본 최근 7일 · 오늘 · 30일 · 모르는 값은 7일(알림 없음)", () => {
    expect(metricsRangeOf({}, TODAY)).toEqual({
      range: "7d",
      from: "2026-12-16",
      to: TODAY,
      rejected: false,
    })
    expect(metricsRangeOf({ range: "today" }, TODAY)).toMatchObject({
      from: TODAY,
      to: TODAY,
    })
    expect(metricsRangeOf({ range: "30d" }, TODAY)).toMatchObject({
      from: "2026-11-23",
      to: TODAY,
    })
    expect(metricsRangeOf({ range: "1y" }, TODAY)).toMatchObject({
      range: "7d",
      rejected: false,
    })
  })

  it("직접 고른 기간: 90일까지 · 시작 ≤ 끝 · 오늘까지 — 넘으면 최근 7일로 되돌리고 알림", () => {
    expect(
      metricsRangeOf({ from: "2026-09-24", to: TODAY }, TODAY),
    ).toMatchObject({ range: "custom", from: "2026-09-24", rejected: false })
    expect(daysIn("2026-09-24", TODAY)).toBe(90)
    for (const bad of [
      { from: "2026-09-23", to: TODAY }, // 91일
      { from: TODAY, to: "2026-12-21" }, // 시작 > 끝
      { from: "2026-12-20", to: "2026-12-23" }, // 오늘 뒤
      { from: "2026-12-2", to: TODAY }, // 꼴
      { from: "2026-02-30", to: "2026-03-01" }, // 없는 날
      { from: "2026-12-20" }, // 하나만
    ])
      expect(metricsRangeOf(bad, TODAY), JSON.stringify(bad)).toEqual({
        range: "7d",
        from: "2026-12-16",
        to: TODAY,
        rejected: true,
      })
  })
})

describe("실행 목록 거르기 주소 — 운영 지표의 실패 링크", () => {
  it("source · failed · from · to를 읽고 다시 씀 · 모르는 곳 · 틀린 기간은 그 거르기만 뺌", () => {
    const f = runFilterOf(
      { source: "ad-m", failed: "1", from: "2026-12-16", to: TODAY },
      TODAY,
    )
    expect(f).toEqual({
      ...RUN_FILTER_ALL,
      source: "ad-m",
      failed: true,
      from: "2026-12-16",
      to: TODAY,
    })
    expect(runSearch(f)).toBe(
      "?source=ad-m&failed=1&from=2026-12-16&to=2026-12-22",
    )
    expect(
      runFilterOf(
        Object.fromEntries(new URLSearchParams(runSearch(f).slice(1))),
        TODAY,
      ),
    ).toEqual(f)
    expect(
      runFilterOf({ source: "file-sales", failed: "yes", from: "x" }, TODAY),
    ).toEqual(RUN_FILTER_ALL)
    expect(
      runFilterOf({ from: "2026-09-21", to: TODAY }, TODAY), // 93일
    ).toMatchObject({ from: "", to: "" })
    expect(
      runFilterOf({ from: "2026-09-22", to: TODAY }, TODAY), // 92일
    ).toMatchObject({ from: "2026-09-22", to: TODAY })
    expect(runSearch(RUN_FILTER_ALL)).toBe("")
  })
})

describe("공용 날짜 검사 isDay — 없는 날을 넘겨 읽지 않음", () => {
  it("꼴 · 있는 날만(2월 30일 · 4월 31일 · 평년 2월 29일은 틀림 · 윤년 2월 29일은 맞음)", () => {
    for (const ok of ["2026-12-22", "2028-02-29", "2026-01-31"])
      expect(isDay(ok), ok).toBe(true)
    for (const bad of [
      "2026-02-30",
      "2026-04-31",
      "2026-02-29",
      "2026-13-01",
      "2026-00-10",
      "2026-12-2",
      "2026-12-22T00:00",
      20261222,
      null,
    ])
      expect(isDay(bad), String(bad)).toBe(false)
  })
})
