// kriedombu-ui checkRender는 Playwright Page 꼴(EvaluatePage)을 타입으로 받는다. 실제로는 page.evaluate만 쓰므로
// Puppeteer Page를 그 꼴로 감싸 넘긴다(동작은 같음 — 0-나 첫날 확인에서 Puppeteer로 잘린 글을 빨강으로 잡음)
import { checkRender } from "kriedombu-ui/testing"

// 창 · 서랍 안 서피스는 kriedombu-ui v0.12.0부터 checkRender가 「창 › 서피스」로 센다(창 안 Alert · ErrorSummary는 허용).
// 그 전에는 창이 서피스 목록에 없어 여기서 따로 셌다(협업 K-6 — 고쳐져 걷어냄)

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
  return checkRender(target, options)
}
