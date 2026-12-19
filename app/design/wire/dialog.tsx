"use client"

// 와이어프레임의 창 — 처음부터 열린 채(그림을 찍으려고). 단추는 아무 일도 하지 않음
import type { ReactNode } from "react"
import { FormDialog } from "kriedombu-ui"

export function WireDialog({
  title,
  submitLabel,
  cancel = "취소",
  tone = "primary",
  children,
}: {
  title: string
  submitLabel: string
  cancel?: string
  tone?: "primary" | "danger"
  children: ReactNode
}) {
  return (
    <FormDialog
      title={title}
      defaultOpen
      submitLabel={submitLabel}
      cancel={cancel}
      tone={tone}
      onSubmit={(e) => e.preventDefault()}
    >
      {children}
    </FormDialog>
  )
}
