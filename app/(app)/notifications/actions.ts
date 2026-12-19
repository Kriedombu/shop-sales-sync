"use server"
// SC-8.1 알림함의 Server Actions — 읽음 표시는 조회자도(내 표시만 · 고객사 데이터를 바꾸지 않음 · docs/spec/api.md readNotifications)
import { action } from "@/lib/auth/guard"
import { readNotifications } from "@/lib/notify/settings"
import { result } from "../ops-result"

/** { ids } — 누른 알림 · { all: true } — 모두 읽음 */
export const markRead = action(
  async (s, requestId, input: unknown) =>
    result(await readNotifications(s, input), requestId),
  { viewer: true },
)
