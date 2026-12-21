// 역할(결정 D-021 · E26)의 시험 공용 값 — 단위 정적 검사와 e2e가 같은 목록을 본다

/** 조회자도 부를 수 있는 Server Action(`action(fn, { viewer: true })`). 나머지는 모두 관리자만
 *  saveTiles — 내 통합 매출 타일 · markRead — 내 알림 읽음 표시(SC-8 · 둘 다 내 것만 바꿈) ·
 *  askAgent · readAgentRun — AI 질문 · 그 실행 읽기(뒤 순서 12 — 조회자도 묻는다 · 승인 · 거절 · 결과 확인은 관리자만) */
export const VIEWER_ACTIONS = [
  "saveTiles",
  "markRead",
  "askAgent",
  "readAgentRun",
]
