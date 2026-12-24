"use client"
// 같은 브라우저의 다른 탭에서 계정이 바뀌면 이 탭도 따라간다(팩토리 결함 꼴 계정-10 ② · 재현 R-337 · 이월 장부 C-037)
// 까닭: 세션 쿠키는 탭이 함께 쓴다. 탭 B에서 로그아웃 → 다른 고객사(체험 계정 demo-b)로 로그인하면, 고객사 A 화면을 연 채인 탭 A의
// 저장 · 「지금 수집」이 새 세션(고객사 B)으로 간다 — 브랜드 ID(b1 · b2)가 두 고객사에 같아 거절도 되지 않음.
// 방법: 셸이 그릴 때 이 탭의 세션 열쇠(고객사:담당자)를 같은 출처 BroadcastChannel로 알리고, 다른 열쇠를 받으면 이 탭을 새로 읽는다.
// 로그아웃은 빈 열쇠를 알려 남은 탭을 로그인으로 보낸다. 자기 탭이 보낸 것은 무시(탭 ID). BroadcastChannel이 없는 브라우저는 그대로(행동 때 거절 — R-312)
import { useEffect, useRef } from "react"
import { SESSION_ENDED } from "./session-events"

const CHANNEL = "sss-session"
type Msg = { tab: string; key: string | null }

/** 받은 알림에 이 탭이 할 일 — 순수 함수(시험) */
export function onSessionMsg(
  mine: { tab: string; key: string },
  msg: Msg,
): "none" | "reload" | "login" {
  if (msg.tab === mine.tab || msg.key === mine.key) return "none"
  return msg.key === null ? "login" : "reload"
}

/** @returns 로그아웃 직전에 부를 함수(남은 탭에 빈 열쇠를 알림) */
export function useSessionTabs(key: string) {
  const ch = useRef<BroadcastChannel | null>(null)
  const tab = useRef("")
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return
    tab.current = crypto.randomUUID()
    const c = new BroadcastChannel(CHANNEL)
    ch.current = c
    c.onmessage = (e: MessageEvent<Msg>) => {
      const act = onSessionMsg({ tab: tab.current, key }, e.data)
      if (act === "reload") window.location.reload()
      // 로그인으로 — 세션 끝남과 같은 길(useSessionEnded가 돌아올 주소를 붙여 보냄)
      if (act === "login") window.dispatchEvent(new Event(SESSION_ENDED))
    }
    c.postMessage({ tab: tab.current, key } satisfies Msg)
    return () => {
      c.close()
      ch.current = null
    }
  }, [key])
  return () =>
    ch.current?.postMessage({ tab: tab.current, key: null } satisfies Msg)
}
