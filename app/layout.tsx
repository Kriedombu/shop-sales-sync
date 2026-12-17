import type { Metadata } from "next"
import type { ReactNode } from "react"
import localFont from "next/font/local"
import "./globals.css"
import {
  LeaveGuard,
  ThemeConfigProvider,
  ThemeScript,
  Toaster,
} from "kriedombu-ui"
import { NextRouter, RouteAnnouncer } from "kriedombu-ui/next"

// 상수 이름이 글꼴 이름이 된다 — 렌더 검사가 pretendard를 찾는다
const pretendard = localFont({
  src: "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  weight: "45 920",
  variable: "--kui-font-body",
})
// global-error.tsx와 같은 값
const THEME = {
  storageKey: "sss-theme",
  colors: { light: "#ffffff", dark: "#12140f" },
}

export const metadata: Metadata = { title: "매출 · 광고비 통합" }

export default function RootLayout({ children }: { children: ReactNode }) {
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
        <ThemeScript config={THEME} />
      </head>
      <body>
        <NextRouter>
          <ThemeConfigProvider config={THEME}>
            {children}
            <RouteAnnouncer />
            <Toaster />
            <LeaveGuard />
          </ThemeConfigProvider>
        </NextRouter>
      </body>
    </html>
  )
}
