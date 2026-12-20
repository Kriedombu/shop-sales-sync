// Next 16 proxy(옛 middleware) — 화면 요청마다 요청 경로(경로 + 검색)를 머리글로 넘긴다(lib/auth/request-path.ts).
// 브라우저가 같은 이름의 머리글을 보내도 여기서 덮어쓴다 · 값은 requireSession이 safeNextPath로 앱 안 경로만 쓴다
import { NextResponse, type NextRequest } from "next/server"
import { REQUEST_PATH_HEADER } from "@/lib/auth/request-path"

export function proxy(req: NextRequest) {
  // 클라이언트 이동(RSC 요청)의 캐시 칸 _rsc는 화면 주소가 아니다
  const url = req.nextUrl.clone()
  url.searchParams.delete("_rsc")
  const headers = new Headers(req.headers)
  headers.set(REQUEST_PATH_HEADER, url.pathname + url.search)
  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: ["/((?!_next/|api/|mock/|favicon.ico).*)"],
}
