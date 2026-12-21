"use server"
// SC-11 입금 대조 Server Actions(docs/spec/api.md 「입금 대조」 · 공용 문지기 · 입력에 고객사 없음 — 세션이 정한다)
// 모두 관리자만(E54 — 문지기가 거절). 쓰기 층(lib/recon/actions.ts)이 건 행을 잠그고 한 번만 바꾼다(E55) · 다른 고객사의 건은 없음(E57)
// 거절 까닭(409)마다 화면 문구 — 공용 result()는 CONFLICT 문구를 따로 두지 않으므로 여기서 넘긴다
import { revalidatePath } from "next/cache"
import { COPY } from "@/app/copy"
import { action } from "@/lib/auth/guard"
import {
  caseIdOf,
  caseIdOfTxn,
  linkCandidates,
  readCase,
  type LinkCandidate,
} from "@/lib/data/recon"
import { ok, notFound } from "@/lib/ops/common"
import {
  linkRecon as writeLink,
  reopenRecon as writeReopen,
  resolveRecon as writeResolve,
  unlinkRecon as writeUnlink,
} from "@/lib/recon/actions"
import { kstToday } from "@/lib/sales/query"
import type { OpsResult } from "@/lib/ops/common"
import { result, type OpsActionResult } from "../ops-result"

const R = COPY.screens.recon

const REASONS: Record<string, string> = {
  ...R.conflict,
  already: R.already,
}

function done<T>(r: OpsResult<T>, requestId: string) {
  if (r.ok) revalidatePath("/recon")
  return result(r, requestId, REASONS)
}

/** 처리함(T-96) */
export const resolveRecon = action(async (s, requestId, input: unknown) =>
  done(await writeResolve(s, requestId, input), requestId),
)

/** 처리를 되돌림 */
export const reopenRecon = action(async (s, requestId, input: unknown) =>
  done(await writeReopen(s, requestId, input), requestId),
)

/** 손으로 이어 붙이기 — 입금 하나 ↔ 정산서 1 – 10건 · 다시 셈. 다시 셈으로 건이 합쳐지므로 새 건 ID를 돌려줌(서랍이 옮겨 감) */
export const linkRecon = action(
  async (
    s,
    requestId,
    input: unknown,
  ): Promise<OpsActionResult<{ caseId: string | null }>> => {
    const r = await writeLink(s, requestId, input)
    return done(
      r.ok ? ok({ caseId: await caseIdOf(s, r.data.caseKey) }) : r,
      requestId,
    )
  },
)

/** 이어 붙인 것을 떼기 · 다시 셈 — 정산서 쪽 건 ID를 돌려줌(없으면 입금 쪽 · 둘 다 없으면 null) */
export const unlinkRecon = action(
  async (
    s,
    requestId,
    input: unknown,
  ): Promise<OpsActionResult<{ caseId: string | null }>> => {
    const r = await writeUnlink(s, requestId, input)
    if (!r.ok) return done(r, requestId)
    const i = (input ?? {}) as { caseKey?: unknown }
    const byKey =
      typeof i.caseKey === "string" ? await caseIdOf(s, i.caseKey) : null
    return done(
      ok({ caseId: byKey ?? (await caseIdOfTxn(s, r.data.txnId)) }),
      requestId,
    )
  },
)

/** 이어 붙이기 후보 찾기(검색 칸) — 읽기만 하지만 이어 붙이기 단계는 관리자만 열린다 */
export const findLinkCandidates = action(
  async (
    s,
    requestId,
    input: unknown,
  ): Promise<OpsActionResult<LinkCandidate[]>> => {
    const i = (input ?? {}) as Record<string, unknown>
    const id = typeof i.caseId === "string" ? i.caseId : ""
    const q = typeof i.q === "string" ? i.q.trim().slice(0, 50) : ""
    const c = await readCase(s, id, kstToday())
    if (!c) return result(notFound(), requestId)
    return result(ok(await linkCandidates(s, c, q)), requestId)
  },
)
