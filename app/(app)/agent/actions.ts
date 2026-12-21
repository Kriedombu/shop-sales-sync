"use server"
// AI 질문 · 승인형 에이전트의 Server Actions(docs/spec/api.md 「AI 에이전트」 · 공용 문지기 · 입력에 고객사 없음)
// - askAgent · readAgentRun은 조회자도 한다. 승인 · 거절 · 결과 확인은 관리자만(E45 — 문지기가 거절 · 쓰기 층이 다시 봄)
// - askAgent는 실행 한 줄을 만들고 바로 응답한 뒤, 같은 함수 실행 안에서 after()로 고리를 돈다(README N2와 같은 꼴)
// - 모드는 서버 환경 변수로만 정한다(AI_MODE=live만 실제) — 화면 입력으로 바꾸지 못함
import { after } from "next/server"
import { COPY } from "@/app/copy"
import { action, type ActionResult } from "@/lib/auth/guard"
import { runAgent } from "@/lib/agent/loop"
import { mediaHttp } from "@/lib/agent/media.mjs"
import { aiMode, liveModel } from "@/lib/agent/model"
import { mockModel } from "@/lib/agent/mock-model"
import {
  approveProposal as writeApprove,
  recheckProposal as writeRecheck,
  rejectProposal as writeReject,
  type DecideResult,
} from "@/lib/agent/proposals"
import { readRun, startRun } from "@/lib/agent/runs"
import { kstToday } from "@/lib/sales/query"
import { result } from "../ops-result"

const A = COPY.screens.agent

/** 질문 → 실행 ID(고리는 after()) */
export const askAgent = action(
  async (s, requestId, input: unknown) => {
    const mode = aiMode()
    const today = kstToday()
    const model =
      mode === "live"
        ? liveModel(process.env.ANTHROPIC_API_KEY)
        : mockModel(today)
    const r = await startRun(s, requestId, input, mode, model.name)
    if (r.ok)
      after(async () => {
        try {
          await runAgent(s.db, r.data.runId, {
            model,
            http: mediaHttp(),
            today,
          })
        } catch (e) {
          // 로그에는 오류 코드만(키 · 질문 · 본문은 남기지 않음)
          console.error(
            `agent ${r.data.runId} 처리 실패 ${(e as { name?: string })?.name ?? "unknown"}`,
          )
        }
      })
    return result(r, requestId, {
      too_many: A.input.tooMany,
      too_long: A.input.tooLong,
    })
  },
  { viewer: true },
)

/** 실행 한 건 읽기(다른 고객사 · 없음 → NOT_FOUND) */
export const readAgentRun = action(
  async (s, requestId, input: unknown) =>
    result(
      await readRun(s.db, (input as { runId?: unknown } | null)?.runId),
      requestId,
    ),
  { viewer: true },
)

/** 쓰기 층 결정 결과 → 화면 결과 */
function decided<T>(r: DecideResult<T>, requestId: string): ActionResult<T> {
  if (r.ok) return { ok: true, data: r.data, requestId }
  const message =
    r.code === "FORBIDDEN"
      ? COPY.error.forbidden
      : r.code === "NOT_FOUND"
        ? COPY.error.notFound
        : r.code === "CONFLICT"
          ? A.proposal.already
          : COPY.error.invalid
  return {
    ok: false,
    code: r.code,
    message,
    requestId,
    ...(r.reason ? { reason: r.reason } : {}),
  } as ActionResult<T>
}

/** 승인 → 매체 예산 바꾸기(관리자만) */
export const approveProposal = action(async (s, requestId, input: unknown) =>
  decided(await writeApprove(s, requestId, input, mediaHttp()), requestId),
)

/** 거절(관리자만 · 매체를 부르지 않음) */
export const rejectProposal = action(async (s, requestId, input: unknown) =>
  decided(await writeReject(s, requestId, input), requestId),
)

/** 결과 확인(관리자만 · 결과 모름만) */
export const recheckProposal = action(async (s, requestId, input: unknown) =>
  decided(await writeRecheck(s, requestId, input, mediaHttp()), requestId),
)
