// 먼저 순서 7 — 통합 매출 조건 · 숫자 도우미(lib/sales/query.ts) · 「○○까지 반영됨」(lib/sales/read.ts reflectedThrough)
import { describe, expect, it } from "vitest"
import {
  changePct,
  comparePeriod,
  divRound,
  FILTER_SIDE,
  filtersOn,
  METRIC_SIDES,
  MIXED_METRICS,
  missingSideOf,
  oneSidedOf,
  trendMarks,
  parseSalesQuery,
  rowStateOf,
  ratio2,
  toSearch,
  trendPeriod,
  vatExcl,
} from "../../lib/sales/query"
import { ADAPTERS } from "../../lib/collect/sources.mjs"
import { mergeWatermark } from "../../lib/collect/queue.mjs"
import { capByFetch } from "../../lib/collect/time.mjs"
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
  // R-353: 규칙(doneDay) 앞에 적힌 받는 중인 날(2026-12-24 06시 예약이 12-24를 적음)이 「뒤로 물리지 않는」 합치기로 남아
  // 18시에 받은 반쪽 날이 다음 날 새벽에 「반영 기준 12.24 · 정상」으로 보였다 → 읽을 때 · 합칠 때 마지막 성공 때의 진행 중인 날 앞까지로 누름
  it("R-353 저장된 기간 끝이 마지막 성공 때 진행 중이던 날이면 그 앞날까지(날짜 · 시각 꼴) · 매체 G의 UTC 전날은 그대로", () => {
    const TODAY2 = "2026-12-25"
    // 한국 12-24 06:00에 받은 기록이 12-24를 적은 채 남음(그 뒤 18시 수집은 12-23을 적었으나 합치기가 12-24를 지킴)
    expect(
      reflectedThrough(
        {
          last_window_to: "2026-12-24",
          last_success_at: "2026-12-24T09:00:00.000Z",
        },
        TODAY2,
      ),
    ).toBe("2026-12-23")
    // C: [since, until) — 한국 12-24 18:00에 끝난 시각
    expect(
      reflectedThrough(
        {
          last_window_to: "2026-12-24T09:00:00.000Z",
          last_success_at: "2026-12-24T09:00:00.000Z",
        },
        TODAY2,
      ),
    ).toBe("2026-12-23")
    // 06시 수집이 12-24를 다 받은 뒤는 12-24
    expect(
      reflectedThrough(
        {
          last_window_to: "2026-12-24",
          last_success_at: "2026-12-24T21:00:00.000Z",
        },
        TODAY2,
      ),
    ).toBe("2026-12-24")
    // 매체 G: 한국 12-24 18:00(UTC 12-24 09:00)에 받은 바른 값은 UTC 전날 12-23 — 낮추지 않음
    expect(capByFetch("2026-12-23", "2026-12-24T09:00:00.000Z")).toBe(
      "2026-12-23",
    )
    expect(capByFetch("2026-12-24", undefined)).toBe("2026-12-24")
  })

  it("R-353 합치기(mergeWatermark)는 옛 값을 그때 진행 중이던 날 앞까지 누른 뒤 견줌 — 새 값(12-23)이 남음", async () => {
    /** @type {Record<string, unknown> | null} */
    let written = null
    const tx = /** @type {any} */ ({
      $queryRaw: async () => [
        {
          w: {
            last_window_to: "2026-12-24",
            last_success_at: "2026-12-23T21:00:00.000Z", // 한국 12-24 06:00
          },
        },
      ],
      $executeRaw: async (
        /** @type {TemplateStringsArray} */ _s,
        /** @type {string} */ json,
      ) => {
        written = JSON.parse(json)
        return 1
      },
    })
    await mergeWatermark(tx, "00000000-0000-0000-0000-000000000000", {
      last_window_to: "2026-12-23",
      last_success_at: "2026-12-24T09:00:00.000Z",
    })
    expect(written).toEqual({
      last_window_to: "2026-12-23",
      last_success_at: "2026-12-24T09:00:00.000Z",
    })
    // 바른 옛 값(다시 수집이 옛 기간을 받아도)은 그대로 지킴(8-J)
    await mergeWatermark(
      /** @type {any} */ ({
        ...tx,
        $queryRaw: async () => [
          {
            w: {
              last_window_to: "2026-12-20",
              last_success_at: "2026-12-21T09:00:00.000Z",
            },
          },
        ],
      }),
      "00000000-0000-0000-0000-000000000000",
      {
        last_window_to: "2026-12-10",
        last_success_at: "2026-12-22T09:00:00.000Z",
      },
    )
    expect(/** @type {any} */ (written)?.last_window_to).toBe("2026-12-20")
  })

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

