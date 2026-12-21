// e2e 공용 — 단추를 이름 앞부분으로 찾아 누른다. 누르기 전에 「보임 · 켜짐」이 될 때까지 기다린다
// (Playwright actionability — https://playwright.dev/docs/actionability 와 같은 약속: 시간 안에 안 되면 실패)
// 까닭(8-H): 저장 뒤 결과 글이 먼저 보이고 단추는 새로 고침(router.refresh)이 끝날 때까지 「저장하는 중」(비활성)이라,
// 한 번만 찾는 옛 꼴은 그 사이에 누르면 실패했다(돌릴 때마다 결과가 바뀌는 시험). 이 도우미 밖에서 press를 다시 만들지 않는다
// (test/unit/test-hygiene.test.mjs)

/**
 * @param {import("puppeteer").Page} page
 * @param {string} name 단추 글 앞부분(확인 창 단추는 처리 중 글이 숨어 함께 들어 있어 앞부분으로)
 * @param {string} [within] 찾을 범위(CSS — 창이면 '[role="alertdialog"], [role="dialog"]')
 * @param {{ timeout?: number }} [opt]
 */
export async function press(
  page,
  name,
  within = "body",
  { timeout = 15000 } = {},
) {
  try {
    await page.waitForFunction(
      (n, w) => {
        document
          .querySelectorAll("[data-e2e-press]")
          .forEach((e) => e.removeAttribute("data-e2e-press"))
        // 범위 글에 맞는 곳 모두(서랍 위에 확인 창이 뜨면 둘 다 dialog — 첫째만 보면 서랍만 봄 · 2026-12-22 R-086)
        const b = [...document.querySelectorAll(w)]
          .flatMap((c) => [...c.querySelectorAll("button")])
          .find(
            (x) =>
              x.getClientRects().length > 0 &&
              x.textContent?.trim().startsWith(n) &&
              !x.disabled &&
              x.getAttribute("aria-disabled") !== "true",
          )
        b?.setAttribute("data-e2e-press", "1")
        return Boolean(b)
      },
      { timeout, polling: "raf" },
      name,
      within,
    )
  } catch (e) {
    const seen = await page.evaluate(
      (w) =>
        [...document.querySelectorAll(w)]
          .flatMap((c) => [...c.querySelectorAll("button")])
          .map(
            (x) =>
              `[${x.textContent?.trim()}|${x.disabled || x.getAttribute("aria-disabled") === "true" ? "꺼짐" : "켜짐"}]`,
          )
          .join(" "),
      within,
    )
    throw new Error(
      `단추 「${name}」을 누를 수 없음(보임 · 켜짐을 기다림) — 단추: ${seen}`,
      {
        cause: e,
      },
    )
  }
  await page.evaluate(() =>
    /** @type {HTMLButtonElement | null} */ (
      document.querySelector("[data-e2e-press]")
    )?.click(),
  )
}

/**
 * 쪽 머리 동작을 누른다 — 보이면 그 단추, 「더보기」로 접혔으면 메뉴에서 고른다.
 * kriedombu-ui 머리는 넓은 폭에 보조 동작을 둘까지 보이고 나머지는 「더보기」로 접는다(부모 480 아래는 모두) —
 * 어느 쪽인지는 동작 수 · 폭이 정하므로 시험이 자리를 가정하지 않는다(2026-12-22 CI — 매출 「질문하기」는 셋째라 접힘 · 판정 J-3)
 * @param {import("puppeteer").Page} page
 * @param {string} name 동작 글 전체
 * @param {{ timeout?: number }} [opt]
 */
export async function pressAction(page, name, { timeout = 15000 } = {}) {
  const where = await (
    await page.waitForFunction(
      (n) => {
        const shown = [...document.querySelectorAll("main button")].filter(
          (b) => b.getClientRects().length > 0,
        )
        if (shown.some((b) => b.textContent?.trim() === n)) return "direct"
        if (shown.some((b) => b.textContent?.trim() === "더보기")) return "more"
        return false
      },
      { timeout, polling: "raf" },
      name,
    )
  ).jsonValue()
  if (where === "direct") return press(page, name, "main", { timeout })
  await press(page, "더보기", "main", { timeout })
  await page
    .locator(`::-p-aria([name="${name}"][role="menuitem"])`)
    .setTimeout(timeout)
    .click()
}
