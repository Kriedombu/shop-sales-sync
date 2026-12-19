// Server Action 공용 — 쓰기 층 결과를 화면 결과로 바꾸고, 작업을 넣은 뒤 같은 함수 실행 안에서 처리한다.
// 수집 로그(app/(app)/collect/actions.ts) · 연결(app/(app)/connections/actions.ts)이 함께 쓴다
import { after } from "next/server"
import { COPY } from "@/app/copy"
import type { ActionResult } from "@/lib/auth/guard"
import type { Session } from "@/lib/auth/session-core"
import { runContext, runTenant } from "@/lib/collect/run.mjs"
import type { OpsResult } from "@/lib/ops/common"
import type { FieldError } from "@/lib/settings/rules"

/** 작업을 넣은 뒤 같은 함수 실행 안에서 처리한다(README N2) — 남은 작업은 임대가 끝난 뒤 다음 실행이 이어 받는다 */
export function runAfter(s: Session, requestId: string) {
  after(async () => {
    try {
      await runTenant(runContext(s.db, s.tenant, requestId))
    } catch (e) {
      // 로그에는 오류 코드만
      const code =
        (e as { code?: string; name?: string })?.code ??
        (e as { name?: string })?.name ??
        "unknown"
      console.error(`collect ${requestId} 처리 실패 ${code}`)
    }
  })
}

/** 거절 까닭 → 문구(화면마다 더 넣을 수 있음) */
const REASON: Record<string, string> = {
  all_paused: COPY.error.allPaused,
  already_running: COPY.screens.collect.resync.runningHelp,
  nothing_to_cancel: COPY.screens.collect.cancel.nothingHelp,
}

export type OpsActionResult<T> = ActionResult<T> & {
  errors?: FieldError[]
  reason?: string
}

/** 쓰기 층 결과 → 화면 결과(거절 까닭 · 칸 오류를 그대로 넘김) */
export function result<T>(
  r: OpsResult<T>,
  requestId: string,
  reasons: Record<string, string> = {},
): OpsActionResult<T> {
  if (r.ok) return { ok: true, data: r.data, requestId }
  const why = r.reason ?? ""
  const message =
    r.code === "NOT_FOUND"
      ? COPY.error.notFound
      : (reasons[why] ??
        (r.code === "INVALID" ? COPY.error.invalid : null) ??
        REASON[why] ??
        COPY.error.invalid)
  return {
    ok: false,
    code: r.code,
    message,
    requestId,
    errors: r.errors,
    reason: r.reason,
  }
}
