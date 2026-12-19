"use server"
// 수집 화면의 Server Actions(docs/spec/api.md 「Server Actions」). 입력에 고객사가 없다 — 세션이 정한다
// 모두 관리자만(E26 — 조회자는 화면에서 비활성 + 서버가 FORBIDDEN). 바꾸는 것은 쓰기 층(lib/ops/runs) 한 트랜잭션
import { COPY } from "@/app/copy"
import { action } from "@/lib/auth/guard"
import {
  ackCheck,
  ackGap,
  ackJob,
  cancelRun as writeCancel,
  collectNow as writeCollectNow,
  recollectRange as writeRecollect,
  rerunJob as writeRerun,
  resyncSources as writeResync,
} from "@/lib/ops/runs"
import { result, runAfter } from "../ops-result"

/**
 * 「지금 수집」(README N2): 작업을 넣고 바로 응답한 뒤, 같은 함수 실행 안에서 after()로 처리한다.
 * 돌고 있는 지금 수집이 있으면 그 작업을 돌려주고 새 작업은 넣지 않는다(E22 · T-39).
 * 멈춘 연결은 넣지 않고 skipped로 돌려주며, 모두 멈췄으면 CONFLICT(E33). 행동 기록 collect.now 한 줄(먼저 순서 8).
 * input { account }를 주면 그 연결 하나만(연결 상세 머리 — 먼저 순서 8-G)
 */
export const collectNow = action(async (s, requestId, input?: unknown) => {
  const r = await writeCollectNow(s, requestId, input)
  if (!r.ok)
    return {
      ok: false as const,
      code: r.code,
      message:
        r.code === "CONFLICT"
          ? COPY.error.allPaused
          : r.code === "NOT_FOUND"
            ? COPY.error.notFound
            : COPY.error.invalid,
      requestId,
    }
  const alreadyRunning =
    r.data.jobIds.length === 0 && r.data.runningIds.length > 0
  // 겹쳐 눌러도 큐는 깨운다 — 그 계정의 작업이 재시도 대기(때가 됨)면 깨울 것이 「지금 수집」뿐이다(api.md 「큐는 스스로 돌지
  // 않습니다」). 8-J 잼: 이미 돈다고 건너뛰어 연결 상세의 「지금 수집」이 재시도 대기 작업을 끝내 움직이지 못했다.
  // 정말 도는 작업은 임대가 있어 다시 가져가지 않으므로 새 작업 · 겹친 처리는 0
  runAfter(s, requestId)
  return {
    ok: true as const,
    data: {
      triggerId: r.data.triggerId,
      jobIds: alreadyRunning ? r.data.runningIds : r.data.jobIds,
      alreadyRunning,
      skipped: r.data.skipped,
    },
    requestId,
  }
})

/** 기간 다시 수집(SC-3.1 · REQ-09 · T-40) — 31일까지 · 오늘까지 · 곳 전체 또는 고름 */
export const recollect = action(async (s, requestId, input: unknown) => {
  const r = await writeRecollect(s, requestId, input)
  if (r.ok && r.data.jobIds.length > 0) runAfter(s, requestId)
  return result(r, requestId)
})

/** 처음부터 다시 받기(SC-3.2 · REQ-42) — 겹쳐 누르면 거절(E40) */
export const resync = action(async (s, requestId, input: unknown) => {
  const r = await writeResync(s, requestId, input)
  if (r.ok && r.data.jobIds.length > 0) runAfter(s, requestId)
  return result(r, requestId)
})

/** 실행 취소(SC-3.3 · 결정 8-2 ①) */
export const cancelRun = action(async (s, requestId, input: unknown) =>
  result(await writeCancel(s, requestId, input), requestId),
)

/** 확인함(결정 8-1 ① · REQ-46) — 판 충돌 줄 · 빠졌을 수 있음 줄 · 끝내 실패 작업 */
export const ack = action(async (s, requestId, input: unknown) => {
  const i = (input ?? {}) as {
    conflictId?: unknown
    eventId?: unknown
    jobId?: unknown
  }
  if (i.conflictId !== undefined)
    return result(await ackCheck(s, requestId, i), requestId)
  if (i.eventId !== undefined)
    return result(await ackGap(s, requestId, i), requestId)
  return result(await ackJob(s, requestId, i), requestId)
})

/** 다시 돌리기(SC-4 · REQ-09 · T-42) — 끝내 실패한 작업을 재시도 0 · 커서 그대로 대기로 → 같은 함수 안에서 처리 */
export const rerun = action(async (s, requestId, input: unknown) => {
  const r = await writeRerun(s, requestId, input)
  if (r.ok) runAfter(s, requestId)
  return result(r, requestId)
})
