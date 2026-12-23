// 문서를 떠나는 중에 끊긴 화면 받기(RSC)를 Next가 「실패」로 받지 않게 한다. 루트 레이아웃 <head>의 인라인 스크립트로
// JS 조각보다 먼저 돈다(app/leave-guard.tsx).
// 까닭(R-322): Firefox · WebKit은 사람이 주소창 · 책갈피로 문서 이동을 **시작할 때** 진행 중인 요청을 끊는다(pagehide보다 앞섬).
// Next 16.5 router(router-reducer/fetch-server-response.js)는 RSC 요청이 실패하면 사유를 가리지 않고 그 주소로 문서째
// 이동하고(「Failed to fetch RSC payload … Falling back to browser navigation」), 떠나는 중인지는 pagehide 깃발로만 알아
// 로그만 끈다 — 그래서 옛 문서가 일으킨 이동이 사람의 이동을 덮어 앞 화면으로 끌려간다. 본문을 받던 중 끊기면
// 「Error in input stream」(Firefox)이 오류 경계까지 간다. Chromium은 끊기 전에 pagehide가 와 둘 다 없다.
// 하는 일:
//  - beforeunload(문서 이동 직전 — 요청이 끊기기 전)부터 10초를 「떠나는 중」으로 본다 · pageshow(뒤로 가기로 돌아옴)에 풂
//  - 누가 beforeunload를 막았으면(kui LeaveGuard — 바뀐 폼에서 「떠나시겠습니까」) 떠나는 중으로 보지 않는다 — 「머물기」를
//    고르면 그대로 남으므로 Next의 원래 처리를 둔다. 실패를 받는 때 읽으므로 모든 듣는 이가 끝난 뒤의 값이다
//  - 화면 받기(헤더 rsc · 미리 받기 next-router-prefetch 뺌)가 떠나는 중에 실패하면 거절하지 않고 끝나지 않게 둔다
//    — 응답 전 실패 · 본문 도중 실패 둘 다. 떠나는 중이 아니면 실패를 그대로 넘긴다(오프라인 · 서버 오류 처리는 그대로)
//  - 본문을 감싼 응답은 Next가 읽는 url · redirected · status · headers를 그대로 지닌다
// 끄기: window.__sssLeave가 이미 있으면 돌지 않음(점검의 위반 주입 BC_INJECT=no-leave)
export const LEAVE_GUARD = `(function () {
  if (window.__sssLeave) return
  var at = 0
  var ev = null
  window.__sssLeave = function () { return at > 0 && Date.now() - at < 10000 && !(ev && ev.defaultPrevented) }
  window.addEventListener("beforeunload", function (e) { at = Date.now(); ev = e })
  window.addEventListener("pageshow", function () { at = 0; ev = null })
  var leaving = window.__sssLeave
  var hang = function () { return new Promise(function () {}) }
  var raw = window.fetch
  if (typeof raw !== "function") return
  function head(init, k) {
    var h = init && init.headers
    if (!h) return null
    if (typeof h.get === "function") return h.get(k)
    return h[k] != null ? h[k] : null
  }
  window.fetch = function (input, init) {
    var p = raw.apply(this, arguments)
    if (head(init, "rsc") == null || head(init, "next-router-prefetch") != null) return p
    return p.then(
      function (res) {
        if (!res.body) return res
        var reader = res.body.getReader()
        var body = new ReadableStream({
          pull: function (c) {
            return reader.read().then(
              function (r) { if (r.done) c.close(); else c.enqueue(r.value) },
              function (e) { if (leaving()) return hang(); c.error(e) }
            )
          },
          cancel: function (why) { return reader.cancel(why) }
        })
        var out = new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers })
        Object.defineProperty(out, "url", { value: res.url })
        Object.defineProperty(out, "redirected", { value: res.redirected })
        return out
      },
      function (e) { if (leaving()) return hang(); throw e }
    )
  }
})()`
