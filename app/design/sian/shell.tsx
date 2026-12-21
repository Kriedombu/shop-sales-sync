"use client"

// 시안 셸 — 와이어프레임과 같은 AdminFrame · 메뉴. 시안마다 Scope로 이름 테마 · 밀도 · 모서리 · 다크를 건다.
// 팔레트 판정(⑤)도 이 셸(DesignShell)을 쓴다 — 테마 이름과 견주기 묶음만 다르다
// 메뉴 맨 아래 「시안」 묶음은 같은 화면의 다른 시안으로 건너가 나란히 견주려고 둔다(판정용 — 실제 화면에는 없음)
// 「상태 8종」 묶음은 같은 화면을 ?state=로 바꿔 본다(판정용). 권한 없음이면 계정 표시가 조회자로 바뀐다
import type { ReactNode } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import {
  BarChart3,
  Bell,
  Bot,
  Cable,
  CircleDot,
  Gauge,
  Inbox,
  Landmark,
  ListChecks,
  Palette,
  ToggleLeft,
  Users,
  Wallet,
} from "lucide-react"
import {
  AdminFrame,
  Scope,
  type Crumb,
  type Density,
  type Radius,
  type SideNavGroup,
  type ThemeMode,
} from "kriedombu-ui"
import { NextNavLocation } from "kriedombu-ui/next"
import { SIANS, SIAN_IDS, sianBase, type SianId } from "./config"
import { VIEW_STATES, VIEW_STATE_NAME, viewStateOf } from "./states"

/** 같은 화면의 다른 시안 · 팔레트로 건너가는 메뉴 묶음(판정용 — 실제 화면에는 없음) */
export type CompareGroup = {
  title: string
  items: { base: string; label: string }[]
}

function navOf(
  B: string,
  compare: CompareGroup,
  rest: string,
  query: string,
): SideNavGroup[] {
  return [
    {
      // 알림함 자리 — kui AdminFrame에 머리말 동작 · 메뉴 수 자리가 없어 옆 메뉴 항목으로 근사(W8-1 1안 · 협업 K-5)
      items: [
        { href: B, label: "통합 매출", icon: <BarChart3 /> },
        { href: `${B}/alerts`, label: "알림 3", icon: <Inbox /> },
        // 뒤 순서 12 — 에이전트 기록(SC-10 · 와이어프레임 W12)
        { href: `${B}/agent`, label: "에이전트 기록", icon: <Bot /> },
        // 뒤 순서 13 — 입금 대조(SC-11 · 와이어프레임 W13)
        { href: `${B}/recon`, label: "입금 대조", icon: <Landmark /> },
      ],
    },
    {
      title: "수집",
      items: [
        { href: `${B}/collect`, label: "수집 로그", icon: <ListChecks /> },
        { href: `${B}/connections`, label: "연결", icon: <Cable /> },
        { href: `${B}/faults`, label: "사고 스위치", icon: <ToggleLeft /> },
        // 뒤 순서 14 — 운영 지표(SC-12 · 와이어프레임 W14)
        { href: `${B}/metrics`, label: "운영 지표", icon: <Gauge /> },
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
      title: compare.title,
      items: compare.items.map((c) => ({
        href: `${c.base}${rest}${query}`,
        label: c.label,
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
  if (rest.startsWith("/collect/job/events"))
    return [
      { label: "수집 로그", href: `${B}/collect` },
      { label: "작업 상세", href: `${B}/collect/job` },
      { label: "사건 줄" },
    ]
  if (rest.startsWith("/connections/new"))
    return [{ label: "연결", href: `${B}/connections` }, { label: "연결 추가" }]
  if (rest.startsWith("/connections/file/upload"))
    return [
      { label: "연결", href: `${B}/connections` },
      { label: "파일 올리기" },
    ]
  if (rest.startsWith("/connections/file/manual"))
    return [{ label: "연결", href: `${B}/connections` }, { label: "손 입력" }]
  if (rest.startsWith("/agent")) return [{ label: "에이전트 기록" }]
  if (rest.startsWith("/recon")) return [{ label: "입금 대조" }]
  if (rest.startsWith("/metrics")) return [{ label: "운영 지표" }]
  if (rest === "/connections/bank")
    return [
      { label: "연결", href: `${B}/connections` },
      { label: "모의은행 K · 고객사 전체" },
    ]
  if (rest.startsWith("/faults")) return [{ label: "사고 스위치" }]
  if (rest.startsWith("/alerts")) return [{ label: "알림" }]
  if (rest.startsWith("/notifications")) return [{ label: "알림 · 보고" }]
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
  if (rest.startsWith("/costs")) return [{ label: "비용 · 목표" }]
  if (rest.startsWith("/members")) return [{ label: "멤버 · 역할" }]
  return [{ label: "통합 매출" }]
}

/** 시안 · 팔레트 판정 화면이 함께 쓰는 셸 — Scope로 이름 테마 · 밀도 · 모서리 · 다크를 건다 */
export function DesignShell({
  base: B,
  theme,
  density,
  radius,
  mode,
  brand,
  compare,
  children,
}: {
  base: string
  theme: string
  density: Density
  radius: Radius
  mode: ThemeMode
  brand: string
  compare: CompareGroup
  children: ReactNode
}) {
  const rest = (usePathname() ?? B).slice(B.length)
  const state = viewStateOf(useSearchParams()?.get("state"))
  const query = state === "base" ? "" : `?state=${state}`
  return (
    <Scope theme={theme} density={density} radius={radius} mode={mode}>
      <NextNavLocation>
        <AdminFrame
          brand={{ name: brand }}
          nav={navOf(B, compare, rest, query)}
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

export default function SianShell({
  id,
  children,
}: {
  id: SianId
  children: ReactNode
}) {
  const s = SIANS[id]
  return (
    <DesignShell
      base={sianBase(id)}
      theme={`sian-${id}`}
      density={s.density}
      radius={s.radius}
      mode={s.mode}
      brand={`매출 모음 — ${s.name}`}
      compare={{
        title: "시안 견주기",
        items: SIAN_IDS.filter((x) => x !== id).map((x) => ({
          base: sianBase(x),
          label: `${SIANS[x].name} — ${SIANS[x].ref}`,
        })),
      }}
    >
      {children}
    </DesignShell>
  )
}
