"use client"

// 배치 견본의 셸 — AdminFrame(어드민 셸). 메뉴 · 경로 글은 실제 셸(app/(app)/shell.tsx)의 navOf · crumbsOf를 견본 주소로 바꿔 씀(paths.ts)
// 모의 수신함 견본은 앱 셸 밖(실제 화면처럼 — 틀 없이 children만)
// 켜진 사고 스위치가 있으면 모든 화면 위에 띠(screens.md 상태 명세 「성공 + 경고」 SC-5 칸)
import { useMemo, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import {
  AdminFrame,
  Banner,
  NavLocation,
  type Crumb,
  type SideNavGroup,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { crumbsOf, navOf } from "@/app/(app)/shell"
import { PREVIEW_BASE as BASE, previewHref, realPathOf } from "./paths"

/** 실제 셸의 메뉴(관리자 · 안 읽은 알림 2)를 견본 주소로 */
const NAV: SideNavGroup[] = navOf(false, 2).map((g) => ({
  ...g,
  items: g.items.map((i) => ({ ...i, href: previewHref(i.href) })),
}))

/** 실제 셸의 경로 글 — 견본 주소를 실제 주소로 바꿔 묻고 링크는 견본 주소로 */
const crumbsAt = (real: string): Crumb[] =>
  crumbsOf(real).map((c) => (c.href ? { ...c, href: previewHref(c.href) } : c))

export default function PreviewShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const real = realPathOf(pathname)
  // 지금 메뉴 표시도 실제 주소로 — 옛 배치 견본(/faults)에서도 「사고 스위치」가 골린다
  const here = useMemo(
    () => ({ pathname: previewHref(real), search: "" }),
    [real],
  )
  if (pathname.startsWith(`${BASE}/mock-inbox`)) return children
  return (
    <NavLocation value={here}>
      <AdminFrame
        brand={{ name: COPY.appName }}
        nav={NAV}
        user={{
          name: "고객사 A 운영 담당자",
          description: `고객사 A · ${COPY.demoBadge}`,
          items: [[{ label: COPY.home.logout, onPress: () => undefined }]],
        }}
        crumbs={crumbsAt(real)}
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
            action={{
              label: "사고 스위치 보기",
              href: previewHref("/collect/faults"),
            }}
          />
        )}
        {children}
      </AdminFrame>
    </NavLocation>
  )
}
