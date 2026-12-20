// 옆 메뉴 항목 읽기 — 이름 · 보조 글(aria-describedby) · 흐림(aria-disabled) · 링크 주소
// 조회자의 관리자 전용 항목은 kui SideNav isDisabled(링크 대신 role=link · aria-disabled) + description 「관리자만」(명세 SC-5)

/** @param {import("puppeteer").Page} page */
export async function navItems(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("nav .kui-side-item")].map((el) => {
      const desc = el.getAttribute("aria-describedby")
      return {
        label: el.querySelector(".kui-side-label")?.textContent?.trim() ?? "",
        desc: desc
          ? (document.getElementById(desc)?.textContent?.trim() ?? "")
          : null,
        disabled: el.getAttribute("aria-disabled") === "true",
        href: el.getAttribute("href"),
      }
    }),
  )
}

/** 이름으로 한 항목 — 없으면 undefined
 * @param {import("puppeteer").Page} page @param {string} label */
export async function navItem(page, label) {
  return (await navItems(page)).find((i) => i.label === label)
}
