"use client"

// 배치 견본의 셸 — AdminFrame(어드민 셸). 메뉴: 통합 매출 · 알림 · 수집 로그 · 사고 스위치 · 연결 · 설정
// 모의 수신함 견본은 앱 셸 밖(실제 화면처럼 — 틀 없이 children만)
// 켜진 사고 스위치가 있으면 모든 화면 위에 띠(screens.md 상태 명세 「성공 + 경고」 SC-5 칸)
import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import {
  BarChart3,
  Bell,
  Cable,
  Inbox,
  ListChecks,
  Target,
  ToggleLeft,
  Users,
} from "lucide-react"
import { AdminFrame, Banner, type Crumb, type SideNavGroup } from "kriedombu-ui"
import { NextNavLocation } from "kriedombu-ui/next"
import { COPY } from "@/app/copy"

const BASE = "/layout-preview"
const NAV: SideNavGroup[] = [
  {
    items: [
      { href: BASE, label: "통합 매출", icon: <BarChart3 /> },
      {
        href: `${BASE}/notifications`,
        label: COPY.screens.notes.nav("2"),
        icon: <Inbox />,
      },
    ],
  },
  {
    title: "수집",
    items: [
      { href: `${BASE}/collect`, label: "수집 로그", icon: <ListChecks /> },
      { href: `${BASE}/faults`, label: "사고 스위치", icon: <ToggleLeft /> },
      { href: `${BASE}/connections`, label: "연결", icon: <Cable /> },
    ],
  },
  {
    title: "설정",
    items: [
      {
        href: `${BASE}/settings/costs`,
        label: "비용 · 목표",
        icon: <Target />,
      },
      {
        href: `${BASE}/settings/notify`,
        label: COPY.screens.notify.title,
        icon: <Bell />,
      },
      {
        href: `${BASE}/settings/members`,
        label: "멤버 · 역할",
        icon: <Users />,
      },
    ],
  },
]

function crumbsOf(pathname: string): Crumb[] {
  if (pathname === BASE) return [{ label: "통합 매출" }]
  if (pathname.startsWith(`${BASE}/collect/jobs/`))
    return [
      { label: "수집 로그", href: `${BASE}/collect` },
      { label: "작업 상세" },
    ]
  if (pathname.startsWith(`${BASE}/collect`)) return [{ label: "수집 로그" }]
  if (pathname.startsWith(`${BASE}/connections/`)) {
    const C = COPY.screens.connections
    const list = { label: C.title, href: `${BASE}/connections` }
    const sub = pathname.slice(`${BASE}/connections/`.length)
    if (sub === "new") return [list, { label: C.addFlow.title }]
    const detail = { label: C.detail.title, href: `${BASE}/connections/detail` }
    if (sub === "detail") return [list, { label: C.detail.title }]
    const last = {
      reconnect: C.detail.reconnect,
      upload: C.detail.upload,
      manual: C.detail.manual,
    }[sub]
    return last ? [list, detail, { label: last }] : [list]
  }
  if (pathname.startsWith(`${BASE}/connections`))
    return [{ label: COPY.screens.connections.title }]
  if (pathname.startsWith(`${BASE}/faults`)) return [{ label: "사고 스위치" }]
  if (pathname.startsWith(`${BASE}/notifications`))
    return [{ label: COPY.screens.notes.title }]
  if (pathname.startsWith(`${BASE}/settings/notify`))
    return [{ label: COPY.screens.notify.title }]
  if (pathname.startsWith(`${BASE}/settings/costs`))
    return [{ label: "비용 · 목표" }]
  if (pathname.startsWith(`${BASE}/settings/members`))
    return [{ label: "멤버 · 역할" }]
  return [{ label: "통합 매출" }]
}

export default function PreviewShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  if (pathname.startsWith(`${BASE}/mock-inbox`)) return children
  return (
    <NextNavLocation>
      <AdminFrame
        brand={{ name: COPY.appName }}
        nav={NAV}
        user={{
          name: "고객사 A 운영 담당자",
          description: `고객사 A · ${COPY.demoBadge}`,
          items: [[{ label: COPY.home.logout, onPress: () => undefined }]],
        }}
        crumbs={crumbsOf(pathname)}
      >
        {/* 「확인 필요」 상태 견본(먼저 순서 6)은 실제 화면과 견주므로 3-C 견본 띠를 두지 않는다 */}
        {/* 사고 스위치 견본(8-F)은 실제 화면처럼 띠 없이 — 실제 띠(FaultBand)는 ?state=band */}
        {/* 연결 견본(8-G) · 알림 견본(8-H)도 실제 화면처럼 띠 없이 */}
        {pathname.startsWith(`${BASE}/collect/checks`) ||
        pathname.startsWith(`${BASE}/collect/faults`) ||
        pathname.startsWith(`${BASE}/connections`) ||
        pathname.startsWith(`${BASE}/notifications`) ||
        pathname.startsWith(`${BASE}/settings/notify`) ? null : (
          <Banner
            variant="strip"
            aria-label="사고 스위치"
            text="사고 스위치가 켜져 있습니다 — 모의몰 P 인증 만료(24분 남음) · 매체 G 호출 제한(7분 남음)"
            shortText="사고 스위치 2개가 켜져 있습니다"
            action={{ label: "사고 스위치 보기", href: `${BASE}/faults` }}
          />
        )}
        {children}
      </AdminFrame>
    </NextNavLocation>
  )
}
