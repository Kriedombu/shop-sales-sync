"use client"

// SC-7 · SC-9가 함께 쓰는 조각 — 평면 칸(시안 B 절 머리 + 내용) · 그 칸만 다시 시도 · 조회자 문구
import type { ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Alert, ErrorState, SectionHead, Stack } from "kriedombu-ui"
import { COPY } from "@/app/copy"

const C = COPY.screens.settings

/** 평면 칸(시안 B — 절 머리 + 내용) */
export function Section({
  title,
  description,
  action,
  children,
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Stack gap="item">
      <SectionHead title={title} description={description} action={action} />
      {children}
    </Stack>
  )
}

/** 오류 — 그 칸만 다시 시도(명세: 다른 칸은 그대로) */
export function Retry({ title }: { title: string }) {
  const router = useRouter()
  return (
    <ErrorState
      variant="block"
      title={title}
      description={C.errorHelp}
      onRetry={() => router.refresh()}
      live
    />
  )
}

/** 권한 없음 — 조회자는 보기 · 거르기 · 내보내기만(E26 · REQ-47) */
export function ViewerNotice({ what }: { what: string }) {
  return (
    <Alert
      tone="info"
      title={C.viewerTitle}
      description={C.viewerDescription(what)}
    />
  )
}
