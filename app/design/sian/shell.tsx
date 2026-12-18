"use client"

// 시안 셸 — 와이어프레임과 같은 AdminFrame · 메뉴. 시안마다 Scope로 이름 테마 · 밀도 · 모서리 · 다크를 건다.
// 메뉴 맨 아래 「시안」 묶음은 같은 화면의 다른 시안으로 건너가 나란히 견주려고 둔다(판정용 — 실제 화면에는 없음)
// 「상태 8종」 묶음은 같은 화면을 ?state=로 바꿔 본다(판정용). 권한 없음이면 계정 표시가 조회자로 바뀐다
import type { ReactNode } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import {
  BarChart3,
  Bell,
  CircleDot,
  Cable,
  ListChecks,
  Palette,
  ToggleLeft,
  Users,
  Wallet,
} from "lucide-react"
import { AdminFrame, Scope, type Crumb, type SideNavGroup } from "kriedombu-ui"
import { NextNavLocation } from "kriedombu-ui/next"
import { SIANS, SIAN_IDS, sianBase, type SianId } from "./config"
import { VIEW_STATES, VIEW_STATE_NAME, viewStateOf } from "./states"

function navOf(id: SianId, rest: string, query: string): SideNavGroup[] {
  const B = sianBase(id)
  return [
    { items: [{ href: B, label: "통합 매출", icon: <BarChart3 /> }] },
    {
      title: "수집",
      items: [
        { href: `${B}/collect`, label: "수집 로그", icon: <ListChecks /> },
        { href: `${B}/connections`, label: "연결", icon: <Cable /> },
        { href: `${B}/faults`, label: "사고 스위치", icon: <ToggleLeft /> },
      ],
    },
    {
      title: "설정",
      items: [
        { href: `${B}/costs`, label: "비용 · 목표", icon: <Wallet /> },
        { href: `${B}/notifications`, label: "알림 · 보고", icon: <Bell /> },
        { href: `${B}/members`, label: "멤버 · 역할", icon: <Users /> },
      ],
    },
    {
      title: "시안 견주기",
      items: SIAN_IDS.filter((s) => s !== id).map((s) => ({
        href: `${sianBase(s)}${rest}${query}`,
        label: `${SIANS[s].name} — ${SIANS[s].ref}`,
        icon: <Palette />,
      })),
    },
    {
      title: "상태 8종",
      items: VIEW_STATES.filter((v) => v !== "base").map((v) => ({
        href: `${B}${rest}?state=${v}`,
        label: VIEW_STATE_NAME[v],
        icon: <CircleDot />,
      })),
    },
  ]
}

function crumbsOf(B: string, rest: string): Crumb[] {
  if (rest.startsWith("/collect/job"))
    return [
      { label: "수집 로그", href: `${B}/collect` },
      { label: "작업 상세" },
    ]
  if (rest.startsWith("/collect")) return [{ label: "수집 로그" }]
  if (rest.startsWith("/connections/detail"))
    return [
      { label: "연결", href: `${B}/connections` },
      { label: "모의몰 P · 브랜드 A1" },
    ]
  if (rest.startsWith("/connections")) return [{ label: "연결" }]
  return [{ label: "통합 매출" }]
}

export default function SianShell({
  id,
  children,
}: {
  id: SianId
  children: ReactNode
}) {
  const s = SIANS[id]
  const B = sianBase(id)
  const rest = (usePathname() ?? B).slice(B.length)
  const state = viewStateOf(useSearchParams()?.get("state"))
  const query = state === "base" ? "" : `?state=${state}`
  return (
    <Scope
      theme={`sian-${id}`}
      density={s.density}
      radius={s.radius}
      mode={s.mode}
    >
      <NextNavLocation>
        <AdminFrame
          brand={{ name: `매출 모음 — ${s.name}` }}
          nav={navOf(id, rest, query)}
          user={
            state === "forbidden"
              ? { name: "박조회", description: "조회자 · 고객사 A" }
              : { name: "김운영", description: "관리자 · 고객사 A" }
          }
          crumbs={crumbsOf(B, rest)}
        >
          {children}
        </AdminFrame>
      </NextNavLocation>
    </Scope>
  )
}
