import { defineConfig } from "vitest/config"

// pnpm perf 전용(뒤 순서 14 · 결정 D-049) — 게이트의 시험이 아니다. 실행기 하나를 vitest로 돌리는 까닭은 앱의 TypeScript 읽기 함수를 그대로 부르려고
export default defineConfig({
  test: {
    include: ["scripts/perf/measure.run.mjs"],
    testTimeout: 4 * 3600_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
})
