import { defineConfig } from "vitest/config"

// unit: DB 없이 · db · e2e: 시험 앞에 고객사 DB 둘을 새로 만든다(test/setup/db.mjs) · 같은 DB를 쓰므로 파일을 차례로 돈다
export default defineConfig({
  test: {
    testTimeout: 60000,
    hookTimeout: 120000,
    projects: [
      { test: { name: "unit", include: ["test/unit/**/*.test.{mjs,ts,tsx}"] } },
      {
        test: {
          name: "db",
          include: ["test/db/**/*.test.{mjs,ts,tsx}"],
          globalSetup: ["test/setup/db.mjs"],
          fileParallelism: false,
          testTimeout: 60000,
          hookTimeout: 120000,
        },
      },
      {
        test: {
          name: "e2e",
          include: ["test/e2e/**/*.test.{mjs,ts,tsx}"],
          globalSetup: ["test/setup/db.mjs"],
          // 시험이 실패하면 사고 스위치를 그 시험 시작 때 모양으로(R-361 — 끊긴 시험의 스위치가 다음 시험으로 번지지 않게)
          setupFiles: ["test/setup/e2e-each.mjs"],
          fileParallelism: false,
          testTimeout: 60000,
          hookTimeout: 180000,
        },
      },
    ],
  },
})
