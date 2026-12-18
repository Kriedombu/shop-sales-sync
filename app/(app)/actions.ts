"use server"
// SC-2 통합 매출의 Server Actions — 내 지표 칸 고르기(REQ-24 · 조회자도 함 · 내 설정이라 고객사 데이터를 바꾸지 않음)
import { action } from "@/lib/auth/guard"
import { COPY } from "@/app/copy"
import { saveTiles as writeTiles } from "@/lib/settings/write"

export const saveTiles = action(
  async (s, requestId, input: unknown) => {
    const r = await writeTiles(s, input)
    if (r.ok) return { ok: true as const, data: r.data, requestId }
    return {
      ok: false as const,
      code: "INVALID" as const,
      message: COPY.error.invalid,
      requestId,
    }
  },
  { viewer: true },
)
