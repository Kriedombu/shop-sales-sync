// T-41 · T-98 · T-100 「사람」 SQL 검산의 화면 비교(scripts/sql/screen.mjs) — 브라우저 없이 글 읽기 · 견주기만
// SQL 글은 hand.mjs report()가 쓰고 screen.mjs parseHand()가 읽는다 — 꼴이 어긋나면 화면 비교가 「확인 못 함」이 되므로 왕복을 본다
import { describe, expect, it } from "vitest"
import { report } from "../../scripts/sql/hand.mjs"
import {
  compare,
  parseHand,
  parseMetrics,
  parseRecon,
  parseSales,
  secOf,
} from "../../scripts/sql/screen.mjs"

const TODAY = "2026-12-24"

/** hand.mjs measure()와 같은 꼴 */
const hand = (over = {}) => ({
  day: "2026-12-23",
  sales: 62805400,
  ad: 11460078,
  roas: "5.48",
  profit: 51345322,
  recon: {
    from: "2026-11-25",
    to: TODAY,
    expected: 2138226909,
    expectedCount: 134,
    matched: 2116140360,
    matchedCount: 130,
    open: 0,
    waiting: 4,
    diff: -1000,
    kinds: [{ s: "matched", n: 130 }],
  },
  metrics: {
    from: "2026-12-18",
    to: TODAY,
    jobs: 158,
    failed: 0,
    rate: 0,
    fetched: 85758,
    p50: 1.4,
    p95: 75.4,
  },
  dup: 0,
  miss: 0,
  agg: 0,
  ...over,
})

/** hand.mjs main()이 찍는 글(고객사 A만 · B는 읽지 못함) */
function handText(h = hand()) {
  const out = [
    `기준 한국 날짜 ${TODAY} — 화면은 같은 날 · 같은 계정(관리자)으로 견줍니다`,
    "",
    "고객사 A",
  ]
  report(/** @type {any} */ (h), (/** @type {string} */ l) => out.push(l))
  out.push("", "고객사 B", "  읽지 못함 — 28P01", "", "판정: 확인 못 함 — …")
  return out.join("\n")
}

// 공개 주소 화면 글(main innerText)의 앞부분 — 2026-12-24 잰 것에서 차액 · p95만 바꿈
const SALES = `통합 매출

12월 23일(1일) · 브랜드 전체 · 12월 23일까지 반영

기간
어제(12.23)
비교 기간
지난 기간(12.22)
브랜드
브랜드 전체
부가세
부가세 포함
매출
62,805,400원
▼ 13.7% 전날보다
광고비
11,460,078원
ROAS
5.48배
간이 손익
51,345,322원
매출 추이`
const RECON = `입금 대조

정산서 지급액 합
2,138,226,909원
134건
맞은 입금 합
2,116,140,360원
130건
불일치 건수
0건
기다림 4건은 따로
차액 합
-1,000원
받은 입금 − 지급액 · 기다림 뺌
기간
지난 30일(11.25 - 12.24)`
const METRICS = `운영 지표

기간
최근 7일(12.18 - 12.24)
실패율
0.0%
실패 0 / 전체 158
처리 건수
85,758건
받은 건수 합
걸린 시간 · 중앙값
1.4초
걸린 시간 · p95
1분 15초`

const screens = (s = SALES, r = RECON, m = METRICS) => ({
  sales: parseSales(s),
  recon: parseRecon(r),
  metrics: parseMetrics(m),
})
const bad = (/** @type {ReturnType<typeof compare>} */ rows) =>
  rows.filter((x) => !x.ok).map((x) => x.name)

describe("SQL 검산 글 왕복(report → parseHand)", () => {
  it("고객사 A 숫자를 그대로 읽음 · 읽지 못한 B는 null", () => {
    const { today, tenants } = parseHand(handText())
    expect(today).toBe(TODAY)
    const { kinds, ...recon } = hand().recon
    expect(kinds).toHaveLength(1)
    const { dup, miss, agg, recon: _r, ...rest } = hand()
    expect(dup + miss + agg).toBe(0)
    expect(_r).toBeTruthy()
    expect(tenants.a).toEqual({ ...rest, recon })
    expect(tenants.b).toBeNull()
  })
  it("값 없음(ROAS · 실패율 · 걸린 시간 「—」)도 읽음", () => {
    const h = hand({
      roas: null,
      metrics: { ...hand().metrics, rate: null, p50: null, p95: null, jobs: 0 },
    })
    const a = parseHand(handText(h)).tenants.a
    expect([a.roas, a.metrics.rate, a.metrics.p50, a.metrics.p95]).toEqual([
      null,
      null,
      null,
      null,
    ])
  })
})

