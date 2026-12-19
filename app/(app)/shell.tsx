"use client"

// 어드민 셸(3-C에서 고른 배치 L2 A — 768에서 옆 메뉴 펼침이 기본). 메뉴: 통합 매출 · 수집(수집 로그 · 연결 · 사고 스위치) · 설정(비용 · 목표 · 멤버 · 역할)
// 알림은 화면을 만들 때 더한다(만들지 않은 화면 링크는 test/unit/internal-links.test.mjs가 막음)
// 머리말 사용자 메뉴: 담당자 · 「고객사 X · 지원자 개인 데모」 · 로그아웃(POST /api/session/logout — 이 세션만 없앰)
import { useRef, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import {
  BarChart3,
  Cable,
  ListChecks,
  Target,
  ToggleLeft,
  Users,
} from "lucide-react"
import { AdminFrame, type Crumb, type SideNavGroup } from "kriedombu-ui"
import { NextNavLocation } from "kriedombu-ui/next"
import { COPY } from "@/app/copy"

const S = COPY.screens
const NAV: SideNavGroup[] = [
  { items: [{ href: "/", label: S.sales.title, icon: <BarChart3 /> }] },
  {
    title: COPY.frame.navCollect,
    items: [
      { href: "/collect", label: S.collect.title, icon: <ListChecks /> },
      { href: "/connections", label: S.connections.title, icon: <Cable /> },
      { href: "/collect/faults", label: S.faults.title, icon: <ToggleLeft /> },
    ],
  },
  {
    title: COPY.frame.navSettings,
    items: [
      { href: "/settings/costs", label: S.costs.title, icon: <Target /> },
      { href: "/settings/members", label: S.members.title, icon: <Users /> },
    ],
  },
]

export function crumbsOf(pathname: string): Crumb[] {
  if (pathname.startsWith("/settings/costs")) return [{ label: S.costs.title }]
  if (pathname.startsWith("/settings/members"))
    return [{ label: S.members.title }]
  if (pathname.startsWith("/collect/faults")) return [{ label: S.faults.title }]
  if (pathname.startsWith("/connections"))
    return [{ label: S.connections.title }]
  if (pathname.startsWith("/collect/jobs/")) {
    // 수집 로그 › 작업 상세(서랍 — ?job=) › 사건 줄(와이어프레임 SC-4.1 1번)
    const id = pathname.slice("/collect/jobs/".length).split("/")[0]
    return [
      { label: S.collect.title, href: "/collect" },
      { label: S.job.title, href: `/collect?job=${encodeURIComponent(id)}` },
      { label: S.events.title },
    ]
  }
  if (pathname.startsWith("/collect")) return [{ label: S.collect.title }]
  return [{ label: S.sales.title }]
}

export default function AppShell({
  operatorName,
  tenantLabel,
  children,
}: {
  operatorName: string
  tenantLabel: string
  children: ReactNode
}) {
  const pathname = usePathname()
  const logout = useRef<HTMLFormElement>(null)
  return (
    <NextNavLocation>
      <AdminFrame
        brand={{ name: COPY.appName }}
        nav={NAV}
        user={{
          name: operatorName,
          description: tenantLabel,
          items: [
            [
              {
                label: COPY.home.logout,
                onPress: () => logout.current?.requestSubmit(),
              },
            ],
          ],
        }}
        crumbs={crumbsOf(pathname)}
      >
        {children}
      </AdminFrame>
      <form ref={logout} action="/api/session/logout" method="post" hidden />
    </NextNavLocation>
  )
}
