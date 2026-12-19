// kriedombu-ui checkRender는 Playwright Page 꼴(EvaluatePage)을 타입으로 받는다. 실제로는 page.evaluate만 쓰므로
// Puppeteer Page를 그 꼴로 감싸 넘긴다(동작은 같음 — 0-나 첫날 확인에서 Puppeteer로 잘린 글을 빨강으로 잡음)
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { checkRender } from "kriedombu-ui/testing"

// 창 · 서랍 안 서피스 — checkRender의 서피스 목록에 창(role=dialog)이 없어 창 안 패널은 「서피스 안 서피스」로 잡히지 않는다.
// 그런데 창 안 패널은 평평해지지 않고 테두리가 그대로 그려진다(2026-12-19 W8 그림 — docs/협업-요청.md에 디자인 시스템 요청).
// 그래서 여기서 따로 센다: 서피스 이름은 디자인 시스템이 낸 목록(kui-names.json surfaces) 그대로
const NAMES = createRequire(import.meta.url).resolve(
  "kriedombu-ui/package.json",
)
// 알림 꼴(얼럿 · 배너 · 오류 요약)은 창 안에서도 제 테두리 · 바탕을 갖는 것이 보통이라(창 안 오류 알림) 세지 않는다 —
// 세는 것은 담는 서피스(패널 · 카드 · 타일)뿐. 디자인 시스템 판단은 docs/협업-요청.md K-6
const MESSAGE_SLOTS = new Set(["alert", "banner", "error-summary"])
/** @type {string[]} */
const SURFACE_SLOTS = Object.values(
  JSON.parse(
    readFileSync(
      NAMES.replace(/package\.json$/, "dist/lint/kui-names.json"),
      "utf8",
    ),
  ).surfaces,
).filter((/** @type {string} */ s) => !MESSAGE_SLOTS.has(s))

/**
 * @param {import("puppeteer").Page} page
 * @param {import("kriedombu-ui/testing").RenderCheckOptions} [options]
 */
export async function checkPage(page, options) {
  /** @type {import("kriedombu-ui/testing").EvaluatePage} */
  const target = {
    evaluate: (fn, arg) =>
      /** @type {Promise<any>} */ (page.evaluate(/** @type {any} */ (fn), arg)),
  }
  const result = await checkRender(target, options)
  // 디자인 시스템 규칙은 「서피스 안에 놓인 패널과 얼럿은 스스로 평평해진다(테두리 · 그림자 없음)」(composition.md).
  // 그래서 창 안 서피스 자체가 아니라 평평해지지 않은 것(테두리나 그림자가 남은 것)만 센다 — 창 안 얼럿 · 빈 상태는 통과
  const inOverlay = await page.evaluate((slots) => {
    const sel = slots.map((s) => `[data-slot="${s}"]`).join(",")
    /** @type {string[]} */
    const found = []
    for (const d of document.querySelectorAll(
      "[role=dialog],[role=alertdialog]",
    ))
      for (const el of d.querySelectorAll(sel)) {
        if (!el.getClientRects().length) continue
        const cs = getComputedStyle(el)
        const border = ["Top", "Right", "Bottom", "Left"].some(
          (s) =>
            parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) >
              0 &&
            cs.getPropertyValue(`border-${s.toLowerCase()}-style`) !== "none",
        )
        if (border || cs.boxShadow !== "none")
          found.push(el.getAttribute("data-slot") ?? "")
      }
    return found
  }, SURFACE_SLOTS)
  if (inOverlay.length)
    result.violations.push(
      `창 안 서피스(평평해지지 않음) ${inOverlay.length} — ${[...new Set(inOverlay)].join(" · ")}. 창 · 서랍 안은 플랫 배치(Stack · SectionHead · DetailList)로 둡니다`,
    )
  return result
}
