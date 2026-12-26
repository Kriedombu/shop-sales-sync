// 같은 사실을 여러 곳(명세 · README · 화면 글 · 코드)에 적은 글이 서로 맞는지(R-364 · 블랙박스 6회차)
// 6회차가 찾은 어긋남 셋: 조회자가 할 수 있는 일(로그인 화면 「보기 · 내보내기만」 · 안내 띠에 AI 질문 없음) ·
// 사고 스위치가 꺼지는 때(README · 화면은 30분만 — 실제로는 정한 횟수를 다 쓰면 먼저 꺼짐) · 알림함 자리(README 「맨 위」 — 실제는 둘째)
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { VIEWER_CAN } from "../../app/copy"

const root = join(import.meta.dirname, "../..")
const read = (/** @type {string} */ p) => readFileSync(join(root, p), "utf8")

describe("README · 명세 · 화면 글이 같은 사실을 같게 적음 (R-364)", () => {
  it("조회자가 할 수 있는 일: 명세 역할 표 = 화면 글 VIEWER_CAN = README 체험 계정 줄 · 화면 글에 다른 목록이 없음", () => {
    const row = read("docs/spec/screens.md")
      .split("\n")
      .find((l) => l.startsWith("| 조회자 |"))
    expect(row?.split("|")[2].trim()).toBe(VIEWER_CAN)
    expect(read("README.md")).toContain(
      `조회자는 ${VIEWER_CAN}만 할 수 있습니다`,
    )
    expect(read("docs/spec/api.md")).toContain(
      `조회자도 하는 것은 ${VIEWER_CAN}뿐입니다`,
    )
    const copy = read("app/copy.ts")
    // 목록을 손으로 다시 쓰지 않음 — 상수 한 곳(화면마다 그 화면에서 되는 일만 적는 「보기 · 거르기 · 내보내기는」은 따로)
    expect(copy.split(VIEWER_CAN).length - 1).toBe(1)
    expect(copy).toContain("조회자는 ${VIEWER_CAN}만 합니다")
    expect(copy).toContain("${VIEWER_CAN}${eunNeun(VIEWER_CAN)} 할 수 있습니다")
  })

  it("사고 스위치가 꺼지는 때: 30분을 적은 곳은 모두 「정한 횟수」도 적음(모의 서버는 남은 횟수 0이면 꺼짐)", () => {
    // 켜짐 = 꺼지는 시각 전 · 남은 횟수 > 0 — 이 식이 바뀌면 아래 글도 다시 봄
    expect(read("lib/mock/store.mjs")).toContain(
      "on: r.expires_at.getTime() > now && r.remaining > 0",
    )
    /** @type {[string, RegExp][]} */
    const places = [
      ["README.md", /사고 스위치[^\n]{0,80}30분[^\n]{0,20}꺼(짐|집니다)/g],
      ["app/copy.ts", /"[^"\n]*30분[^"\n]*꺼집니다[^"\n]*"/g],
      ["docs/spec/screens.md", /^- [^\n]*30분이면 자동으로 꺼집니다[^\n]*/gm],
    ]
    for (const [file, re] of places) {
      const hits = read(file).match(re) ?? []
      expect(hits.length, file).toBeGreaterThan(0)
      for (const h of hits) expect(h, file).toContain("횟수")
    }
  })

  it("알림함 자리: README가 말하는 앞 항목 = 옆 메뉴(app/(app)/shell.tsx)에서 알림 바로 앞 항목", () => {
    const shell = read("app/(app)/shell.tsx")
    const hrefs = [...shell.matchAll(/href: "([^"]+)"/g)].map((m) => m[1])
    const at = hrefs.indexOf("/notifications")
    expect(at).toBe(1)
    expect(hrefs[0]).toBe("/")
    expect(read("README.md")).toContain(
      "알림함(옆 메뉴 「통합 매출」 바로 아래 「알림 N」)",
    )
  })
})

// R-369(블랙박스 10회차) — README의 길 안내가 실제 링크 · 경로와 다르던 꼴(9회차에 화면을 보지 않고 쓴 글)
describe("README 길 안내 = 실제 링크 · 경로 (R-369)", () => {
  it("「다시 연결」은 따로 된 쪽 — README가 적은 경로가 있고 연결 상세 단추가 그리로 감", () => {
    const readme = read("README.md")
    expect(readme).toContain(
      "「다시 연결」 단추(따로 된 쪽 `/connections/〈연결〉/reconnect`로 감",
    )
    expect(read("app/(app)/connections/[id]/reconnect/page.tsx")).toMatch(
      /export default/,
    )
    expect(read("app/(app)/connections/[id]/detail-tabs.tsx")).toContain(
      "<ButtonLink href={`${base}/reconnect`}",
    )
  })
  it("시나리오 ③ 쪽별 「신규」: 쪽 표는 수집 로그 서랍(?job=)에만 — 연결 「수집 기록」 줄은 사건 줄 쪽으로 감", () => {
    const readme = read("README.md")
    expect(readme).toContain("작업 서랍(`/collect?job=…`)의 쪽 표")
    expect(readme).toContain(
      "쪽 표가 없는 사건 줄 쪽 `/collect/jobs/…`로 갑니다",
    )
    // 연결 「수집 기록」 줄 링크가 바뀌면 README도 함께 고친다
    expect(read("app/(app)/connections/[id]/detail-tabs.tsx")).toContain(
      '<TextLink href={`/collect/jobs/${r.id}`} variant="cell">',
    )
  })
})
