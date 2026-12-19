"use server"
// SC-8 알림 · 보고 설정의 Server Actions — 관리자만(E26). 모의 수신함은 모의 서버 관리 주소로 만든다(앱은 HTTP로만 — M15)
import { COPY } from "@/app/copy"
import { action } from "@/lib/auth/guard"
import { createMockInbox, saveNotifySettings } from "@/lib/notify/settings"
import { result } from "../../ops-result"

/** 규칙 다섯 · 웹훅을 한꺼번에(바뀐 것만 기록) */
export const saveNotify = action(async (s, requestId, input: unknown) =>
  result(await saveNotifySettings(s, requestId, input), requestId),
)

/** 모의 수신함 만들기 → 그 주소로 웹훅을 켬. 모의 서버에 닿지 못하면 CONFLICT mock_unreachable */
export const makeInbox = action(async (s, requestId) => {
  try {
    return result(await createMockInbox(s, requestId), requestId)
  } catch (e) {
    const code =
      (e as { code?: string; name?: string })?.code ??
      (e as { name?: string })?.name ??
      "unknown"
    console.error(`mock inbox 만들기 실패 ${code}`)
    return {
      ok: false as const,
      code: "CONFLICT" as const,
      reason: "mock_unreachable",
      message: COPY.screens.notify.to.makeErrorHelp,
      requestId,
    }
  }
})
