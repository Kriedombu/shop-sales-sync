// 전체 페이지 캡처 — 화면 캡처 스크립트(wire · layout · sian · j76)가 함께 쓰는 한 벌.
// Puppeteer `fullPage: true`는 CDP captureBeyondViewport로 화면 밖까지 그려 찍는데, 그때 sticky · fixed 요소(셸의 옆 메뉴)가
// 빈 칸으로 찍히거나 자리가 어긋난다 — 부하가 걸리면 더 자주(2026-12-18 시안 1280 그림 108장 중 24장 옆 메뉴가 빔).
// 그래서 창 높이를 문서 높이로 늘리고 두 프레임 기다린 뒤 「창 안만」(captureBeyondViewport: false) 찍고 창을 되돌린다.
// 참고: dev.to 「Why your fixed header disappears in Puppeteer fullPage screenshots」 · screenshotone.com 「Capture beyond viewport」
// 스크립트는 page.screenshot에 fullPage를 직접 쓰지 않는다 — test/unit/shot-static.test.mjs가 막는다

/**
 * @param {import("puppeteer").Page} page
 * @param {Omit<import("puppeteer").ScreenshotOptions, "fullPage" | "captureBeyondViewport">} options
 */
export async function fullShot(page, options) {
  const viewport = page.viewport()
  if (!viewport) throw new Error("창 크기를 먼저 정한다(setViewport)")
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  )
  await page.setViewport({
    ...viewport,
    height: Math.max(viewport.height, height),
  })
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done(null))),
      ),
  )
  try {
    return await page.screenshot({ ...options, captureBeyondViewport: false })
  } finally {
    await page.setViewport(viewport)
  }
}

/**
 * Playwright 판 — `fullPage: true`도 Chromium에서는 같은 CDP 길(화면 밖까지 그림)이라 같은 결함이 난다.
 * 창 높이를 문서 높이로 늘리고 두 프레임 기다린 뒤 창 안만 찍고 창을 되돌린다
 * @param {import("playwright").Page} page
 * @param {Omit<import("playwright").PageScreenshotOptions, "fullPage">} options
 */
export async function fullShotPw(page, options) {
  const viewport = page.viewportSize()
  if (!viewport) throw new Error("창 크기를 먼저 정한다(setViewportSize)")
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  )
  await page.setViewportSize({
    ...viewport,
    height: Math.max(viewport.height, height),
  })
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done(null))),
      ),
  )
  try {
    return await page.screenshot(options)
  } finally {
    await page.setViewportSize(viewport)
  }
}
