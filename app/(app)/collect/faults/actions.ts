"use server"
// SC-5 사고 스위치 Server Actions(docs/spec/api.md setFault · clearFaults). 입력에 고객사가 없다 — 세션이 정한다
// 관리자만(E26). 모의 서버 관리 주소를 부른 뒤 사람 행동 기록 한 줄(lib/ops/faults) · 모든 화면 위 띠가 바뀌므로 레이아웃을 다시 읽음
import { revalidatePath } from "next/cache"
import { COPY } from "@/app/copy"
import { action, type ActionResult } from "@/lib/auth/guard"
import type { OpsResult } from "@/lib/ops/common"
import {
  clearFaults as writeClear,
  setFault as writeSet,
} from "@/lib/ops/faults"

const F = COPY.screens.faults

function result<T>(r: OpsResult<T>, requestId: string): ActionResult<T> {
  if (r.ok) {
    revalidatePath("/", "layout")
    return { ok: true, data: r.data, requestId }
  }
  return {
    ok: false,
    code: r.code,
    message: r.reason === "unsupported" ? F.unsupported : COPY.error.invalid,
    requestId,
  }
}

/** 켜고 끄기(T-43) */
export const setFault = action(async (s, requestId, input: unknown) =>
  result(await writeSet(s, requestId, input), requestId),
)

/** 모두 끄기 */
export const clearFaults = action(async (s, requestId) =>
  result(await writeClear(s, requestId), requestId),
)
