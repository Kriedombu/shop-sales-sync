"use client"
// 뒤로 · 앞으로로 돌아온 화면의 스크롤을 그린 뒤에 다시 맞춘다 — 앱 임시(kui ScrollTop 몫 · 협업 요청 K-23).
// 까닭(C5 · R-318): App Router는 스크롤 되살림을 브라우저에 맡긴다(history.scrollRestoration을 건드리지 않음). 앞 화면이
// 라우터 캐시에 있으면 같은 일 안에서 그려져 브라우저가 맞추지만, router.refresh()(수집 중 3초 폴링 · 읽음 처리) 뒤에는 캐시가 비어
// 서버에서 받아 그리는 동안 WebKit이 짧은 화면(불러오는 중)에 되살림을 먼저 적용해 맨 위(0px)로 돌아왔다.
// 방법(업계 next-scroll-restorer와 같은 저장 — 기록 항목마다 history.state에): 스크롤할 때 지금 항목에 위치를 남기고(Next의 상태는
// 그대로 펼쳐 둠 — __NA가 있으면 Next의 기록 가로채기가 그대로 통과), popstate로 온 항목에 남긴 위치가 있으면 화면이 그만큼 길어질
// 때까지 최대 3초 다시 맞춘다. 사람이 스크롤 · 터치 · 키를 쓰면 바로 멈춘다(사람의 뜻이 앞섬)
import { useEffect } from "react"

const KEY = "sssScrollY"
/** 그린 뒤 다시 맞추는 가장 긴 시간 */
const MAX_MS = 3000
/** 이만큼 가까우면 맞은 것 */
const NEAR = 4

/** 지금 위치가 남긴 위치와 다르고, 화면이 그 위치까지 내려갈 만큼 길면 맞춤 — 맞으면 true(그만) */
export function restoreStep(
  want: number,
  now: { y: number; height: number; viewport: number },
) {
  if (Math.abs(now.y - want) <= NEAR) return { done: true, to: null }
  const max = Math.max(0, now.height - now.viewport)
  if (max + NEAR < want) return { done: false, to: null }
  return { done: false, to: want }
}

export function BackScroll() {
  useEffect(() => {
    let saveTimer = 0
    const write = () => {
      window.clearTimeout(saveTimer)
      const st = (history.state ?? {}) as Record<string, unknown>
      if (st[KEY] === Math.round(scrollY)) return
      history.replaceState({ ...st, [KEY]: Math.round(scrollY) }, "")
    }
    const save = () => {
      window.clearTimeout(saveTimer)
      saveTimer = window.setTimeout(write, 150)
    }
    // 누르기 · 키 직전에 바로 남김 — 스크롤 직후 링크를 누르면 150ms 기다림 안에 항목이 바뀐다
    const flush = () => saveTimer && write()
    let stop = () => {}
    const onPop = (e: PopStateEvent) => {
      stop()
      window.clearTimeout(saveTimer)
      const want = (e.state as Record<string, unknown> | null)?.[KEY]
      if (typeof want !== "number" || want <= 0) return
      const t0 = performance.now()
      let raf = 0
      let hits = 0
      const quit = () => {
        cancelAnimationFrame(raf)
        for (const k of ["wheel", "touchstart", "keydown", "pointerdown"])
          removeEventListener(k, quit, true)
        stop = () => {}
      }
      stop = quit
      for (const k of ["wheel", "touchstart", "keydown", "pointerdown"])
        addEventListener(k, quit, true)
      const tick = () => {
        const r = restoreStep(want, {
          y: scrollY,
          height: document.documentElement.scrollHeight,
          viewport: innerHeight,
        })
        if (r.to !== null) window.scrollTo({ top: r.to, behavior: "instant" })
        // 맞은 뒤에도 몇 번 더 본다 — 늦게 그려진 내용이 다시 위로 밀 수 있다
        hits = r.done ? hits + 1 : 0
        if (hits >= 10 || performance.now() - t0 > MAX_MS) return quit()
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
    addEventListener("scroll", save, { passive: true })
    addEventListener("pointerdown", flush, true)
    addEventListener("keydown", flush, true)
    addEventListener("popstate", onPop)
    return () => {
      stop()
      window.clearTimeout(saveTimer)
      removeEventListener("scroll", save)
      removeEventListener("pointerdown", flush, true)
      removeEventListener("keydown", flush, true)
      removeEventListener("popstate", onPop)
    }
  }, [])
  return null
}