describe("더 거르기의 쪽 (R-349 · R-364)", () => {
  const none = { campaign: null, product: null, status: null }
  it("SalesQuery의 더 거르기 칸은 모두 쪽이 정해져 있다 — 주문 상태는 매출 쪽(블랙박스 6회차)", () => {
    const parsed = parseSalesQuery(
      { from: "2026-12-01", to: "2026-12-02" },
      "2026-12-10",
    )
    if (!parsed.ok) throw new Error(parsed.error)
    const keys = Object.keys(parsed.value).filter(
      (k) => !["from", "to", "brand", "compare", "group", "vat"].includes(k),
    )
    expect(Object.keys(FILTER_SIDE).sort()).toEqual(keys.sort())
    expect(FILTER_SIDE).toEqual({
      campaign: "ad",
      product: "sales",
      status: "sales",
    })
  })
  it("켜진 거르기마다 섞은 지표를 내지 않는다 · 「전체」는 거르지 않은 쪽에만", () => {
    expect(oneSidedOf(none)).toBeNull()
    expect(oneSidedOf({ ...none, status: "cancelled" })).toBe("status")
    expect(oneSidedOf({ ...none, status: "normal" })).toBe("status")
    expect(filtersOn({ ...none, status: "cancelled" })).toEqual({
      sales: ["status"],
      ad: [],
    })
    // 캠페인 + 상품 + 주문 상태: 두 쪽이 다 걸림 → 어느 칸도 「전체」가 아님
    expect(
      filtersOn({ campaign: "G1-C1", product: "A1-01", status: "normal" }),
    ).toEqual({ sales: ["product", "status"], ad: ["campaign"] })
  })
})

describe("지표마다 쓰는 쪽 · 곳 줄 상태 칸 (R-366)", () => {
  it("두 쪽을 다 쓰는 지표 = MIXED_METRICS · 한쪽 지표는 그 쪽만", () => {
    const both = Object.entries(METRIC_SIDES)
      .filter(([, v]) => v.length === 2)
      .map(([k]) => k)
      .sort()
    expect(both).toEqual([...MIXED_METRICS].sort())
    expect(METRIC_SIDES.ad_cost).toEqual(["ad"])
    expect(METRIC_SIDES.reported_roas).toEqual(["ad"])
    expect(METRIC_SIDES.contribution).toEqual(["sales"])
  })
  it("받은 줄이 없는 쪽을 쓰는 지표만 그 쪽을 돌려줌", () => {
    const has = { sales: true, ad: false }
    expect(missingSideOf("sales", has)).toBeNull()
    expect(missingSideOf("ad_cost", has)).toBe("ad")
    expect(missingSideOf("roas", has)).toBe("ad")
    expect(missingSideOf("roas", { sales: false, ad: false })).toBe("sales")
    expect(missingSideOf("simple_profit", { sales: true, ad: true })).toBeNull()
  })
  it("상태 칸: 받은 줄 있음 → 작업 상태(정상이어도 기간 끝 앞이면 반영 전) · 없음 → 끝내 실패 · 반영 전 · 거르기 · 데이터 없음", () => {
    const q = {
      from: "2026-12-10",
      to: "2026-12-16",
      product: null,
      campaign: null,
    }
    const r = (
      /** @type {Partial<{ hasData: boolean, status: any, reflected: string | null }>} */ o,
    ) => ({
      hasData: true,
      status: /** @type {const} */ ("ok"),
      reflected: "2026-12-16",
      ...o,
    })
    expect(rowStateOf(r({}), q, "product")).toBe("ok")
    expect(rowStateOf(r({ reflected: "2026-12-15" }), q, "product")).toBe(
      "notYet",
    )
    expect(
      rowStateOf(r({ status: "retry", reflected: "2026-12-15" }), q, "product"),
    ).toBe("retry")
    expect(
      rowStateOf(r({ hasData: false, status: "failed" }), q, "product"),
    ).toBe("failed")
    expect(
      rowStateOf(r({ hasData: false, reflected: "2026-12-09" }), q, "product"),
    ).toBe("notYet")
    expect(rowStateOf(r({ hasData: false }), q, "product")).toBe("none")
    expect(
      rowStateOf(r({ hasData: false }), { ...q, product: "A1-01" }, "product"),
    ).toBe("product")
    expect(
      rowStateOf(
        r({ hasData: false }),
        { ...q, campaign: "G1-01" },
        "campaign",
      ),
    ).toBe("campaign")
  })
})

describe("T-45 trendMarks — 추이 줄 「잠정」 판정 하나(R-367)", () => {
  /** @param {string} from @param {string} to */
  const row = (from, to, provisional = false) => ({ from, to, provisional })
  it("매출: 반영 기준 뒤 날이 들면 잠정 · 반영 기준까지면 아님 · 반영 기준이 없으면 아님", () => {
    expect(trendMarks(row("2026-12-25", "2026-12-25"), "2026-12-24")).toEqual({
      sales: true,
      ad: false,
    })
    expect(
      trendMarks(row("2026-12-21", "2026-12-25"), "2026-12-24").sales,
    ).toBe(true)
    expect(
      trendMarks(row("2026-12-24", "2026-12-24"), "2026-12-24").sales,
    ).toBe(false)
    expect(trendMarks(row("2026-12-25", "2026-12-25"), null).sales).toBe(false)
  })
  it("광고비: 매체가 준 잠정 값(오늘 포함)만 — 매출 판정과 따로", () => {
    expect(
      trendMarks(row("2026-12-24", "2026-12-24", true), "2026-12-24"),
    ).toEqual({ sales: false, ad: true })
  })
})
