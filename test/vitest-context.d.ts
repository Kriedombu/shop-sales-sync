// 시험 준비(test/setup/db.mjs)가 넘기는 값의 꼴
import "vitest"

declare module "vitest" {
  export interface ProvidedContext {
    tenantEnv: Record<string, string>
  }
}
