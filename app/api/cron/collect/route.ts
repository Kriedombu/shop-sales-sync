// 예약 실행 주소(docs/spec/api.md 「예약 실행 주소」 · README N6 — GET · POST 같은 처리)
// 예약은 큐를 깨우는 계기일 뿐이다: 고객사마다 오늘 몫 작업을 넣고(같은 예약이 두 번 와도 한 벌) 시간 예산 안에서 처리한다
import { createHash, randomUUID, timingSafeEqual } from "node:crypto"
import { runCollect } from "@/lib/collect/run.mjs"
import { prismaFor, readTenants } from "@/lib/db/tenants.mjs"

export const dynamic = "force-dynamic"
// 함수 한도 300초 — 한 실행은 240초가 지나면 새 페이지를 시작하지 않는다
export const maxDuration = 300

const digest = (s: string) => createHash("sha256").update(s).digest()

async function handle(req: Request) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID()
  const reply = (status: number, body: Record<string, unknown>) =>
    Response.json(
      { ...body, requestId },
      { status, headers: { "x-request-id": requestId } },
    )
  const want = process.env.CRON_SECRET ?? ""
  if (!want) return reply(500, { code: "CONFIG" })
  // 상수 시간 비교(길이가 달라도 같은 길이의 해시로 견줌)
  const got = req.headers.get("authorization") ?? ""
  if (!timingSafeEqual(digest(got), digest(`Bearer ${want}`)))
    return reply(401, { code: "UNAUTHENTICATED" })
  const tenants = readTenants().map((t) => t.id)
  const results = await runCollect({
    tenants,
    dbFor: prismaFor,
    kind: "cron",
    requestId,
    scheduleHeader: req.headers.get("user-agent"),
    log: (line) => console.error(line),
  })
  return reply(200, { tenants: results })
}

export const GET = handle
export const POST = handle
