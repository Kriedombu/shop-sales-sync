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
        const b = [
          ...(document.querySelector(w)?.querySelectorAll("button") ?? []),
        ].find(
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
        [...(document.querySelector(w)?.querySelectorAll("button") ?? [])]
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
