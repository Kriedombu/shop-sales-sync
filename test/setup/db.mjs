// DB · e2e 시험 앞에 한 번: 시험용 고객사 DB 둘을 새로 만들고(역할 비밀번호는 이번 실행에서만 쓰는 무작위 값)
// 마이그레이션 · 시드를 넣은 뒤 연결 정보를 시험에 넘긴다(inject("tenantEnv")).
import { prepareLocal, TEST_TARGETS } from "../../scripts/db/local.mjs"

/** @param {{ provide: (key: string, value: unknown) => void }} project */
export default async function setup(project) {
  const env = await prepareLocal({ targets: TEST_TARGETS, fresh: true })
  project.provide("tenantEnv", env)
}
