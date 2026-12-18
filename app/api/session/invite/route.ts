// POST /api/session/invite — 초대 링크로 들어오기(docs/spec/api.md · E27)
// 본문 token=<고객사>.<토큰>. 쓸 수 없는 토큰은 400 INVALID(멤버 · 세션 0건)
import { cookies } from "next/headers"
import { acceptInvite } from "@/lib/auth/invite"
import {
  originAllowed,
  revokeSession,
  SESSION_COOKIE,
  sessionCookie,
} from "@/lib/auth/session-core"

export async function POST(req: Request) {
  if (!originAllowed(req.headers))
    return Response.json({ code: "ORIGIN_REJECTED" }, { status: 403 })
  const form = await req.formData().catch(() => null)
  const token = form?.get("token")
  const r = await acceptInvite(typeof token === "string" ? token : undefined)
  if (!r) return Response.json({ code: "INVALID" }, { status: 400 })
  // 이 브라우저가 쥐고 있던 세션은 없앤다(세션 고정 막기 — 로그인과 같음)
  await revokeSession((await cookies()).get(SESSION_COOKIE)?.value)
  return new Response(null, {
    status: 303,
    headers: { Location: "/", "Set-Cookie": sessionCookie(r.value) },
  })
}
