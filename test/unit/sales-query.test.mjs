// 먼저 순서 7 — 통합 매출 조건 · 숫자 도우미(lib/sales/query.ts) · 「○○까지 반영됨」(lib/sales/read.ts reflectedThrough)
import { describe, expect, it } from "vitest"
import {
  changePct,
  comparePeriod,
  divRound,
  parseSalesQuery,
  ratio2,
  toSearch,
  trendPeriod,
  vatExcl,
} from "../../lib/sales/query"
import { ADAPTERS } from "../../lib/collect/sources.mjs"
import { reflectedThrough } from "../../lib/sales/read"
import { recentWindow } from "../../lib/collect/time.mjs"

/** 예약 실행과 같은 기간(오늘을 넣은 7일) @param {number} now */
const recentWindowJob = (now) => {
  const w = recentWindow(now, 7)
  return { window_from: w.from, window_to: w.to }
}

const TODAY = "2026-12-19"

describe("조건 파서 (E31)", () => {
  it("기본: 어제 하루 · 전체 · 바로 앞 비교 · 일 · 부가세 포함", () => {
    expect(parseSalesQuery({}, TODAY)).toEqual({
      ok: true,
      value: {
        from: "2026-12-18",
        to: "2026-12-18",
        brand: "all",
        compare: "prev",
        group: "day",
        vat: "incl",
        campaign: null,
        product: null,
        status: null,
      },
    })
  })

  it("틀림: 31일 초과 · 시작 > 끝 · 미래 · 없는 날 · 모르는 값", () => {
    const err = (/** @type {Record<string, string>} */ p) => {
      const r = parseSalesQuery(p, TODAY)
      return r.ok ? null : r.error
    }
    expect(err({ from: "2026-11-17", to: "2026-12-18" })).toBe("too_long") // 32일
    expect(err({ from: "2026-11-18", to: "2026-12-18" })).toBeNull() // 31일
    expect(err({ from: "2026-11-19", to: "2026-12-19" })).toBeNull()
    expect(err({ from: "2026-12-10", to: "2026-12-01" })).toBe("order")
    expect(err({ to: "2026-12-20" })).toBe("future")
    expect(err({ to: "2026-02-31" })).toBe("range")
    expect(err({ group: "year" })).toBe("value")
    expect(err({ status: "refunded" })).toBe("value")
    expect(err({ product: "A1-01'; drop" })).toBe("value")
    expect(err({ brand: "B1" })).toBe("value")
  })

  it("주소로 되돌리면 같은 조건 · 기본값은 뺌", () => {
    const p = {
      from: "2026-12-01",
      to: "2026-12-07",
      brand: "b2",
      group: "week",
      vat: "excl",
      product: "none",
    }
    const r = parseSalesQuery(p, TODAY)
    if (!r.ok) throw new Error()
    const back = Object.fromEntries(
      new URLSearchParams(toSearch(r.value, TODAY)),
    )
    expect(back).toEqual(p)
    const d = parseSalesQuery({}, TODAY)
    if (!d.ok) throw new Error()
    expect(toSearch(d.value, TODAY)).toBe("")
  })
})

describe("비교 · 추이 기간", () => {
  it("바로 앞 같은 길이 · 지난해 같은 날(2월 29일은 28일) · 없음", () => {
    expect(
      comparePeriod({ from: "2026-12-01", to: "2026-12-07", compare: "prev" }),
    ).toEqual({
      from: "2026-11-24",
      to: "2026-11-30",
    })
    expect(
      comparePeriod({ from: "2028-02-29", to: "2028-03-01", compare: "yoy" }),
    ).toEqual({
      from: "2027-02-28",
      to: "2027-03-01",
    })
    expect(
      comparePeriod({ from: "2026-12-01", to: "2026-12-01", compare: "none" }),
    ).toBeNull()
  })

  it("추이: 한 날이면 그날까지 7일 · 여러 날이면 그 기간", () => {
    expect(trendPeriod({ from: "2026-12-18", to: "2026-12-18" })).toEqual({
      from: "2026-12-12",
      to: "2026-12-18",
    })
    expect(trendPeriod({ from: "2026-12-01", to: "2026-12-03" })).toEqual({
      from: "2026-12-01",
      to: "2026-12-03",
    })
  })
})

describe("정수 도우미 — 반올림은 0.5를 0에서 먼 쪽으로", () => {
  it("나눗셈 · 부가세 제외 · 비율 · 증감", () => {
    expect(divRound(5n, 2n)).toBe(3n)
    expect(divRound(-5n, 2n)).toBe(-3n)
    expect(divRound(4n, 3n)).toBe(1n)
    expect(vatExcl(40000n)).toBe(36364n)
    expect(vatExcl(11n)).toBe(10n)
    expect(vatExcl(-40000n)).toBe(-36364n)
    expect(ratio2(40000n, 7000n)).toBe("5.71")
    expect(ratio2(1n, 200n)).toBe("0.01")
    expect(ratio2(1n, 0n)).toBeNull()
    expect(ratio2(-1000n, 300n)).toBe("-3.33")
    expect(changePct(40000n, 8000n)).toBe("400.0")
    expect(changePct(571n, 800n)).toBe("-28.6")
    expect(changePct(1n, 0n)).toBeNull()
    expect(changePct(1n, null)).toBeNull()
    expect(changePct(-50n, -100n)).toBe("50.0")
  })
})

