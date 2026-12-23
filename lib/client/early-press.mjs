// React가 실리기 전의 누름을 붙잡아 두었다가 그 요소가 수화된 뒤 다시 누른다(이벤트 재생 — Angular withEventReplay ·
// Google JSAction과 같은 꼴). 루트 레이아웃 <head>의 인라인 스크립트로 JS 조각보다 먼저 돈다(app/early-press.tsx).
// 까닭(C7 · R-319): 단추는 폼이 아니라 onPress라 React가 문서에 이벤트를 걸기 전의 누름은 버려졌다(「지금 수집」 무반응 —
// 엔진 셋). React는 건 뒤의 누름만 수화 뒤 재생하고, React 19 폼 재생은 함수 action 폼만 받는다.
// 지키는 것:
//  - React가 이미 들으면 손대지 않음(React가 스스로 재생 — 두 번 누르지 않게)
//  - 브라우저가 JS 없이 처리하는 것은 그대로: 링크 · 문자열 action 폼의 제출 단추(로그인 · 초대로 들어오기)
//  - 막힌 단추(disabled · aria-disabled)는 붙잡지 않음
//  - 차례대로 다시 누름 · 20초 지나도 수화되지 않거나 화면에서 빠진 요소는 버림
//  - 입력 칸 Enter(암묵 제출)는 브라우저가 기본 단추에 click을 일으키므로 같은 길
// 끄기: window.__sssEarly가 이미 있으면 돌지 않음(점검의 위반 주입 BC_INJECT=no-early)
export const EARLY_PRESS = `(function () {
  if (window.__sssEarly) return
  var q = []
  window.__sssEarly = q
  var SEL = 'button,[role="button"],[role="switch"],[role="tab"],[role="checkbox"],[role="radio"],[role="menuitem"],input[type="checkbox"],input[type="radio"],summary'
  function has(o, p) {
    var ks = Object.keys(o)
    for (var i = 0; i < ks.length; i++) if (ks[i].indexOf(p) === 0) return true
    return false
  }
  function listening() { return has(document, "_reactListening") }
  function hydrated(el) { return has(el, "__reactProps$") }
  function native(el) {
    if (el.closest("a[href]")) return true
    if (el.tagName === "BUTTON" && el.type === "submit" && el.form) {
      var a = el.getAttribute("formaction") || el.form.getAttribute("action")
      if (a && a.indexOf("javascript:") !== 0) return true
    }
    return false
  }
  var timer = 0
  function drain() {
    timer = 0
    while (q.length) {
      var it = q[0]
      if (!it.el.isConnected || Date.now() - it.at > 20000) { q.shift(); continue }
      if (!(listening() && hydrated(it.el))) break
      q.shift()
      it.el.click()
    }
    if (q.length) timer = setTimeout(drain, 50)
  }
  document.addEventListener("click", function (e) {
    if (listening()) return
    var t = e.target
    var el = t && t.closest ? t.closest(SEL) : null
    if (!el || native(el)) return
    if (el.disabled || el.getAttribute("aria-disabled") === "true") return
    e.preventDefault()
    e.stopImmediatePropagation()
    q.push({ el: el, at: Date.now() })
    if (!timer) timer = setTimeout(drain, 50)
  }, true)
})()`
