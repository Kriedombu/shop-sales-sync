// SC-8 알림 · 보고 설정(docs/spec/screens.md SC-8 · W8 시안 NotifySian) — 관리자만(조회자는 「관리자만 볼 수 있습니다」 · 서버도 거절 E26)
import { requireSession } from "@/lib/auth/guard"
import { notifySettings } from "@/lib/data/notifications"
import { NotifyView, type NotifyData } from "./notify-view"

export const dynamic = "force-dynamic"

export default async function NotifyPage() {
  const s = await requireSession("/settings/notify")
  let data: NotifyData = "forbidden"
  if (s.role === "admin")
    try {
      data = await notifySettings(s)
    } catch (e) {
      const code =
        (e as { code?: string; name?: string })?.code ??
        (e as { name?: string })?.name ??
        "unknown"
      console.error(`notify settings 읽기 실패 ${code}`)
      data = { error: true }
    }
  return <NotifyView data={data} />
}
