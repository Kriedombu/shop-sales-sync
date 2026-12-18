// 모의 채널 · 매체 서버(README N1 — 같은 앱의 /mock/*). 우리 수집기는 MOCK_BASE_URL로 HTTP를 거쳐 부른다.
// 바깥 API의 흉내라서 우리 앱의 Origin 필수 규칙(D-011)을 걸지 않고, 곳마다 자기 인증으로 막는다
import { handleMock } from "@/lib/mock/router.mjs"

export const dynamic = "force-dynamic"

async function handle(req: Request, ctx: RouteContext<"/mock/[...path]">) {
  const { path } = await ctx.params
  return handleMock(req, path)
}

export const GET = handle
export const POST = handle
