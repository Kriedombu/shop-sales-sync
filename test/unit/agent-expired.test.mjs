// 에이전트 제안의 만료 까닭 · 근거 이름표(재현 R-366 · 명세 SC-10 · E44 · README 에이전트 절)
// 고치기 전: 카드는 근거 날 만료(superseded)를 읽어 「근거 날이 지나 만료」인데 기록 서랍 결정 칸은 늘 「24시간 안에 결정하지 않아 만료」와
//   24시간 만료 예정 시각(채점 시각보다 미래)을 적어 한 카드에 까닭이 둘 · 근거 이름표는 「2026.12.25 광고비」(명세 「12월 24일 광고비」)
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { COPY } from "../../app/copy"

const ROOT = join(import.meta.dirname, "..", "..")
const read = (/** @type {string} */ p) => readFileSync(join(ROOT, p), "utf8")
const DRAWER = read("app/(app)/agent/run-drawer.tsx")
const CARD = read("app/(app)/agent/proposal-card.tsx")
const TOOLS = read("lib/agent/tools.ts")

describe("R-366 만료 까닭은 저장된 까닭 하나 · 근거 이름표는 월일", () => {
  it("서랍 결정 칸: 근거 날 만료면 그 까닭과 만료로 적은 시각(없으면 「—」) — 24시간 글 · 예정 시각은 24시간 만료만", () => {
    const expired = DRAWER.slice(
      DRAWER.indexOf('p.status === "expired"'),
      DRAWER.indexOf('p.status === "rejected"'),
    )
    expect(expired).toMatch(
      /at: p\.result\?\.superseded\s*\?\s*\(p\.result\.supersededAt \?\? null\)\s*:\s*p\.expiresAt/,
    )
    expect(expired).toMatch(
      /summary: p\.result\?\.superseded\s*\?\s*S\.superseded\(/,
    )
  })
  it("제안 도구는 근거 날로 만료할 때 그 시각(supersededAt)을 남김", () => {
    expect(TOOLS).toMatch(
      /jsonb_build_object\('superseded', \$\{spike\.day\}::text, 'supersededAt', now\(\)\)/,
    )
  })
  it("근거 이름표 · 근거 날 만료 글의 날짜는 월일(「12월 24일」 — 해가 다르면 연도)", () => {
    expect(CARD).toMatch(
      /P\.spendOn\(\s*dateText\(ev\.day, \{ style: "monthDay", today: p\.createdAt \}\)/,
    )
    expect(CARD).toMatch(
      /P\.supersededNote\(\s*dateText\(r\.superseded, \{\s*style: "monthDay",\s*today: p\.createdAt,?\s*\}\)/,
    )
  })
  it("글: 서랍의 근거 날 만료 · 이미 처리된 카드 글에 근거 날 만료도", () => {
    const S = COPY.screens.agent.run.step
    expect(S.superseded("12월 24일")).toContain("근거 날이 지나 만료")
    expect(COPY.screens.agent.proposal.alreadyNote).toContain("근거 날")
  })
})
