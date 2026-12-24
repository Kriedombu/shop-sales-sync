"use client"

// 어드민 셸(3-C에서 고른 배치 L2 A — 768에서 옆 메뉴 펼침이 기본). 메뉴: 통합 매출 · 알림 · 에이전트 기록(W12 SC-10) · 입금 대조(W13 SC-11) · 수집(수집 로그 · 운영 지표(W14 SC-12) · 연결 · 사고 스위치) · 설정(비용 · 목표 · 멤버 · 역할)
// 켜진 사고 스위치가 있으면 본문 위 띠(SC-5) · 조회자는 사고 스위치 항목을 흐리게 + 보조 글 「관리자만」(SideNav isDisabled · description)
// 알림함은 맨 위 「알림 N」(안 읽은 수 · 9 넘으면 9+) — kui AdminFrame에 머리말 종 · 메뉴 수 자리가 없어 옆 메뉴 항목으로 근사(W8-1 1안 · 협업 K-5)
// 설정에 「알림 · 보고」(조회자는 같은 꼴로 흐리게 「관리자만」)
// 머리말 사용자 메뉴: 담당자 · 「고객사 X · 지원자 개인 데모」 · 로그아웃(POST /api/session/logout — 이 세션만 없앰)
import { useEffect, useState, useRef, type ReactNode } from "react"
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
  Target,
  ToggleLeft,
  Users,
} from "lucide-react"
import {
  AdminFrame,
  Banner,
  timeText,
  type Crumb,
  type SideNavGroup,
} from "kriedombu-ui"
import { BackForwardRefresh } from "kriedombu-ui/app/next"
import { NextNavLocation } from "kriedombu-ui/next"
import { useUnread } from "@/lib/client/notes-read"
import { BackScroll } from "@/lib/client/back-scroll"
import { COPY } from "@/app/copy"
import { useSessionEnded } from "@/lib/client/safe-action"
import { useSessionTabs } from "@/lib/client/session-tabs"
import { unreadText } from "@/lib/data/notifications-query"

const S = COPY.screens
/** 조회자는 관리자 전용 항목을 흐리게(이동하지 않음 · 초점은 받고 「사용할 수 없음」) + 보조 글 「관리자만」 — 명세 SC-5 · kui v0.12.0 */
const adminOnly = (isViewer: boolean) =>
  isViewer ? { isDisabled: true, description: COPY.frame.adminOnly } : {}
export function navOf(isViewer: boolean, unread: number = 0): SideNavGroup[] {
  return [
    {
      items: [
        { href: "/", label: S.sales.title, icon: <BarChart3 /> },
        {
          href: "/notifications",
          label: S.notes.nav(unreadText(unread)),
          icon: <Inbox />,
        },
        { href: "/agent", label: S.agent.history.title, icon: <Bot /> },
        // 뒤 순서 13 — 입금 대조(SC-11 · 시안 W13)
        { href: "/recon", label: S.recon.title, icon: <Landmark /> },
      ],
    },
    {
      title: COPY.frame.navCollect,
      items: [
        { href: "/collect", label: S.collect.title, icon: <ListChecks /> },
        // 뒤 순서 14 — 운영 지표(SC-12 · 시안 W14)
        { href: "/collect/metrics", label: S.metrics.title, icon: <Gauge /> },
        { href: "/connections", label: S.connections.title, icon: <Cable /> },
        {
          href: "/collect/faults",
          label: S.faults.title,
          icon: <ToggleLeft />,
          ...adminOnly(isViewer),
        },
      ],
    },
    {
      title: COPY.frame.navSettings,
      items: [
        { href: "/settings/costs", label: S.costs.title, icon: <Target /> },
        {
          href: "/settings/notify",
          label: S.notify.title,
          icon: <Bell />,
          ...adminOnly(isViewer),
        },
        { href: "/settings/members", label: S.members.title, icon: <Users /> },
      ],
    },
  ]
}

