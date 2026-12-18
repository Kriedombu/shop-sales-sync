"use client"

// 와이어프레임 셸 — AdminFrame(왼쪽 메뉴 W2 8/8 · W6 3/4 · 맨 위 띠 W2 6/8 · W6 4/5).
// 메뉴는 판정 D-014 뒤 화면 아홉(SC-1 로그인 뺌). 계정 메뉴는 kriedombu-ui AdminFrame이 사이드바 아래에 둔다
// — 빈도(W2 맨 위 띠 오른쪽 6/8)와 다르다: docs/와이어프레임.md 「디자인 시스템이 정한 자리」
import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import {
  BarChart3,
  Bell,
  Cable,
  ListChecks,
  ToggleLeft,
  Users,
  Wallet,
} from "lucide-react"
import { AdminFrame, type Crumb, type SideNavGroup } from "kriedombu-ui"
import { NextNavLocation } from "kriedombu-ui/next"

export const W = "/design/wire"

const NAV: SideNavGroup[] = [
  { items: [{ href: W, label: "통합 매출", icon: <BarChart3 /> }] },
  {
    title: "수집",
    items: [
      { href: `${W}/collect`, label: "수집 로그", icon: <ListChecks /> },
      { href: `${W}/connections`, label: "연결", icon: <Cable /> },
      { href: `${W}/faults`, label: "사고 스위치", icon: <ToggleLeft /> },
    ],
  },
  {
    title: "설정",
    items: [
      { href: `${W}/costs`, label: "비용 · 목표", icon: <Wallet /> },
      { href: `${W}/notifications`, label: "알림 · 보고", icon: <Bell /> },
      { href: `${W}/members`, label: "멤버 · 역할", icon: <Users /> },
    ],
  },
]

function crumbsOf(pathname: string): Crumb[] {
  if (pathname.startsWith(`${W}/collect/job`))
    return [
      { label: "수집 로그", href: `${W}/collect` },
      { label: "작업 상세" },
    ]
  if (pathname.startsWith(`${W}/collect`)) return [{ label: "수집 로그" }]
  if (pathname.startsWith(`${W}/connections/detail`))
    return [
      { label: "연결", href: `${W}/connections` },
      { label: "모의몰 P · 브랜드 A1" },
    ]
  if (pathname.startsWith(`${W}/connections`)) return [{ label: "연결" }]
  if (pathname.startsWith(`${W}/costs`)) return [{ label: "비용 · 목표" }]
  if (pathname.startsWith(`${W}/members`)) return [{ label: "멤버 · 역할" }]
  return [{ label: "통합 매출" }]
}

export default function WireShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  return (
    <NextNavLocation>
      <AdminFrame
        brand={{ name: "와이어프레임" }}
        nav={NAV}
        user={{ name: "계정 메뉴", description: "역할 · 고객사 · 로그아웃" }}
        crumbs={crumbsOf(pathname)}
      >
        {children}
      </AdminFrame>
    </NextNavLocation>
  )
}
