"use client"

// 예제 페이지 · 오류 화면 app/error.tsx — 그리다 던진 오류를 루트 세그먼트에서 받는다. 루트 레이아웃(테마 · 라우터 · 토스트)은
// 그대로 두고 그 아래(셸 · 페이지)를 셸 없는 템플릿 + 안내 전체 페이지(ErrorState page 500)으로 바꾼다. 오류 글 · 스택 · digest는 보이지 않는다.
// 다시 시도 = Next retry(세그먼트를 다시 받아 그림) · 그려지면 제목에 포커스(focusTitle — 누른 버튼이 사라져 포커스가 body로 떨어짐) ·
// error.tsx는 metadata를 낼 수 없어 React <title>로 문서 제목을 바꾼다. 오류 기록은 앱 담당 — useEffect에서 앱의 기록 도구로
// 패널 하나만 실패해도 되는 위치(대시보드의 차트 패널)는 Next catchError + ErrorState variant="block"으로 그 패널만 감싼다(docs/getting-started.md)
import { useEffect } from "react"
import { ButtonLink, ErrorState, PlainFrame, useCopy } from "kriedombu-ui"

export default function Error({
  error,
  retry,
}: {
  error: unknown
  retry: () => void
}) {
  const copy = useCopy().errorState
  useEffect(() => {
    // 앱의 오류 기록 도구로 바꾼다
    console.error(error)
  }, [error])
  return (
    <PlainFrame>
      <title>{copy["500"].title}</title>
      <ErrorState
        variant="page"
        code={500}
        focusTitle
        onRetry={retry}
        actions={
          <ButtonLink href="/" variant="outline">
            {copy.home}
          </ButtonLink>
        }
      />
    </PlainFrame>
  )
}
