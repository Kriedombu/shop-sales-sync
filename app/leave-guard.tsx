// 문서를 떠나는 중에 끊긴 화면 받기(RSC)를 Next가 실패로 받지 않게 하는 인라인 스크립트 — 내용과 까닭은 lib/client/leave-guard.mjs(R-322)
import { LEAVE_GUARD } from "@/lib/client/leave-guard.mjs"

export function RscLeaveGuard() {
  return <script dangerouslySetInnerHTML={{ __html: LEAVE_GUARD }} />
}
