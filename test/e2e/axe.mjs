// 화면 시험의 axe 판정 한 곳 — 건너뛸 규칙(디자인 시스템 결함)도 여기 KNOWN 하나에만 둔다.
// 2026-12-20 kriedombu-ui v0.12.0으로 올리며 모았다: 같은 KNOWN · axe 실행이 화면 시험 여덟 파일에 베껴 있어
// 디자인 시스템이 고쳐도 여덟 곳을 따로 지워야 했다(재현 기록 「베낀 목록」 꼴). 다른 파일이 axe를 직접 돌리면
// test/unit/test-hygiene.test.mjs가 막는다.
import axe from "axe-core"

/**
 * 디자인 시스템(kriedombu-ui) 결함으로 정확히 그 규칙 · 그 요소만 건너뜀(결정 D-006 — 앱 CSS로 덮지 않음).
 * 고쳐져 더는 나지 않으면 screens.test.mjs의 마지막 판정이 빨강이 되어 지우게 한다.
 * v0.12.0에서 label-content-name-mismatch(사용자 메뉴 단추) · region(.kui-side-brand) · page-has-heading-one(좁은 목록-상세 — 협업 K-9)이 고쳐져 비었다.
 * @type {{ id: string, selector: string }[]}
 */
export const KNOWN = []

/**
 * axe를 돌려 남은 위반(「규칙: 대상」)과 건너뛴 알려진 결함의 규칙 이름을 돌려준다
 * @param {import("puppeteer").Page} page
 * @returns {Promise<{ left: string[], knownHit: string[] }>}
 */
export async function axeCheck(page) {
  await page.evaluate(axe.source)
  return page.evaluate(async (known) => {
    const r = await /** @type {any} */ (window).axe.run(document)
    /** @type {string[]} */ const left = []
    /** @type {string[]} */ const knownHit = []
    for (const v of r.violations)
      for (const n of v.nodes) {
        const el = document.querySelector(n.target.join(" "))
        const k = known.find(
          (/** @type {{ id: string, selector: string }} */ k) =>
            k.id === v.id && el?.matches(k.selector),
        )
        if (k) knownHit.push(k.id)
        else left.push(`${v.id}: ${n.target.join(" ")}`)
      }
    return { left, knownHit }
  }, KNOWN)
}
