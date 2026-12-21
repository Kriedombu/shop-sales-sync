import { defineConfig } from "vitest/config"

// pnpm agent:live 전용(뒤 순서 12-G · 시험 T-87) — 게이트의 시험이 아니다. 실제 모델을 부르므로(돈이 듦) 사람이 키를 넣고 돌린다.
// 시험 DB는 db · e2e와 같은 준비(test/setup/db.mjs — 실행마다 새로 만듦)
export default defineConfig({
  test: {
    include: ["test/live/**/*.test.mjs"],
    globalSetup: ["test/setup/db.mjs"],
    fileParallelism: false,
    testTimeout: 240000,
    hookTimeout: 180000,
  },
})
