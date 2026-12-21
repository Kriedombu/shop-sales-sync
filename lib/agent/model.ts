// 에이전트 모델 층(docs/spec/api.md 「모델 호출(실제 모드)」) — 모의 · 실제가 같은 꼴(Messages API 응답 꼴)로 답한다.
// 고리(lib/agent/loop.ts)는 어느 쪽인지 모르고 stop_reason · 내용 블록만 본다(모의도 같은 도구 고리를 탐)
// - 실제: AI_MODE=live일 때만. 키(ANTHROPIC_API_KEY)는 서버에만 있고 응답 · 화면 · 로그로 나가지 않는다.
//   키가 없으면 실행이 model_auth로 실패한다 — 모의로 몰래 바꾸지 않는다(원문 2장 5번 · E41)
// - 모델 claude-opus-5-5 · effort medium(명시) · 생각은 켠 채(이 모델은 끌 수 없음 — thinking을 보내지 않으면 켜짐) ·
//   max_tokens 16,000 · 거절 대비 서버 쪽 대체 모델(fallbacks "default" · 베타 server-side-fallback-2026-07-01) ·
//   tool_choice auto(이 모델은 강제 호출이면 400) · SDK 재시도는 기본(2번)
import Anthropic from "@anthropic-ai/sdk"
import type {
  BetaContentBlock,
  BetaMessageParam,
  BetaToolUnion,
} from "@anthropic-ai/sdk/resources/beta/messages/messages"
import { LIVE_MODEL, MAX_TOKENS } from "./config.mjs"

export type Usage = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens?: number | null
  cache_creation_input_tokens?: number | null
}

/** 모델 한 번의 답(Messages API 응답에서 고리가 쓰는 칸) */
export type ModelReply = {
  stopReason: string | null
  /** 다음 요청에 그대로 다시 넣는다(생각 블록 포함 — 이 모델은 생각을 이어 씀) */
  content: BetaContentBlock[]
  usage: Usage
  model: string | null
}

export type ModelRequest = {
  system: string
  messages: BetaMessageParam[]
  tools: readonly BetaToolUnion[]
}

export type Model = {
  mode: "mock" | "live"
  name: string | null
  call: (req: ModelRequest, signal: AbortSignal) => Promise<ModelReply>
}

/** 실행 오류 유형(data-model.md agent_run.error_type) */
export type RunError =
  | "model_auth"
  | "model_rate_limited"
  | "model_unavailable"
  | "model_error"
  | "refusal"
  | "truncated"
  | "too_many_steps"
  | "timeout"
  | "tool_error"

/** 실제 모델(Claude API) */
export function liveModel(
  apiKey: string | undefined,
  opts: { baseURL?: string; fetch?: typeof fetch } = {},
): Model {
  return {
    mode: "live",
    name: LIVE_MODEL,
    call: async (req, signal) => {
      if (!apiKey) throw new MissingKey()
      const client = new Anthropic({
        apiKey,
        ...(opts.baseURL ? { baseURL: opts.baseURL } : {}),
        ...(opts.fetch ? { fetch: opts.fetch } : {}),
      })
      const r = await client.beta.messages.create(
        {
          model: LIVE_MODEL,
          max_tokens: MAX_TOKENS,
          output_config: { effort: "medium" },
          system: [
            {
              type: "text",
              text: req.system,
              cache_control: { type: "ephemeral" },
            },
          ],
          tools: [...req.tools],
          tool_choice: { type: "auto" },
          messages: req.messages,
          fallbacks: "default",
          betas: ["server-side-fallback-2026-07-01"],
        },
        { signal },
      )
      return {
        stopReason: r.stop_reason,
        content: r.content,
        usage: r.usage,
        model: r.model,
      }
    },
  }
}

/** AI_MODE=live인데 키가 없음 → model_auth */
export class MissingKey extends Error {
  constructor() {
    super("ANTHROPIC_API_KEY가 없음")
    this.name = "MissingKey"
  }
}

/** SDK 오류 → 실행 오류 유형(키 · 본문은 남기지 않음) */
export function modelErrorType(e: unknown): RunError {
  if (e instanceof MissingKey) return "model_auth"
  if (e instanceof Anthropic.APIUserAbortError) return "timeout"
  if (
    e instanceof Anthropic.AuthenticationError ||
    e instanceof Anthropic.PermissionDeniedError
  )
    return "model_auth"
  if (e instanceof Anthropic.RateLimitError) return "model_rate_limited"
  if (
    e instanceof Anthropic.APIConnectionError ||
    e instanceof Anthropic.InternalServerError ||
    (e instanceof Anthropic.APIError &&
      typeof e.status === "number" &&
      (e.status === 529 || e.status >= 500))
  )
    return "model_unavailable"
  return "model_error"
}

/** 서버 환경 변수로 모드를 고른다(AI_MODE=live만 실제 — 그 밖은 모의) */
export function aiMode(
  env: Record<string, string | undefined> = process.env,
): "mock" | "live" {
  return env.AI_MODE === "live" ? "live" : "mock"
}
