// POST /api/session — 데모 계정으로 로그인(docs/spec/api.md 「로그인 · 로그아웃」)
// 고객사는 데모 계정 표로만 정한다. 본문의 다른 칸(tenant 등)은 읽지 않는다
import { cookies } from "next/headers"
import { DEMO_ACCOUNTS } from "@/lib/db/seed.mjs"
import {
  createSession,
  isKnownTenant,
  originAllowed,
  revokeSession,
  safeNextPath,
  SESSION_COOKIE,
  sessionCookie,
} from "@/lib/auth/session-core"

export async function POST(req: Request) {
  if (!originAllowed(req.headers))
    return Response.json({ code: "ORIGIN_REJECTED" }, { status: 403 })
  const form = await req.formData().catch(() => null)
  const account = form?.get("account")
  const acc =
    typeof account === "string" && Object.hasOwn(DEMO_ACCOUNTS, account)
      ? DEMO_ACCOUNTS[account as keyof typeof DEMO_ACCOUNTS]
      : undefined
  if (!acc || !isKnownTenant(acc.tenant))
    return Response.json({ code: "INVALID" }, { status: 400 })
  // 이 브라우저가 쥐고 있던 세션은 없애고 새 토큰을 준다(세션 고정 막기)
  await revokeSession((await cookies()).get(SESSION_COOKIE)?.value)
  const { value } = await createSession(acc.tenant, acc.operatorId)
  return new Response(null, {
    status: 303,
    headers: {
      Location: safeNextPath(form?.get("next")),
      "Set-Cookie": sessionCookie(value),
    },
  })
}
