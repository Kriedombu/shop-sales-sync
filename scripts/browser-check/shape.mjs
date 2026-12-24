// 모양 게이트(이월 장부 C-027 ② ③ · 같은 목적지 목록) — 브라우저 안에서 재는 함수. checks.mjs 점검 「18 모양」이 화면 × 폭마다 부른다.
// ② 한 줄이어야 할 것(단추 · 메뉴 항목 · 탭 · 고르기 항목 · 딱지 · 칩)의 글 한 덩이가 두 줄로 꺾임 — 글 마디(text node) 하나가 줄 상자 둘 이상에 걸칠 때만.
//    일부러 두 줄로 만든 꼴(제목 · 설명을 따로 둔 칸)은 마디가 둘이라 걸리지 않는다
// ③ 같은 줄 세로 가운데 차이 1px 초과 — 가로 flex · align-items center 칸의 자식 가운데 세로로 겹치는(같은 줄) 것끼리 가운데 y를 견줌.
//    절대 위치 · align-self를 따로 준 자식 · 0 크기는 뺀다
// 같은 목적지: 한 화면에서 같은 주소(경로 + 쿼리)로 가는 보이는 링크가 둘 이상이면 모양(태그 · 슬롯 · 자리 · 글)을 표로 — 사람 판정
// 넘침(①)은 checks.mjs overflow · 점검 12가 맡는다. 열린 창 · 서랍 안은 이 점검이 열지 않는다(한계 — 창마다 점검 7 · 12)

/**
 * page.evaluate로 넘기는 함수 — 바깥 변수를 쓰지 않는다
 * @returns {{ wraps: string[], misaligned: string[], targets: { href: string, shapes: string[] }[] }}
 */
export function shapeScan() {
  const visible = (/** @type {Element} */ el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return false
    const cs = getComputedStyle(el)
    return cs.visibility !== "hidden" && !el.closest('[aria-hidden="true"]')
  }
  const name = (/** @type {Element} */ el) => {
    const slot = el.getAttribute("data-slot")
    const he = /** @type {HTMLElement} */ (el)
    const txt = (he.innerText || "").replace(/\s+/g, " ").trim()
    return `${el.tagName.toLowerCase()}${slot ? `[${slot}]` : ""}「${txt.slice(0, 16)}」`
  }
  /** 세로로 겹치는 상자끼리 묶은 줄 수 @param {{ top: number, bottom: number }[]} boxes */
  const lines = (boxes) => {
    /** @type {{ top: number, bottom: number }[]} */
    const groups = []
    for (const b of [...boxes].sort((x, y) => x.top - y.top)) {
      const g = groups.find(
        (x) => Math.min(x.bottom, b.bottom) - Math.max(x.top, b.top) > 1,
      )
      if (g) {
        g.top = Math.min(g.top, b.top)
        g.bottom = Math.max(g.bottom, b.bottom)
      } else groups.push({ top: b.top, bottom: b.bottom })
    }
    return groups
  }

  // ② 꺾임
  /** @type {string[]} */
  const wraps = []
  const ONE =
    'button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="tab"], [role="option"], [data-slot*="badge"], [data-slot*="chip"]'
  const range = document.createRange()
  for (const el of document.querySelectorAll(ONE)) {
    if (!visible(el)) continue
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!(n.textContent ?? "").trim()) continue
      range.selectNodeContents(n)
      const boxes = [...range.getClientRects()].filter(
        (r) => r.width > 0.5 && r.height > 0.5,
      )
      if (lines(boxes).length > 1) {
        wraps.push(name(el))
        break
      }
    }
  }

  // ③ 같은 줄 세로 가운데
  /** @type {string[]} */
  const misaligned = []
  for (const box of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(box)
    if (!/flex$/.test(cs.display)) continue
    if (!cs.flexDirection.startsWith("row") || cs.alignItems !== "center")
      continue
    if (!visible(box)) continue
    const kids = [...box.children].filter((k) => {
      const ks = getComputedStyle(k)
      return (
        visible(k) &&
        ks.position !== "absolute" &&
        ks.position !== "fixed" &&
        (ks.alignSelf === "auto" || ks.alignSelf === "center")
      )
    })
    if (kids.length < 2) continue
    const rects = kids.map((k) => ({ k, r: k.getBoundingClientRect() }))
    for (const g of lines(rects.map((x) => x.r))) {
      const same = rects.filter(
        (x) => Math.min(g.bottom, x.r.bottom) - Math.max(g.top, x.r.top) > 1,
      )
      if (same.length < 2) continue
      const mids = same.map((x) => x.r.top + x.r.height / 2)
      const diff = Math.max(...mids) - Math.min(...mids)
      if (diff > 1) {
        misaligned.push(`${name(box)} ${diff.toFixed(1)}px`)
        break
      }
    }
  }

  // 같은 목적지
  /** @type {Map<string, string[]>} */
  const byHref = new Map()
  for (const a of document.querySelectorAll("a[href]")) {
    if (!visible(a)) continue
    const raw = a.getAttribute("href") ?? ""
    if (raw.startsWith("#")) continue
    const u = new URL(raw, location.href)
    if (u.origin !== location.origin) continue
    const key = `${u.pathname}${u.search}`
    const where = a.closest("nav")
      ? "nav"
      : a.closest("header")
        ? "header"
        : a.closest('[role="dialog"]')
          ? "dialog"
          : a.closest("main")
            ? "main"
            : "기타"
    const role = a.getAttribute("role")
    const shape = `${name(a)}${role ? ` role=${role}` : ""} @${where}`
    byHref.set(key, [...(byHref.get(key) ?? []), shape])
  }
  const targets = [...byHref]
    .filter(([, s]) => s.length > 1)
    .map(([href, shapes]) => ({ href, shapes }))
  return { wraps, misaligned, targets }
}
