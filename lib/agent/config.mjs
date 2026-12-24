// 에이전트(뒤 순서 12 · docs/spec/api.md 「AI 에이전트」)의 한도와 기준 — 화면 문구 · 시험이 같은 값을 쓴다

/** 실제 모드 모델(명세) */
export const LIVE_MODEL = "claude-opus-5-5"
/** 모델 한 번의 출력 한도 */
export const MAX_TOKENS = 16_000
/** 한 실행의 모델 왕복 한도(넘으면 too_many_steps) */
export const MAX_ROUNDS = 8
/** 한 실행의 전체 시간 한도(넘으면 timeout — SDK 요청 시간 한도와 따로 잰다) */
export const RUN_LIMIT_MS = 60_000
/** 질문 길이 */
export const QUESTION_MAX = 500
/** 담당자마다 1분에 물을 수 있는 수(E49) */
export const ASKS_PER_MINUTE = 5
/** 거절 까닭 길이 */
export const NOTE_MAX = 200
/** 제안 까닭 길이(모델이 쓰는 글) */
export const REASON_MAX = 300
/** 읽기 도구의 기간 한도(일) */
export const METRIC_MAX_DAYS = 31
/** 한 대화에서 모델에 다시 넣는 앞 질문 · 답의 수 */
export const HISTORY_TURNS = 5
/** 에이전트 기록 목록 한 쪽 줄 수(명세 SC-10 「30줄씩」) */
export const HISTORY_PAGE = 30

/** 급증 기준(결정 12-3): 그날 광고비 ≥ 앞 7일 평균 × 2.5 그리고 ≥ 1만 원 */
export const SPIKE = { days: 7, ratioNum: 5, ratioDen: 2, minWon: 10_000 }

/** 제안 범위: 지금 예산의 0.3배 이상 1배 이하 · 1만 원 단위 */
export const PROPOSAL = {
  minNum: 3,
  minDen: 10,
  stepWon: 10_000,
  ttlMs: 24 * 3600_000,
}

/** 예산을 바꿀 수 있는 곳(매체 G · M — 모의 서버 예산 API) */
export const BUDGET_SOURCES = /** @type {const} */ (["ad-g", "ad-m"])

/**
 * 실행 한 건의 머리 배지가 따르는 제안 — 이 실행이 만든 첫 제안(목록 lib/agent/history.ts의 「제안」 칸과 같은 기준).
 * 같은 캠페인 대기 제안이라 다시 보인 다른 실행의 제안은 세지 않는다(블랙박스 1회차 — 목록 「실행됨」 · 서랍 「만료」 · R-332)
 * @template {{ runId: string }} P
 * @param {{ id: string, proposals: P[] }} run
 * @returns {P | undefined}
 */
export const ownProposal = (run) =>
  run.proposals.find((p) => p.runId === run.id)
