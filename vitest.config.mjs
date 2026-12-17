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
          fileParallelism: false,
          testTimeout: 60000,
          hookTimeout: 180000,
        },
      },
    ],
  },
})
