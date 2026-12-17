// POST /api/session/logout — 이 세션만 없앤다(체험 계정은 여럿이 쓴다)
import { cookies } from "next/headers"
import {
  clearedSessionCookie,
  originAllowed,
  revokeSession,
  SESSION_COOKIE,
} from "@/lib/auth/session-core"

export async function POST(req: Request) {
  if (!originAllowed(req.headers))
    return Response.json({ code: "ORIGIN_REJECTED" }, { status: 403 })
  await revokeSession((await cookies()).get(SESSION_COOKIE)?.value)
  return new Response(null, {
    status: 303,
    headers: { Location: "/login", "Set-Cookie": clearedSessionCookie() },
  })
}
