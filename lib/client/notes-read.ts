"use client"
// 알림 줄을 눌러 읽음 처리한 뒤 옆 메뉴 「알림 N」을 그 자리에서 줄인다 — router.refresh()를 부르지 않는다.
// 까닭(C5 · R-318): refresh는 라우터 캐시를 통째로 비워, 줄을 누르고 옮겨 간 뒤 뒤로 가면 알림 화면을 서버에서 다시 받는다.
// 받는 동안 짧은 화면(불러오는 중)에 WebKit의 스크롤 되살림이 먼저 적용되어 맨 위(0px)로 돌아왔다.
// 셸의 수는 서버 값이 바뀌면(다시 받기 · 새로고침) 그 값으로 돌아간다. 알림 화면의 읽음 표시는 뒤로 돌아온 뒤
// 셸의 BackForwardRefresh(kui 명세 103 — 캐시 화면을 먼저 그린 뒤 그 자리에서 다시 받음)가 맞춘다
import { useEffect, useEffectEvent, useState } from "react"

const EVENT = "sss:notes-read"

/** 읽음으로 바꾼 수를 셸에 알림 */
export function notesRead(n: number) {
  window.dispatchEvent(new CustomEvent<number>(EVENT, { detail: n }))
}

type Read = { base: number; n: number }
/** 읽음 n개를 더함 — 서버 값이 바뀌었으면 새 값에서 다시 셈 */
export const addRead = (r: Read, server: number, n: number): Read => ({
  base: server,
  n: (r.base === server ? r.n : 0) + n,
})
/** 보일 수 — 서버 값이 그대로면 읽은 만큼 뺌(0 아래로 안 감) · 바뀌었으면 서버 값 */
export const shownUnread = (r: Read, server: number) =>
  r.base === server ? Math.max(0, server - r.n) : server

/** 셸이 보일 안 읽은 수 — 서버 값에서 이 화면에서 읽은 수를 뺌(서버 값이 바뀌면 다시 서버 값) */
export function useUnread(server: number) {
  const [read, setRead] = useState<Read>({ base: server, n: 0 })
  const onRead = useEffectEvent((n: number) =>
    setRead((r) => addRead(r, server, n)),
  )
  useEffect(() => {
    const on = (e: Event) => onRead((e as CustomEvent<number>).detail)
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  return shownUnread(read, server)
}
