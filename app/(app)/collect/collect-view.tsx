"use client"
// SC-3 수집 로그: 머리(「지금 수집」 · 수집 중이면 3초마다 다시 읽음 — README N2) · 「확인 필요」(먼저 순서 6).
// 실행 목록 · 상세 본문은 먼저 순서 8 — 그 자리는 「준비 중」 칸으로 둔다(시안 B 차례: 실행 → 확인 필요)
import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import { Alert, EmptyState, ListPage, SectionHead, Stack } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import type { ChecksPage } from "@/lib/data/checks"
import { collectNow } from "./actions"
import { ChecksBlock } from "./checks-block"

const C = COPY.screens.collect

export type CollectViewProps = {
  last: {
    trigger: string
    at: string
    jobs: number
    done: number
    waiting: number
    failed: number
  } | null
  active: number
  checks: ChecksPage | { error: true }
}

type Notice = {
  tone: "info" | "success" | "warning" | "danger"
  title: string
  /** 누를 때 화면이 알던 마지막 실행 시각(새 실행이 화면에 잡혔는지 견줌) */
  atPress?: string | null
}

export function CollectView({ last, active, checks }: CollectViewProps) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [notice, setNotice] = useState<Notice | null>(null)
  const running = (last?.waiting ?? 0) > 0

  // 수집 중이면 3초마다 서버에서 다시 읽는다
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => router.refresh(), 3000)
    return () => clearInterval(t)
  }, [running, router])

  const press = () =>
    start(async () => {
      const r = await collectNow()
      if (!r.ok) {
        if (r.code === "UNAUTHENTICATED") router.push("/login?next=/collect")
        setNotice({ tone: "danger", title: r.message })
        return
      }
      setNotice({
        tone: "info",
        title: r.data.alreadyRunning ? C.alreadyRunning : C.started,
        atPress: last?.at ?? null,
      })
      router.refresh()
    })

  const status: Notice | null = last
    ? running
      ? { tone: "info", title: C.running(last.done, last.jobs) }
      : {
          tone: last.failed > 0 ? "warning" : "success",
          title: C.finished(last.done, last.jobs, last.failed),
        }
    : null

  // 누른 결과 안내는 실행이 도는 동안 · 새 실행이 아직 화면에 잡히지 않은 동안만. 상태(진행 · 끝 요약)를 가리지 않는다
  const danger = notice?.tone === "danger" ? notice : null
  const pressInfo =
    notice && !danger && (running || (last?.at ?? null) === notice.atPress)
      ? notice
      : null
  const notYetSeen = pressInfo !== null && !running
  const main = danger ?? (notYetSeen ? pressInfo : status) ?? pressInfo
  const description =
    [
      !notYetSeen && pressInfo ? pressInfo.title : null,
      !running && active > 0 ? C.waiting(active) : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined

  return (
    <ListPage
      width="full"
      header={{
        title: C.title,
        meta: last ? C.last(last.trigger, last.at) : C.none,
      }}
      primaryAction={{
        label: C.collectNow,
        onPress: press,
        isPending: pending,
      }}
      notice={
        main ? (
          <Alert
            live="status"
            tone={main.tone}
            title={main.title}
            description={description}
          />
        ) : undefined
      }
    >
      <Stack gap="item">
        <SectionHead title={C.runs} />
        <EmptyState title={C.preparing} level={3} />
      </Stack>
      <ChecksBlock
        checks={checks}
        hrefFor={(p) => (p > 1 ? `/collect?checks=${p}` : "/collect")}
      />
    </ListPage>
  )
}
