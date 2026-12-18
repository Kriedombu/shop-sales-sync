// 로그인 확인을 loading.tsx 경계 **바깥**에서 한다. 같은 폴더의 loading은 page를 Suspense로 감싸 응답을
// 200으로 먼저 흘려보내므로, page 안의 requireSession이 넘기면 307이 아니라 200 + 스트림 안 넘김이 된다
// (Next 문서 loading.js · streaming: 「스트리밍이 시작되면 상태 코드는 바뀌지 않는다 · notFound/redirect는
// Suspense 경계와 멈출 수 있는 await 앞에 둔다」). 로그아웃한 옛 쿠키로 /collect를 열면 200이던 결함(2026-12-19)
// · loading.tsx가 있는 보호 화면은 이 꼴을 지킨다(test/unit/client-boundary.test.mjs가 본다)
import type { ReactNode } from "react"
import { requireSession } from "@/lib/auth/guard"

export default async function CollectLayout({
  children,
}: {
  children: ReactNode
}) {
  await requireSession("/collect")
  return children
}
