// 한 시험 안에서 경우를 차례로 도는 e2e 시험의 제한 시간(R-352)
// 숫자 하나로 고정하면 목록(견본 쪽 · 상태 · 폭 · 색)이 늘 때 따라가지 못한다 — 견본 쪽 198개를 쪽당 1.2초로 돌아
// 합 239초가 고정 240초에 닿았다(T-45). 그래서 경우 수 × 경우당 예산으로 셈한다. 막는 검사: test/unit/e2e-budget.test.mjs

/** 경우 하나에 주는 예산(잰 값: 견본 쪽 가장 긴 것 2.8초 · 폭 × 색 견본 한 칸 평균 약 2 – 3초 — 3배 넘는 여유) */
export const PER_CASE_MS = 10000
/** 경우와 따로 드는 몫(띄우기 · 로그인 · 앞 준비 — 잰 값: 수집 셋을 앞에 도는 시험 약 20초) */
export const SETUP_MS = 60000

/**
 * vitest `it(이름, caseBudget(n), 함수)`의 옵션
 * @param {number} cases 이 시험이 차례로 도는 경우 수(목록 길이의 곱)
 * @param {number} [per] 경우당 예산(ms)
 */
export const caseBudget = (cases, per = PER_CASE_MS) => ({
  timeout: SETUP_MS + Math.ceil(cases) * per,
})
