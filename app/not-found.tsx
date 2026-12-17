// 예제 페이지 · 없는 주소 app/not-found.tsx — 셸 없는 템플릿 + 안내 전체 페이지(ErrorState page 404 — 제목 · 설명은 패키지 글).
// 들어오면 제목에 포커스(focusTitle — 안내 전체 페이지 규칙). 직접 그리지 않는다(규칙 「없는 화면 · 권한 없음 · 조회 실패는 ErrorState」)
import type { Metadata } from "next"
import { ButtonLink, ErrorState, PlainFrame } from "kriedombu-ui"

export const metadata: Metadata = { title: "페이지를 찾을 수 없습니다" }

export default function NotFound() {
  return (
    <PlainFrame>
      <ErrorState
        variant="page"
        code={404}
        focusTitle
        actions={<ButtonLink href="/">홈으로</ButtonLink>}
      />
    </PlainFrame>
  )
}
