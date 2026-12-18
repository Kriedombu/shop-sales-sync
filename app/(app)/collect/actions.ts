"use server"
// 수집 화면의 Server Actions(docs/spec/api.md 「Server Actions」). 입력에 고객사가 없다 — 세션이 정한다
import { after } from "next/server"
import { action } from "@/lib/auth/guard"
import { enqueue } from "@/lib/collect/queue.mjs"
import { runContext, runTenant } from "@/lib/collect/run.mjs"

/**
 * 「지금 수집」(README N2): 작업을 넣고 바로 응답한 뒤, 같은 함수 실행 안에서 after()로 처리한다.
 * 돌고 있는 지금 수집이 있으면 그 작업을 돌려주고 새 작업은 넣지 않는다(E22 · T-39)
 */
export const collectNow = action(async (s, requestId) => {
  const r = await enqueue(s.db, {
    kind: "manual",
    requestId,
    operatorId: s.operatorId,
  })
  const alreadyRunning = r.jobIds.length === 0 && r.runningIds.length > 0
  if (!alreadyRunning)
    after(async () => {
      try {
        await runTenant(runContext(s.db, s.tenant, requestId))
      } catch (e) {
        // 남은 작업은 임대가 끝난 뒤 다음 실행이 이어 받는다 — 로그에는 오류 코드만
        const code =
          (e as { code?: string; name?: string })?.code ??
          (e as { name?: string })?.name ??
          "unknown"
        console.error(`collect ${requestId} 지금 수집 실패 ${code}`)
      }
    })
  return {
    ok: true as const,
    data: {
      triggerId: r.triggerId,
      jobIds: alreadyRunning ? r.runningIds : r.jobIds,
      alreadyRunning,
    },
    requestId,
  }
})
