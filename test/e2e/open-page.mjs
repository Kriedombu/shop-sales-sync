// e2e 공용 — 새 쪽은 이것으로만 연다(test/unit/test-hygiene.test.mjs). 초점을 흉내 내 뒤 탭도 앞 탭처럼 그린다
// 까닭(8-H 잼): React 흘려 보내기(loading.tsx · Suspense)는 도착한 내용을 requestAnimationFrame으로 드러낸다
// (react-dom 서버 런타임 $RC → requestAnimationFrame($RV)). 세 폭을 한꺼번에 여는 시험의 뒤 탭은 rAF가 돌지 않아
// 「불러오는 중」 그대로 판정됐다. 실행 인자(--disable-renderer-backgrounding 등) · 쪽마다 창(type: "window")으로는
// 풀리지 않았고 Page.emulateFocusedPage(true)(CDP Emulation.setFocusEmulationEnabled)로 풀렸다

/**
 * @param {import("puppeteer").Browser | import("puppeteer").BrowserContext} owner
 * @returns {Promise<import("puppeteer").Page>}
 */
export async function openPage(owner) {
  const page = await owner.newPage()
  await page.emulateFocusedPage(true)
  return page
}
