"use server"
// SC-7 비용 · 목표의 Server Actions(docs/spec/api.md 「Server Actions」) — 관리자만(E26). 입력에 고객사가 없다
import { action, type ActionResult } from "@/lib/auth/guard"
import { COPY } from "@/app/copy"
import {
  setCost as writeCost,
  setTarget as writeTarget,
  type WriteResult,
} from "@/lib/settings/write"
import type { FieldError } from "@/lib/settings/rules"

/** 쓰기 층 결과 → 액션 결과(틀린 칸은 data가 아니라 errors로) */
function result<T>(
  r: WriteResult<T>,
  requestId: string,
): ActionResult<T> & { errors?: FieldError[] } {
  if (r.ok) return { ok: true, data: r.data, requestId }
  return {
    ok: false,
    code: r.code,
    message: r.code === "INVALID" ? COPY.error.invalid : COPY.error.notFound,
    requestId,
    errors: r.errors,
  }
}

export const setCost = action(async (s, requestId, input: unknown) =>
  result(await writeCost(s, requestId, input), requestId),
)

export const setTarget = action(async (s, requestId, input: unknown) =>
  result(await writeTarget(s, requestId, input), requestId),
)