describe("「○○까지 반영됨」(REQ-30)", () => {
  it("곳마다 기간 끝의 꼴 · 오늘 이후면 어제 · 받은 적 없으면 null", () => {
    expect(reflectedThrough({ last_window_to: "2026-12-17" }, TODAY)).toBe(
      "2026-12-17",
    )
    expect(reflectedThrough({ last_window_to: "2026-12-19" }, TODAY)).toBe(
      "2026-12-18",
    )
    // C: [since, until) UTC — 한국 12-18 00:00 = UTC 12-17 15:00이 끝이면 12-17까지
    expect(
      reflectedThrough({ last_window_to: "2026-12-17T15:00:00Z" }, TODAY),
    ).toBe("2026-12-17")
    // L: 마지막 성공 시각까지 받음 → 그날이 오늘이면 어제
    expect(
      reflectedThrough(
        { last_success_at: "2026-12-19T00:30:00.000Z", updated_ms: 1 },
        TODAY,
      ),
    ).toBe("2026-12-18")
    expect(reflectedThrough({ last_window_to: "2026-12-18" }, TODAY)).toBe(
      "2026-12-18",
    )
    expect(reflectedThrough({}, TODAY)).toBeNull()
  })

  // R-324: 곳 이름 목록으로 읽어 정산서 L(기간 끝 없이 수정 시각으로 받음)이 받은 뒤에도 「아직 받지 않음」이었음
  // → 모든 어댑터가 한 번 다 받은 뒤 남기는 watermark에서 날짜가 나와야 함(새 곳이 생겨도 이 시험이 먼저 빨강)
  it.each(Object.keys(ADAPTERS))(
    "%s: 다 받은 뒤의 watermark에서 반영 날짜가 나옴",
    (code) => {
      const now = Date.parse("2026-12-10T03:00:00Z")
      const job = {
        window_from: new Date("2026-12-01T15:00:00Z"), // 한국 12-02 00:00
        window_to: new Date("2026-12-04T15:00:00Z"), // 한국 12-05 00:00(끝 뺌)
        kind: "cron",
      }
      const account = /** @type {any} */ ({ watermark: {} })
      const a = ADAPTERS[/** @type {keyof typeof ADAPTERS} */ (code)]
      const w = a.watermark(a.start(job, account, now), now)
      const day = String(reflectedThrough(w, "2026-12-10"))
      // 받은 기간의 첫날(12-02) – 어제(12-09) 안 · null이면 "null"이라 빨강
      expect(
        day >= "2026-12-02" && day <= "2026-12-09",
        `${day} ← ${JSON.stringify(w)}`,
      ).toBe(true)
    },
  )

  // 블랙박스 채점 1회차: 18시 예약이 오늘을 넣은 기간을 받고 그날을 반영 기준으로 적어, 자정 뒤 반쪽 날이 「어제까지 반영」으로 보였다
  // → 받은 때에 진행 중인 날(그 곳 날짜 기준 오늘 · 매체 G는 UTC)은 반영 기준에 넣지 않음(lib/collect/time.mjs doneDay · doneUntil)
  it.each(Object.keys(ADAPTERS))(
    "%s: 오늘을 넣은 기간을 18시에 받아도 반영 기준은 어제까지(반쪽 날 빼기)",
    (code) => {
      const now = Date.parse("2026-12-10T09:00:00Z") // 한국 12-10 18:00
      const job = {
        ...recentWindowJob(now),
        kind: "cron",
      }
      const account = /** @type {any} */ ({ watermark: {} })
      const a = ADAPTERS[/** @type {keyof typeof ADAPTERS} */ (code)]
      const w = a.watermark(a.start(job, account, now), now)
      // 자정이 지난 다음 날 새벽에 읽어도 12-10은 반영 기준이 아님
      const day = String(reflectedThrough(w, "2026-12-11"))
      expect(day <= "2026-12-09", `${day} ← ${JSON.stringify(w)}`).toBe(true)
    },
  )
  it("매체 G는 UTC 날짜 — 한국 06시(UTC 전날 21시)에 받은 UTC 오늘은 잠정이라 빠짐", () => {
    const now = Date.parse("2026-12-10T21:00:00Z") // 한국 12-11 06:00 · UTC 12-10
    const a = ADAPTERS["ad-g"]
    const w = a.watermark(
      a.start(
        { ...recentWindowJob(now), kind: "cron" },
        /** @type {any} */ ({ watermark: {} }),
        now,
      ),
      now,
    )
    expect(w.last_window_to).toBe("2026-12-09")
  })
})
