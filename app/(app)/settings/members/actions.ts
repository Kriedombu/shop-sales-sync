"use server"
// SC-9 멤버 · 역할의 Server Actions(docs/spec/api.md 「Server Actions」) — 관리자만(E26). 입력에 고객사가 없다
import { action, type ActionResult } from "@/lib/auth/guard"
import { COPY } from "@/app/copy"
import {
  inviteMember as writeInvite,
  removeMember as writeRemove,
  renewInvite as writeRenew,
  revokeInvite as writeRevoke,
  setMemberRole as writeRole,
  type WriteResult,
} from "@/lib/settings/write"
import type { FieldError } from "@/lib/settings/rules"

function result<T>(
  r: WriteResult<T>,
  requestId: string,
): ActionResult<T> & { errors?: FieldError[] } {
  if (r.ok) return { ok: true, data: r.data, requestId }
  const message =
    r.code === "INVALID"
      ? COPY.error.invalid
      : r.code === "NOT_FOUND"
        ? COPY.error.notFound
        : r.reason === "last_admin"
          ? COPY.error.lastAdmin
          : COPY.error.demoAccount
  return { ok: false, code: r.code, message, requestId, errors: r.errors }
}

export const inviteMember = action(async (s, requestId, input: unknown) =>
  result(await writeInvite(s, requestId, input), requestId),
)

export const setMemberRole = action(async (s, requestId, input: unknown) =>
  result(await writeRole(s, requestId, input), requestId),
)

export const removeMember = action(async (s, requestId, input: unknown) =>
  result(await writeRemove(s, requestId, input), requestId),
)

/** 대기 중 초대에 새 링크(앞 링크는 못 씀) */
export const renewInvite = action(async (s, requestId, input: unknown) =>
  result(await writeRenew(s, requestId, input), requestId),
)

/** 대기 중 초대 거두기 */
export const revokeInvite = action(async (s, requestId, input: unknown) =>
  result(await writeRevoke(s, requestId, input), requestId),
)
