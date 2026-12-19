// 먼저 순서 7 — 설정 입력 검사(lib/settings/rules.ts · E30). DB에 닿는 몫은 test/db/settings.test.mjs
import { describe, expect, it } from "vitest"
import {
  DEFAULT_TILES,
  isStrictDay,
  monthStart,
  parseCost,
  parseInvite,
  parseTarget,
  parseTiles,
  tilesOf,
} from "../../lib/settings/rules"

describe("설정 입력 검사", () => {
  it("엄격한 날짜 · 달", () => {
    expect(isStrictDay("2026-12-31")).toBe(true)
    expect(isStrictDay("2026-02-29")).toBe(false)
    expect(isStrictDay("2028-02-29")).toBe(true)
    expect(isStrictDay("2026-02-31")).toBe(false)
    expect(isStrictDay("2026-1-01")).toBe(false)
    expect(monthStart("2026-12")).toBe("2026-12-01")
    expect(monthStart("2026-00")).toBeNull()
    expect(monthStart("2026-13")).toBeNull()
  })

  it("비용 경계: 비율 0 이상 100 미만 · 소수 넷째 자리 · 배송비 0-1,000,000 정수", () => {
    const c = (/** @type {string} */ kind, /** @type {unknown} */ value) =>
      parseCost({ kind, target: "x", value, effectiveFrom: "2026-12-01" }).ok
    expect(c("fee_rate", 0)).toBe(true)
    expect(c("fee_rate", 99.9999)).toBe(true)
    expect(c("fee_rate", 100)).toBe(false)
    expect(c("fee_rate", -0.1)).toBe(false)
    expect(c("cogs_rate", 12.34567)).toBe(false)
    expect(c("cogs_rate", "10")).toBe(false)
    expect(c("cogs_rate", Number.NaN)).toBe(false)
    expect(c("shipping_won", 1_000_000)).toBe(true)
    expect(c("shipping_won", 1_000_001)).toBe(false)
    expect(c("shipping_won", 2500.5)).toBe(false)
    const bad = parseCost({ kind: "x", value: "a" })
    expect(bad.ok ? [] : bad.errors.map((e) => e.field)).toEqual([
      "kind",
      "target",
      "value",
      "effectiveFrom",
    ])
  })

  it("목표: > 0 · 금액은 정수 · 비율은 소수 둘째 자리 · null은 지움", () => {
    const t = (/** @type {string} */ metric, /** @type {unknown} */ value) =>
      parseTarget({ brand: "b1", month: "2026-12", metric, value }).ok
    expect(t("sales", 1)).toBe(true)
    expect(t("sales", 0)).toBe(false)
    expect(t("ad_cost", 1.5)).toBe(false)
    expect(t("roas", 3.25)).toBe(true)
    expect(t("roas", 3.255)).toBe(false)
    expect(t("roas", null)).toBe(true)
  })

  it("초대: 앞뒤 공백 뺌 · 글자 단위 40자", () => {
    expect(parseInvite({ name: " 가 ", role: "admin" })).toEqual({
      ok: true,
      value: { name: "가", role: "admin" },
    })
    expect(parseInvite({ name: "😀".repeat(40), role: "viewer" }).ok).toBe(true)
    expect(parseInvite({ name: "😀".repeat(41), role: "viewer" }).ok).toBe(
      false,
    )
  })

  it("지표 칸: 빈 목록 · 모르는 칸 · 두 번 · pinned 꼴 → 틀림 · 저장된 값에서 모르는 칸은 버림", () => {
    expect(parseTiles({ tiles: [] }).ok).toBe(false)
    expect(parseTiles({ tiles: [{ id: "sales" }] }).ok).toBe(false)
    expect(
      parseTiles({
        tiles: [
          { id: "sales", pinned: true },
          { id: "sales", pinned: false },
        ],
      }).ok,
    ).toBe(false)
    expect(
      tilesOf([
        { id: "gone", pinned: true },
        { id: "roas", pinned: true },
      ]),
    ).toEqual([{ id: "roas", pinned: true }])
    expect(tilesOf(null)).toEqual(DEFAULT_TILES)
    expect(tilesOf([{ id: "gone", pinned: true }])).toEqual(DEFAULT_TILES)
  })

  it("기본 지표 칸은 시안 B의 여덟(목표 대비 포함) · 매체 보고 칸은 고르기로 켬 · 저장도 받음", () => {
    expect(DEFAULT_TILES.map((t) => t.id)).toEqual([
      "sales",
      "ad_cost",
      "roas",
      "simple_profit",
      "net_profit",
      "contribution",
      "breakeven_roas",
      "target",
    ])
    expect(
      parseTiles({
        tiles: [
          { id: "target", pinned: false },
          { id: "reported_roas", pinned: true },
        ],
      }).ok,
    ).toBe(true)
  })
})
