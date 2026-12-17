"use client"

// 예제 페이지 · 루트 오류 화면 app/global-error.tsx — 루트 레이아웃까지 던지면 이 파일이 루트 레이아웃을 바꿔 그린다.
// 그래서 루트 레이아웃(docs/getting-started.md 섹션 5)의 <html> 속성 · 글꼴 · 전역 CSS · 테마(ThemeScript · ThemeConfigProvider)를 여기 다시 둔다 —
// Next 「global-error … do not include your global styles」. metadata를 낼 수 없어 <title>을 그린다.
// 링크 라우터(NextRouter)가 없어 「홈으로」는 네이티브 링크로 페이지를 새로 불러온다
import localFont from "next/font/local"
import "./globals.css"
import { useEffect } from "react"
import {
  ButtonLink,
  ErrorState,
  PlainFrame,
  ThemeConfigProvider,
  ThemeScript,
  useCopy,
} from "kriedombu-ui"

// 루트 레이아웃과 같은 값
const pretendard = localFont({
  src: "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  weight: "45 920",
  variable: "--kui-font-body",
})
const THEME = {
  storageKey: "sss-theme",
  colors: { light: "#ffffff", dark: "#12140f" },
}

export default function GlobalError({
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
    <html
      lang="ko"
      data-theme="light"
      data-density="compact"
      data-radius="up"
      className={`light ${pretendard.variable}`}
      suppressHydrationWarning
    >
      <head>
        <title>{copy["500"].title}</title>
        <ThemeScript config={THEME} />
      </head>
      <body>
        <ThemeConfigProvider config={THEME}>
          <PlainFrame>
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
        </ThemeConfigProvider>
      </body>
    </html>
  )
}
