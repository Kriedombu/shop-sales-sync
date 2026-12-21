// 공개 배포에는 실제 AI 모드를 넣지 않는다(docs/spec/api.md 「AI 에이전트」 모드 · 뒤 순서 12).
// Vercel 운영 환경 변수에 AI_MODE · ANTHROPIC_API_KEY가 있으면 거절한다 — 배포(pnpm deploy:prod) 앞 · 환경 값 넣기(pnpm deploy:env) 뒤에 부른다.
// 값은 읽지 않는다(`vercel env ls`는 이름만 보임 · 비밀 값은 가려져 나옴) — 이름만 견준다
import { spawnSync } from "node:child_process"
import { join } from "node:path"

/** 공개 배포에 있으면 안 되는 이름 */
export const FORBIDDEN_ENV = ["AI_MODE", "ANTHROPIC_API_KEY"]

/**
 * `vercel env ls` 출력에서 변수 이름만
 * @param {string} out
 */
export function envNames(out) {
  /** @type {string[]} */
  const names = []
  for (const line of out.split("\n")) {
    const m = /^\s*([A-Z][A-Z0-9_]*)\s+\S/.exec(line)
    if (m && !names.includes(m[1])) names.push(m[1])
  }
  return names
}

/**
 * 금지 이름 판정
 * @param {string[]} names
 */
export function aiModeCheck(names) {
  const found = FORBIDDEN_ENV.filter((n) => names.includes(n))
  return {
    ok: found.length === 0,
    line:
      found.length === 0
        ? "✓ 실제 AI 모드 값 없음(AI_MODE · ANTHROPIC_API_KEY)"
        : `✗ 공개 배포에 실제 AI 모드 값이 있음: ${found.join(" · ")} — vercel env rm <이름> production 으로 지운 뒤 다시`,
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ROOT = join(import.meta.dirname, "../..")
  const r = spawnSync("vercel", ["env", "ls", "production"], {
    cwd: ROOT,
    encoding: "utf8",
  })
  if (r.status !== 0) {
    console.log(
      `✗ 운영 환경 변수 목록을 읽지 못함 — 종료 코드 ${r.status}(실제 AI 모드 값 확인 못 함)`,
    )
    process.exitCode = 1
  } else {
    const c = aiModeCheck(envNames(`${r.stdout ?? ""}`))
    console.log(c.line)
    process.exitCode = c.ok ? 0 : 1
  }
}
