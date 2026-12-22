// 띄운 앱(next start)을 끄고 **끝날 때까지** 기다린다 — 시험 서버(test/e2e/server.mjs) · 모의 서버(scripts/db/supabase.mjs startMock)가 함께 쓴다.
// 까닭(2026-12-22 R-100): afterAll이 SIGTERM만 보내고 바로 DB를 비우면(TRUNCATE) 아직 도는 서버의 작업(연결 뒤 다시 받기 · runAfter)이
// job_event를 쓰는 중이라 교착(deadlock detected)이 났다(recon-screen 11번 중 5번). 끄기를 기다린 뒤 정리한다 —
// 정리 전에 다른 연결이 놓이기를 기다리는 꼴(GitLab Gitaly MR 4132 · Django #19343)
// 유예(graceMs) 안에 끝나지 않으면 SIGKILL — 끊긴 연결의 트랜잭션은 Postgres가 되돌린다

/**
 * @param {import("node:child_process").ChildProcess} proc
 * @param {{ graceMs?: number }} [o]
 * @returns {Promise<void>}
 */
export function stopProc(proc, { graceMs = 10000 } = {}) {
  if (proc.exitCode !== null || proc.signalCode !== null)
    return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(() => proc.kill("SIGKILL"), graceMs)
    proc.once("exit", () => {
      clearTimeout(timer)
      resolve()
    })
    proc.kill("SIGTERM")
  })
}
