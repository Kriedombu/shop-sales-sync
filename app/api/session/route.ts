// POST /api/session — 데모 계정으로 로그인(docs/spec/api.md 「로그인 · 로그아웃」)
// 고객사는 데모 계정 표로만 정한다. 본문의 다른 칸(tenant 등)은 읽지 않는다
// 화면 폼(formNavigation)에서 온 거절 · 실패는 /login?error=1로 돌려보내 「로그인하지 못했습니다」(상태 명세 SC-1 오류)
import { cookies } from "next/headers"
import { DEMO_ACCOUNTS } from "@/lib/db/seed.mjs"
import {
  createSession,
  formNavigation,
  isKnownTenant,
  originAllowed,
  revokeSession,
  safeNextPath,
  seeOther,
  SESSION_COOKIE,
  sessionCookie,
} from "@/lib/auth/session-core"

const failedLogin = (next: unknown) =>
  seeOther(`/login?error=1&next=${encodeURIComponent(safeNextPath(next))}`)

export async function POST(req: Request) {
  if (!originAllowed(req.headers))
    return Response.json({ code: "ORIGIN_REJECTED" }, { status: 403 })
  const form = await req.formData().catch(() => null)
  const account = form?.get("account")
  const acc =
    typeof account === "string" && Object.hasOwn(DEMO_ACCOUNTS, account)
      ? DEMO_ACCOUNTS[account as keyof typeof DEMO_ACCOUNTS]
      : undefined
  const nav = formNavigation(req.headers)
  if (!acc || !isKnownTenant(acc.tenant))
    return nav
      ? failedLogin(form?.get("next"))
      : Response.json({ code: "INVALID" }, { status: 400 })
  let value: string
  try {
    // 이 브라우저가 쥐고 있던 세션은 없애고 새 토큰을 준다(세션 고정 막기)
    await revokeSession((await cookies()).get(SESSION_COOKIE)?.value)
    value = (await createSession(acc.tenant, acc.operatorId)).value
  } catch (e) {
    // DB에 닿지 못함 등 — 화면 폼이면 로그인 화면의 오류 글로, 아니면 그대로 500
    if (nav) return failedLogin(form?.get("next"))
    throw e
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: safeNextPath(form?.get("next")),
      "Set-Cookie": sessionCookie(value),
    },
  })
}
