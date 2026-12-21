// 수집 흐름의 정한 값 — docs/spec/README.md 「이 문서가 정한 값」 · exceptions.md 「재시도 규칙」 · data-model.md 「쓰기 순서」.
// 값을 바꾸면 그 문서들을 함께 고친다

/** 재시도 간격(분) — 1번째 실패 뒤 1분 · 2번째 5분 · 3번째 30분 · 4번째 2시간 · 5번째 실패면 끝내 실패 */
export const RETRY_DELAYS_MIN = [1, 5, 30, 120]
export const MAX_ATTEMPTS = 5

/** 요청 타임아웃 · 요청 안 재시도(5xx · 타임아웃 · 연결 오류) */
export const REQUEST_TIMEOUT_MS = 10_000
export const IN_REQUEST_RETRY_MS = [1_000, 3_000]

/** 호출 제한: Retry-After가 이 값 이하이고 예산이 남으면 기다림 · 한 페이지에 이 횟수까지 */
export const RATE_WAIT_MAX_SEC = 10
export const RATE_WAITS_PER_PAGE = 3
/** 기다린 뒤에도 남아야 하는 예산 */
export const RATE_WAIT_MARGIN_MS = 10_000
/** 길게 미룰 때 최소 간격 */
export const RATE_DEFER_MIN_SEC = 60

/** 한 실행: 함수 한도 300초 · 240초가 지나면 새 페이지를 시작하지 않음 */
export const RUN_LIMIT_SEC = 300
export const PAGE_START_LIMIT_MS = 240_000
/**
 * 고객사 안 작업 수 = 고객사의 계정 수(브랜드 2 × (판매 · 광고 6곳 + 정산서 4곳) + 은행 1 — 뒤 순서 13 · 결정 D-047).
 * 예약 한 번이 넣는 작업이 한 실행 안에 모두 들어가야 함(작으면 남은 작업이 다음 실행까지 대기 — 시험 unit/collect-static이 시드 계정 수와 견줌)
 */
export const JOBS_PER_RUN = 21

/** 임대 6분(한 실행 한도보다 길게) */
export const LEASE_SEC = 360

/** 페이지 트랜잭션 — 클라이언트 쪽(Prisma) 한도와 DB 쪽 한도. DB 쪽 한도는 작업자가 멈춰도 잠금을 풀게 한다(결정 D-013) */
export const TX_CLIENT = { timeout: 15_000, maxWait: 5_000 }
export const LOCK_TIMEOUT = "5s"
export const IDLE_IN_TX_TIMEOUT = "15s"
export const TX_TIMEOUT = "20s"

/** 다시 받는 범위: 오늘을 넣어 지난 7일(한국 날짜) · 수정 시각 증분 채널은 마지막 반영 시각 − 5분 */
export const WINDOW_DAYS = 7
export const INCREMENTAL_REWIND_MS = 5 * 60_000
/** 오프셋 채널(모의몰 O)의 겹침 — 한 장 100건 중 20건(api.md · T-21). 첫 응답과 끝 응답의 total이 이보다 많이 줄면 possible_gap */
export const OFFSET_OVERLAP = 20

/** 커서 만료(모의몰 C)로 처음부터 다시 받기는 한 작업에 한 번 */
export const CURSOR_RESTARTS = 1
/** 같은 페이지 중복 응답: 같은 요청을 한 번 더 */
export const DUPLICATE_PAGE_RETRIES = 1

/** 매체 G 갱신 임대: 갱신 요청(타임아웃 10초 × 3 + 호출 제한 기다림)보다 길게 · 남이 갱신 중이면 이 간격으로 다시 봄 */
export const REFRESH_LEASE_SEC = 90
export const REFRESH_POLL_MS = 100
