import type { Metadata } from "next"
import type { ReactNode } from "react"
import localFont from "next/font/local"
import "./globals.css"
import { RADIUS, THEME } from "./theme-config"
import {
  LeaveGuard,
  ThemeConfigProvider,
  ThemeScript,
  Toaster,
} from "kriedombu-ui"
import { NextRouter, RouteAnnouncer } from "kriedombu-ui/next"
import { EarlyPress } from "./early-press"
import { RscLeaveGuard } from "./leave-guard"
import { COPY } from "./copy"

// 상수 이름이 글꼴 이름이 된다 — 렌더 검사가 pretendard를 찾는다
const pretendard = localFont({
  src: "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  weight: "45 920",
  variable: "--kui-font-body",
})

export const metadata: Metadata = { title: COPY.appName }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="ko"
      data-theme="light"
      data-density="compact"
      data-radius={RADIUS}
      className={`light ${pretendard.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript config={THEME} />
        <EarlyPress />
        <RscLeaveGuard />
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