export function crumbsOf(pathname: string): Crumb[] {
  if (pathname.startsWith("/settings/costs")) return [{ label: S.costs.title }]
  if (pathname.startsWith("/settings/notify"))
    return [{ label: S.notify.title }]
  if (pathname.startsWith("/notifications")) return [{ label: S.notes.title }]
  if (pathname.startsWith("/agent")) return [{ label: S.agent.history.title }]
  if (pathname.startsWith("/recon")) return [{ label: S.recon.title }]
  if (pathname.startsWith("/settings/members"))
    return [{ label: S.members.title }]
  if (pathname.startsWith("/collect/faults")) return [{ label: S.faults.title }]
  if (pathname.startsWith("/collect/metrics"))
    return [{ label: S.metrics.title }]
  if (pathname.startsWith("/connections/")) {
    // 연결 › 연결 추가 · 연결 › 연결 상세 › 다시 연결 · 파일 올리기 · 손 입력(와이어프레임 W8 머리)
    const [id, sub] = pathname.slice("/connections/".length).split("/")
    const list = { label: S.connections.title, href: "/connections" }
    if (id === "new")
      return sub === "bank"
        ? [
            list,
            { label: S.connections.addFlow.title, href: "/connections/new" },
            { label: S.connections.addFlow.bank.title },
          ]
        : [list, { label: S.connections.addFlow.title }]
    const detail = S.connections.detail.title
    const subs: Record<string, string> = {
      reconnect: S.connections.detail.reconnect,
      upload: S.connections.detail.upload,
      manual: S.connections.detail.manual,
    }
    return sub && subs[sub]
      ? [
          list,
          { label: detail, href: `/connections/${encodeURIComponent(id)}` },
          { label: subs[sub] },
        ]
      : [list, { label: detail }]
  }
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

/** 띠의 남은 스위치를 다시 세는 간격 */
const BAND_TICK_MS = 30_000

/**
 * 켜진 사고 스위치 띠(SC-5 — 모든 화면 위 · 켠 수 · 가장 빨리 꺼지는 시각 · 이 화면 링크). 사고 스위치 화면은 제 알림이 있어 띠를 두지 않음.
 * 30분이 지나 저절로 꺼진 것은 화면에서 빼고 셈(레이아웃은 쪽을 옮겨도 다시 읽지 않음)
 */
export function FaultBand({
  until,
  now: serverNow,
  pathname,
}: {
  until: string[]
  now: string
  pathname: string
}) {
  const [now, setNow] = useState(() => Date.parse(serverNow))
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), BAND_TICK_MS)
    return () => clearInterval(t)
  }, [])
  const live = until.filter((u) => Date.parse(u) > now).sort()
  if (live.length === 0 || pathname.startsWith("/collect/faults")) return null
  const B = S.faults.band
  return (
    <Banner
      variant="strip"
      aria-label={B.label}
      text={B.text(live.length, timeText(live[0]))}
      shortText={B.short(live.length)}
      action={{ label: B.action, href: "/collect/faults" }}
    />
  )
}

export default function AppShell({
  sessionKey,
  operatorName,
  tenantLabel,
  isViewer = false,
  faultsOn = [],
  unread = 0,
  now,
  children,
}: {
  /** 이 탭의 세션 열쇠(고객사:담당자) — 다른 탭에서 바뀌면 따라감(R-337) */
  sessionKey: string
  operatorName: string
  tenantLabel: string
  isViewer?: boolean
  /** 켜진 사고 스위치마다 저절로 꺼지는 시각(ISO) */
  faultsOn?: string[]
  /** 내 안 읽은 알림 수(최근 50개 중) */
  unread?: number
  /** 서버가 읽은 시각(띠의 첫 셈 — 수화 불일치 없음) */
  now?: string
  children: ReactNode
}) {
  const pathname = usePathname()
  const logout = useRef<HTMLFormElement>(null)
  useSessionEnded()
  const leaving = useSessionTabs(sessionKey)
  const shown = useUnread(unread)
  return (
    <NextNavLocation>
      <BackScroll />
      {/* 뒤로 · 앞으로로 돌아온 화면은 서버에서 다시 받음 — 앱에 한 번(kui 명세 103 · 이월 장부 C-030 · R-335). 앞에는 알림 화면에만 있었음 */}
      <BackForwardRefresh />
      <AdminFrame
        brand={{ name: COPY.appName }}
        nav={navOf(isViewer, shown)}
        user={{
          name: operatorName,
          description: tenantLabel,
          items: [
            [
              {
                label: COPY.home.logout,
                onPress: () => {
                  leaving()
                  logout.current?.requestSubmit()
                },
              },
            ],
          ],
        }}
        crumbs={crumbsOf(pathname)}
      >
        {/* JS가 꺼지면 흘려 보낸 내용(loading.tsx 뒤)이 드러나지 않는다 — 까닭을 알림(C6 · 협업 요청 H-24 판정 전 기본안) */}
        <noscript>
          <Banner
            variant="strip"
            aria-label={COPY.error.noScriptLabel}
            text={COPY.error.noScript}
          />
        </noscript>
        {now && faultsOn.length > 0 ? (
          <FaultBand until={faultsOn} now={now} pathname={pathname} />
        ) : null}
        {children}
      </AdminFrame>
      <form ref={logout} action="/api/session/logout" method="post" hidden />
    </NextNavLocation>
  )
}
