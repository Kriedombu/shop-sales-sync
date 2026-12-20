// 견본 주소 ↔ 실제 화면 주소 — 견본 셸(shell.tsx)이 실제 셸의 메뉴(navOf) · 경로 글(crumbsOf)을 그대로 쓰게 한다.
// 견본 셸이 메뉴 · 경로 글을 따로 베껴 두었다가 실제 셸과 어긋났다(2026-12-20: 사고 스위치가 /collect/faults로 옮겨 간 뒤에도
// 견본 메뉴는 옛 배치 견본 /layout-preview/faults를 가리켜 SC-5 견본에서 「수집 로그」가 골리고 경로 글도 「수집 로그」 · 메뉴 순서 ·
// 연결 하위 쪽 경로 글도 달랐음) → 견본은 주소만 바꿔 넘긴다. test/unit/preview-shell.test.mjs가 모든 견본 주소가 실제 화면 주소로
// 바뀌는지 · 견본 셸이 제 메뉴 · 경로 글을 두지 않는지 막는다
export const PREVIEW_BASE = "/layout-preview"

/** 견본 주소 → 그 견본이 보여 주는 실제 화면 주소 */
export function realPathOf(pathname: string): string {
  const p = pathname.startsWith(PREVIEW_BASE)
    ? pathname.slice(PREVIEW_BASE.length) || "/"
    : pathname
  if (p === "/sales") return "/"
  // 배치 견본(3-C · 8-A의 곳 × 사고 표와 비교안 B)도 SC-5
  if (p === "/faults" || p.startsWith("/faults/")) return "/collect/faults"
  // 수집 로그의 부분 견본(확인 필요 · 실행 목록 · 작업 상세 서랍)
  if (p === "/collect/checks" || p === "/collect/runs") return "/collect"
  // 사건 줄 견본 — 실제는 /collect/jobs/<작업 ID>
  if (p === "/collect/events") return "/collect/jobs/sample"
  // 연결 상세 견본은 /connections/detail · 그 아래 쪽 견본은 /connections/<쪽>
  const sub = /^\/connections\/(manual|upload|reconnect)$/.exec(p)
  if (sub) return `/connections/detail/${sub[1]}`
  return p
}

/** 실제 주소(메뉴 · 경로 글 링크) → 견본 주소 */
export function previewHref(href: string): string {
  return href === "/" ? PREVIEW_BASE : `${PREVIEW_BASE}${href}`
}
