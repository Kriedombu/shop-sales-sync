// 공용 누르기(press.mjs)가 늦게 켜지는 단추를 기다리는지 — 서버 없이 쪽 글로(늦음 주입: 0.8초 뒤 켜짐)
// 옛 꼴(한 번만 찾음)은 같은 쪽에서 못 누른다(빨강) · 새 꼴은 누른다(초록) · 끝내 안 켜지면 까닭과 함께 실패
import puppeteer from "puppeteer"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { openPage } from "./open-page.mjs"
import { press } from "./press.mjs"

/** @type {import("puppeteer").Browser} */ let browser
beforeAll(async () => {
  browser = await puppeteer.launch({ headless: true })
})
afterAll(async () => {
  await browser?.close()
})

const PAGE = `<!doctype html><html lang="ko"><body>
<button id="b" aria-disabled="true">저장하는 중</button><p id="out"></p>
<script>
  const b = document.getElementById("b")
  b.addEventListener("click", () => {
    if (b.getAttribute("aria-disabled") !== "true") document.getElementById("out").textContent = "눌림"
  })
  setTimeout(() => { b.removeAttribute("aria-disabled"); b.textContent = "저장" }, 800)
</script></body></html>`

/** 8-H 앞의 옛 꼴 — 한 번만 찾음 */
const oldPress = (
  /** @type {import("puppeteer").Page} */ page,
  /** @type {string} */ n,
) =>
  page.evaluate((name) => {
    const b = [...document.querySelectorAll("button")].find(
      (x) =>
        x.textContent?.trim().startsWith(name) &&
        x.getAttribute("aria-disabled") !== "true",
    )
    b?.click()
    return Boolean(b)
  }, n)

describe("e2e 공용 누르기", () => {
  it("옛 꼴은 늦게 켜지는 단추를 못 누름 · 새 꼴은 켜질 때까지 기다려 누름", async () => {
    // 경우마다 새 쪽(같은 쪽에 setContent를 다시 하면 전역 const가 겹쳐 쪽 스크립트가 돌지 않음)
    const old = await openPage(browser)
    await old.setContent(PAGE)
    expect(await oldPress(old, "저장")).toBe(false)
    await old.close()
    const page = await openPage(browser)
    await page.setContent(PAGE)
    await press(page, "저장")
    expect(await page.$eval("#out", (x) => x.textContent)).toBe("눌림")
    await page.close()
  })

  it("끝내 켜지지 않으면 단추 목록과 함께 실패", async () => {
    const page = await openPage(browser)
    await page.setContent('<button aria-disabled="true">저장</button>')
    await expect(press(page, "저장", "body", { timeout: 300 })).rejects.toThrow(
      "단추 「저장」을 누를 수 없음(보임 · 켜짐을 기다림) — 단추: [저장|꺼짐]",
    )
    await page.close()
  })
})
