import { defineConfig } from "vitest/config"

// pnpm sql:plans 전용(먼저 순서 10) — 게이트의 시험이 아니다. 실행기 하나를 vitest로 돌리는 까닭은 앱의 TypeScript 읽기 함수를 그대로 부르려고
export default defineConfig({
  test: {
    include: ["scripts/sql/plans.run.mjs"],
    testTimeout: 1800000,
    hookTimeout: 120000,
    fileParallelism: false,
  },
})
