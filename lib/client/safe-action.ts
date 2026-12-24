// 화면이 서버 동작(Server Action)을 부르는 단 하나의 길 — app/(app)/client-actions.ts가 동작마다 이것으로 감싼다.
// 까닭(브라우저 점검 2026-12-23 · 재현 R-311): 서버 동작은 네트워크가 끊기면 응답 대신 promise가 거절된다.
// transition 안에서 거절을 받지 않으면 가장 가까운 오류 경계(app/error.tsx)가 화면 전체를 오류 화면으로 바꾸고,
// 확인 창의 onConfirm은 오류 없이 끝난 것으로 보여 창이 말없이 닫혔다(엔진 셋 모두). Next 공식 문서도 예상되는 실패는
// 던지지 말고 결과로 돌려 화면에 보이라고 한다(Error Handling).
// 세션 끝남(UNAUTHENTICATED)도 여기서 한 번에 알린다 — 화면마다 따로 처리해 멤버 초대 등은 일반 오류만 보였다(R-312).
// 감싸개는 훅이 아니라 router를 못 쓴다 → 이벤트를 내고, 셸(app/(app)/shell.tsx)의 useSessionEnded()가 로그인으로 보낸다
import { unstable_rethrow, useRouter } from "next/navigation"
import { useEffect } from "react"
import { SESSION_ENDED } from "./session-events"
import { COPY } from "@/app/copy"
import type { ActionResult } from "@/lib/auth/guard"

/** 셸에서 한 번 — 세션 끝남 이벤트를 받으면 로그인으로(돌아올 주소는 지금 화면: 경로 + 조건) */
export function useSessionEnded() {
  const router = useRouter()
  useEffect(() => {
    const go = () => {
      const next = `${window.location.pathname}${window.location.search}`
      router.push(`/login?next=${encodeURIComponent(next)}`)
    }
    window.addEventListener(SESSION_ENDED, go)
    return () => window.removeEventListener(SESSION_ENDED, go)
  }, [router])
}

/**
 * @param fn 서버 동작(lib/auth/guard.ts action()으로 만든 것)
 * @returns 같은 인자를 받고 거절 대신 결과를 돌려주는 함수 — 닿지 못하면 code NETWORK · 세션이 끝났으면 로그인으로 보냄
 */
export function safe<A extends unknown[], T>(
  fn: (...args: A) => Promise<ActionResult<T>>,
): (...args: A) => Promise<ActionResult<T>> {
  return async (...args: A) => {
    let r: ActionResult<T>
    try {
      r = await fn(...args)
    } catch (e) {
      unstable_rethrow(e) // Next 내부 신호(redirect · notFound)는 삼키지 않는다
      return {
        ok: false,
        code: "NETWORK",
        message: COPY.error.network,
        requestId: "",
      }
    }
    if (!r.ok && r.code === "UNAUTHENTICATED")
      window.dispatchEvent(new Event(SESSION_ENDED))
    return r
  }
}
