// 시험이 띄우는 셸 실행기(scripts/*.sh)에 넘길 환경(R-363).
// 고치기 전: 단위 시험이 `...process.env`를 그대로 넘겨, 게이트(verify 실행기) 안에서 돌면 실행기가 내보낸 제어 변수(BROWSER_LOCK_HELD=1)를
// 물려받아 자물쇠 시험이 「이미 쥐었음」으로 보고 기다리지 않았다 — 혼자 돌리면 초록 · 게이트 안에서만 빨강(2026-12-26 다시 배포)

/** 실행기가 스스로 내보내거나 읽는 제어 변수 — 시험이 띄우는 실행기에 물려주지 않음 */
export const RUNNER_CONTROL = [
  "BROWSER_LOCK_HELD",
  "BROWSER_LOCK",
  "SSS_NO_NOTIFY",
  "OVERLAP_FILE",
  "OVERLAP_EVERY",
  "OVERLAP_MIN_SECS",
  "PROC_DIR",
  "LEFTOVER",
  "VERIFY_OUT_DIR",
  "RELEASE_OUT_DIR",
  "RELEASE_NOW_FILE",
]
/** 실행기가 내보내도 물려받아 괜찮은 일반 값(시험 DB 주소 · 색 끔) */
export const RUNNER_INHERIT_OK = ["NO_COLOR", "DATABASE_URL_TEST"]

/**
 * 제어 변수를 지운 지금 환경 + 덧붙일 값
 * @param {Record<string, string>} [extra]
 * @returns {NodeJS.ProcessEnv}
 */
export function cleanEnv(extra = {}) {
  /** @type {NodeJS.ProcessEnv} */
  const env = { ...process.env }
  for (const k of RUNNER_CONTROL) delete env[k]
  return { ...env, ...extra }
}
