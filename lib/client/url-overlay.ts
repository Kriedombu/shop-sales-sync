// 주소에 남긴 창 · 서랍(?job= · ?run= · ?case= · ?step=auth)을 닫을 때 — 주소가 아직 그 창을 가리킬 때만 주소를 바꾼다.
// kui 오버레이는 뒤로 가기로 주소가 바뀌면 스스로 닫으며 onOpenChange(false)를 부른다(kui overlay/use-overlay popstate).
// 그때 닫기가 늘 push · replace하면 떠난 화면으로 되돌아가거나(알림 → 작업 서랍 → 뒤로가 수집 로그로 튐 · C5 R-317)
// 같은 주소가 한 번 더 쌓여 앞으로 기록이 사라진다. 검사: test/unit/url-overlay.test.mjs
// 서랍을 여는 이동(transition)이 아직 끝나지 않았으면 주소에는 아직 열쇠가 없다 — 부르는 쪽이 그때도 닫기 이동을 한다
// (`opening || overlayInUrl(...)` — 안 하면 늦게 끝난 열기가 서랍을 다시 띄움 · R-320)

/** 지금 주소가 path 화면이고 key(값을 주면 그 값)가 아직 남아 있나 — 아니면 닫기는 주소를 건드리지 않는다 */
export function overlayInUrl(path: string, key: string, value?: string) {
  if (typeof window === "undefined") return false
  if (window.location.pathname !== path) return false
  const v = new URLSearchParams(window.location.search).get(key)
  return value === undefined ? v !== null : v === value
}
