// 먼저 순서 8 쓰기 층의 공용 꼴(docs/spec/api.md 「Server Actions」 · data-model.md 「사람 · 세션」)
// - 세션의 DB만 쓴다(고객사 인자 없음) · 바꾸는 것은 같은 트랜잭션에 사람 행동 기록 한 줄 · 거절은 변경 0건 · 기록 0건
// - 역할 확인은 공용 문지기 action()이 한다(여기는 역할을 보지 않음)
import type { Prisma } from "@prisma/client"
import type { Session } from "../auth/session-core"
import type { FieldError } from "../settings/rules"

export type Tx = Prisma.TransactionClient
export type Who = Pick<Session, "db" | "operatorId" | "tenant">

export type OpsResult<T> =
  | { ok: true; data: T }
  | {
      ok: false
      code: "INVALID" | "NOT_FOUND" | "CONFLICT"
      reason?: string
      errors?: FieldError[]
    }

export const ok = <T>(data: T) => ({ ok: true, data }) as const
export const invalid = (errors: FieldError[], reason?: string) =>
  ({ ok: false, code: "INVALID", errors, reason }) as const
export const notFound = () => ({ ok: false, code: "NOT_FOUND" }) as const
export const conflict = (reason?: string) =>
  ({ ok: false, code: "CONFLICT", reason }) as const

export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string =>
  typeof v === "string" && UUID.test(v)

/** 사람 행동 기록 한 줄(같은 트랜잭션) */
export async function logAction(
  tx: Tx,
  who: Pick<Who, "operatorId">,
  requestId: string,
  kind: string,
  detail: Record<string, unknown>,
) {
  await tx.$executeRaw`
    INSERT INTO operator_action (operator_id, occurred_at, request_id, kind, detail)
    VALUES (${who.operatorId}, clock_timestamp(), ${requestId}, ${kind}, ${JSON.stringify(detail)}::jsonb)`
}

/** 작업 사건 한 줄(사람이 일으킨 것 — 임대 번호 · 시도는 그 작업의 지금 값 · 발생 시각은 clock_timestamp — R-325) */
export async function jobEvent(
  tx: Tx,
  who: Pick<Who, "tenant">,
  requestId: string,
  job: { id: string; lease_no: number; attempts: number },
  type: string,
  detail: Record<string, unknown> = {},
) {
  await tx.$executeRaw`
    INSERT INTO job_event (occurred_at, request_id, tenant, job_id, lease_no, type, error_type, attempts, detail)
    VALUES (clock_timestamp(), ${requestId}, ${who.tenant}, ${job.id}::uuid, ${job.lease_no}, ${type}::job_event_type, NULL,
      ${job.attempts}, ${JSON.stringify(detail)}::jsonb)`
}

/** JSON 값이 같은지(객체 키 순서 무관 — PostgreSQL jsonb는 키를 길이 · 글자 순으로 다시 늘어놓아 돌려준다) */
export function sameJson(a: unknown, b: unknown): boolean {
  const canon = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canon)
      : v !== null && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, canon((v as Record<string, unknown>)[k])]),
          )
        : v
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b))
}
