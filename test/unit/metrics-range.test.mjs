// 운영 지표 기간(lib/data/metrics metricsRangeOf) · 실행 목록 거르기 주소(lib/data/runs runFilterOf · runSearch)
// — 뒤 순서 14-C · 명세 api.md 「운영 지표」 · screens.md SC-3 「곳 · 실패 · 기간 거르기」 · T-101 · E59
import { describe, expect, it } from "vitest"
import { isDay } from "../../lib/collect/time.mjs"
import { daysIn, metricsRangeOf } from "../../lib/data/metrics"
import { RUN_FILTER_ALL, runFilterOf, runSearch } from "../../lib/data/runs"
import {
  failHref,
  pctOf,
  rangeText,
  tookText,
} from "../../app/(app)/collect/metrics/format"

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

describe("운영 지표 글 꼴 — 걸린 시간 · 실패율 · 기간 · 실패 링크(screens.md SC-12)", () => {
  it("걸린 시간: 1분 아래 초(소수 첫째) · 넘으면 분 초 · 한 시간 넘으면 시간 분 · 값 없음 「–」", () => {
    expect(tookText(null)).toBe("–")
    expect(tookText(27.5)).toBe("27.5초")
    expect(tookText(59.96)).toBe("1분 0초") // 반올림해 60이 되면 「60초」가 아니라 분
    expect(tookText(118)).toBe("1분 58초")
    expect(tookText(3725)).toBe("1시간 2분")
  })
  it("실패율은 소수 첫째 자리 · 끝난 작업이 없으면 없음", () => {
    expect(pctOf({ jobs: 5, failed: 2 })).toBe("40.0")
    expect(pctOf({ jobs: 3, failed: 1 })).toBe("33.3")
    expect(pctOf({ jobs: 0, failed: 0 })).toBeNull()
  })
  it("기간 글: 정한 기간은 이름 + 날짜 · 직접 고른 기간은 날짜만", () => {
    const seven = metricsRangeOf({}, TODAY)
    expect(rangeText(seven, TODAY)).toMatch(/^최근 7일\(.+\)$/)
    const custom = metricsRangeOf(
      { from: "2026-12-01", to: "2026-12-10" },
      TODAY,
    )
    expect(rangeText(custom, TODAY)).not.toMatch(/최근/)
  })
  it("실패 링크는 실행 목록이 같은 기간 · 곳 · 끝내 실패로 다시 읽는 주소(왕복)", () => {
    const r = metricsRangeOf({ range: "30d" }, TODAY)
    const href = failHref(r, "ad-m")
    expect(href.startsWith("/collect?")).toBe(true)
    const sp = Object.fromEntries(
      new URLSearchParams(href.slice("/collect?".length)),
    )
    expect(runFilterOf(sp, TODAY)).toEqual({
      ...RUN_FILTER_ALL,
      source: "ad-m",
      failed: true,
      from: r.from,
      to: r.to,
    })
    expect(failHref(r)).not.toMatch(/source=/)
  })
})
