// D12 데이터 접근 층: A 세션으로 B DB에만 있는 작업 ID를 읽으면 「없음」(T-23 일부 · E14)
import { PrismaClient } from "@prisma/client"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { getJob } from "../../lib/data/jobs"

const env = inject("tenantEnv")
const a = new PrismaClient({ datasourceUrl: env.DATABASE_URL_A })
const b = new PrismaClient({ datasourceUrl: env.DATABASE_URL_B })
/** @type {string} */ let jobB

beforeAll(async () => {
  const acc = await b.source_account.findFirstOrThrow()
  const job = await b.collect_job.create({
    data: {
      account_id: acc.id,
      kind: "cron",
      dedupe_key: `cron:test-access:${acc.id}`,
      window_from: new Date(),
      window_to: new Date(),
    },
  })
  jobB = job.id
})
afterAll(async () => {
  await b.collect_job.deleteMany({ where: { id: jobB } })
  await a.$disconnect()
  await b.$disconnect()
})

describe("D12 고객사를 넘는 조회", () => {
  it("B 세션은 자기 작업을 읽음", async () => {
    expect((await getJob({ db: b }, jobB))?.id).toBe(jobB)
  })
  it("A 세션으로 B의 작업 ID → 없음", async () => {
    expect(await getJob({ db: a }, jobB)).toBeNull()
  })
  it("ID 꼴이 아니면 DB에 묻지 않고 없음", async () => {
    expect(await getJob({ db: a }, "1 or 1=1")).toBeNull()
  })
})