describe("T-41 · T-98 · T-100 SQL 검산 숫자를 화면과 견줌", () => {
  it("모두 같으면 다른 칸 0(20칸)", () => {
    const rows = compare(parseHand(handText()).tenants.a, screens(), TODAY)
    expect(rows).toHaveLength(20)
    expect(bad(rows)).toEqual([])
  })
  it("위반 주입 — 화면 숫자 하나씩 바꾸면 그 칸만 빨강", () => {
    const h = parseHand(handText()).tenants.a
    expect(
      bad(
        compare(
          h,
          screens(SALES.replace("62,805,400원", "62,805,401원")),
          TODAY,
        ),
      ),
    ).toEqual(["② 매출"])
    expect(
      bad(compare(h, screens(SALES.replace("5.48배", "5.49배")), TODAY)),
    ).toEqual(["② ROAS"])
    expect(
      bad(
        compare(h, screens(SALES, RECON.replace("-1,000원", "1,000원")), TODAY),
      ),
    ).toEqual(["③ 차액 합"])
    expect(
      bad(
        compare(
          h,
          screens(SALES, RECON.replace("기다림 4건", "기다림 5건")),
          TODAY,
        ),
      ),
    ).toEqual(["③ 기다림 건수"])
    expect(
      bad(
        compare(
          h,
          screens(SALES, RECON, METRICS.replace("전체 158", "전체 157")),
          TODAY,
        ),
      ),
    ).toEqual(["④ 끝난 작업"])
    expect(
      bad(
        compare(
          h,
          screens(SALES, RECON, METRICS.replace("1분 15초", "1분 17초")),
          TODAY,
        ),
      ),
    ).toEqual(["④ 걸린 시간 p95(초)"])
  })
  it("위반 주입 — 화면 조건 · 기간이 다르면 빨강(다른 날 · 부가세 뺌 · 다른 기간)", () => {
    const h = parseHand(handText()).tenants.a
    expect(
      bad(
        compare(h, screens(SALES.replace("어제(12.23)", "어제(12.22)")), TODAY),
      ),
    ).toEqual(["② 조건 — 그 날 · 브랜드 전체 · 부가세 포함"])
    expect(
      bad(
        compare(h, screens(SALES.replace("부가세 포함", "부가세 뺌")), TODAY),
      ),
    ).toEqual(["② 조건 — 그 날 · 브랜드 전체 · 부가세 포함"])
    expect(
      bad(
        compare(
          h,
          screens(SALES, RECON.replace("11.25 - 12.24", "11.24 - 12.24")),
          TODAY,
        ),
      ),
    ).toEqual(["③ 기간"])
    expect(
      bad(
        compare(
          h,
          screens(
            SALES,
            RECON,
            METRICS.replace("12.18 - 12.24", "12.17 - 12.24"),
          ),
          TODAY,
        ),
      ),
    ).toEqual(["④ 기간"])
  })
  it("화면에 칸이 없으면 던짐(확인 못 함)", () => {
    expect(() => parseRecon("입금 대조\n차액 합\n0원")).toThrow(
      /정산서 지급액 합/,
    )
  })
})

describe("화면 걸린 시간 글 → 초 · 맞출 폭", () => {
  it("초 · 분 초 · 시간 분 · 값 없음", () => {
    expect(secOf("40.7초")).toEqual({ sec: 40.7, tol: 0.05 })
    expect(secOf("1분 15초")).toEqual({ sec: 75, tol: 0.5 })
    expect(secOf("2분")).toEqual({ sec: 120, tol: 0.5 })
    expect(secOf("1시간 2분")).toEqual({ sec: 3720, tol: 30 })
    expect(secOf("—")).toEqual({ sec: null, tol: 0 })
  })
})
