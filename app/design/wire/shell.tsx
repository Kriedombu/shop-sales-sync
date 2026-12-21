"use client"

// 와이어프레임 셸 — AdminFrame(왼쪽 메뉴 W2 8/8 · W6 3/4 · 맨 위 띠 W2 6/8 · W6 4/5).
// 메뉴는 판정 D-014 뒤 화면 아홉(SC-1 로그인 뺌). 계정 메뉴는 kriedombu-ui AdminFrame이 사이드바 아래에 둔다
// — 빈도(W2 맨 위 띠 오른쪽 6/8)와 다르다: docs/와이어프레임.md 「디자인 시스템이 정한 자리」
import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import {
  BarChart3,
  Bell,
  Bot,
  Cable,
  Gauge,
  Inbox,
  Landmark,
  ListChecks,
  ToggleLeft,
  Users,
  Wallet,
} from "lucide-react"
import { AdminFrame, type Crumb, type SideNavGroup } from "kriedombu-ui"
import { NextNavLocation } from "kriedombu-ui/next"

export const W = "/design/wire"

const NAV: SideNavGroup[] = [
  {
    items: [
      { href: W, label: "통합 매출", icon: <BarChart3 /> },
      // SC-8.1 알림함 — 머리말 종 자리가 없어 옆 메뉴 항목으로 근사(W8a · 판정 W8-1) · 안 읽은 수는 이름 글로
      { href: `${W}/alerts`, label: "알림 3", icon: <Inbox /> },
      // SC-10 에이전트 기록(뒤 순서 12 · W12c) — 시안 셸과 같은 자리
      { href: `${W}/agent`, label: "에이전트 기록", icon: <Bot /> },
      // SC-11 입금 대조(뒤 순서 13 · W13a — 따로 쪽 17/19 · 옆 메뉴 「입금 대조」)
      { href: `${W}/recon`, label: "입금 대조", icon: <Landmark /> },
    ],
  },
  {
    title: "수집",
    items: [
      { href: `${W}/collect`, label: "수집 로그", icon: <ListChecks /> },
      { href: `${W}/connections`, label: "연결", icon: <Cable /> },
      { href: `${W}/faults`, label: "사고 스위치", icon: <ToggleLeft /> },
      // SC-12 운영 지표(뒤 순서 14 · W14a — 메뉴의 따로 쪽 5/5 · 수집 묶음 안)
      { href: `${W}/metrics`, label: "운영 지표", icon: <Gauge /> },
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

/** 앱 껍데기 없는 쪽(초대 받기 W8l 12/12 · 모의 수신함 — 바깥 서비스 흉내) */
const BARE = [`${W}/invite`, `${W}/mock-inbox`]

function crumbsOf(pathname: string): Crumb[] {
  if (pathname.startsWith(`${W}/collect/job/events`))
    return [
      { label: "수집 로그", href: `${W}/collect` },
      { label: "작업 상세", href: `${W}/collect/job` },
      { label: "사건 줄" },
    ]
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
  if (pathname.startsWith(`${W}/connections/new/bank`))
    return [
      { label: "연결", href: `${W}/connections` },
      { label: "연결 추가", href: `${W}/connections/new` },
      { label: "은행 통장" },
    ]
  if (pathname.startsWith(`${W}/connections/bank`))
    return [
      { label: "연결", href: `${W}/connections` },
      { label: "모의은행 K · 고객사 전체" },
    ]
  if (pathname.startsWith(`${W}/connections/new`))
    return [{ label: "연결", href: `${W}/connections` }, { label: "연결 추가" }]
  if (pathname.startsWith(`${W}/connections/file`))
    return [
      { label: "연결", href: `${W}/connections` },
      { label: "오프라인 매장 · 브랜드 A1" },
    ]
  if (pathname.startsWith(`${W}/connections`)) return [{ label: "연결" }]
  if (pathname.startsWith(`${W}/agent`)) return [{ label: "에이전트 기록" }]
  if (pathname.startsWith(`${W}/faults`)) return [{ label: "사고 스위치" }]
  if (pathname.startsWith(`${W}/recon`)) return [{ label: "입금 대조" }]
  if (pathname.startsWith(`${W}/metrics`)) return [{ label: "운영 지표" }]
  if (pathname.startsWith(`${W}/notifications`))
    return [{ label: "알림 · 보고" }]
  if (pathname.startsWith(`${W}/alerts`)) return [{ label: "알림" }]
  if (pathname.startsWith(`${W}/costs`)) return [{ label: "비용 · 목표" }]
  if (pathname.startsWith(`${W}/members`)) return [{ label: "멤버 · 역할" }]
  return [{ label: "통합 매출" }]
}

export default function WireShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  if (BARE.some((p) => pathname.startsWith(p))) return <>{children}</>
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
