#!/usr/bin/env node
// 고객사 하나의 큐를 한 번 돈다(로컬 확인 · 자식 프로세스 사고 시험이 쓴다 — 결정 5-2 ①).
// 쓰는 법: node scripts/collect-once.mjs <고객사> [작업자 이름]
// 환경 변수: TENANTS · DATABASE_URL_<X> · DIRECT_URL_<X> · MOCK_BASE_URL. 결과는 JSON 한 줄 · 종료 코드 0 성공 · 1 실패
import { randomUUID } from "node:crypto"
import { runContext, runTenant } from "../lib/collect/run.mjs"
import { disconnectAll, prismaFor } from "../lib/db/tenants.mjs"

const tenant = process.argv[2]
if (!tenant) {
  console.error("쓰는 법: node scripts/collect-once.mjs <고객사> [작업자 이름]")
  process.exit(2)
}
const requestId = `once-${randomUUID()}`
try {
  const r = await runTenant(
    runContext(prismaFor(tenant), tenant, requestId, {
      workerId: process.argv[3],
    }),
  )
  console.log(JSON.stringify({ tenant, requestId, ...r }))
  await disconnectAll()
} catch (e) {
  const code =
    /** @type {any} */ (e)?.code ?? /** @type {any} */ (e)?.name ?? "unknown"
  console.error(`collect-once 실패 ${code}`)
  process.exitCode = 1
}
