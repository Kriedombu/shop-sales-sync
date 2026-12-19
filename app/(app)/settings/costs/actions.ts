"use server"
// SC-7 비용 · 목표의 Server Actions(docs/spec/api.md 「Server Actions」) — 관리자만(E26). 입력에 고객사가 없다
// 한 줄 쓰기(setCost · setTarget)는 화면이 부르지 않아 액션으로 내보내지 않는다 — 빌드에 없는 액션은 조회자 거절 시험(e2e D12)이 닿지 못함
import { action, type ActionResult } from "@/lib/auth/guard"
import { COPY } from "@/app/copy"
import {
  setCosts as writeCosts,
  setTargets as writeTargets,
  type WriteResult,
} from "@/lib/settings/write"
import { readCostSheet, type SheetError } from "@/lib/settings/sheet"
import type { FieldError } from "@/lib/settings/rules"

type Extra = { errors?: FieldError[]; sheet?: SheetError; lines?: number[] }

/** 쓰기 층 결과 → 액션 결과(틀린 칸은 data가 아니라 errors로) */
function result<T>(
  r: WriteResult<T>,
  requestId: string,
): ActionResult<T> & Extra {
  if (r.ok) return { ok: true, data: r.data, requestId }
  return {
    ok: false,
    code: r.code,
    message: r.code === "INVALID" ? COPY.error.invalid : COPY.error.notFound,
    requestId,
    errors: r.errors,
  }
}

/** 표의 저장 하나(바꾼 줄 모두 한 트랜잭션) */
export const setCosts = action(async (s, requestId, input: unknown) =>
  result(await writeCosts(s, requestId, input), requestId),
)

/**
 * 엑셀 · CSV로 한꺼번에 넣기(W7-2 · D-022). 본문 FormData: kind · file.
 * 파일을 읽지 못하면 sheet에 까닭 · 줄이 틀리면 errors의 row와 같은 차례로 lines에 파일 줄 번호
 */
export const importCosts = action(
  async (
    s,
    requestId,
    form: FormData,
  ): Promise<ActionResult<{ count: number }> & Extra> => {
    const file = form instanceof FormData ? form.get("file") : null
    if (!(file instanceof File))
      return {
        ok: false,
        code: "INVALID",
        message: COPY.error.invalid,
        requestId,
        sheet: "read",
      }
    const sheet = await readCostSheet(
      file.name,
      new Uint8Array(await file.arrayBuffer()),
    )
    if (!sheet.ok)
      return {
        ok: false,
        code: "INVALID",
        message: COPY.error.invalid,
        requestId,
        sheet: sheet.error,
      }
    const r = result(
      await writeCosts(s, requestId, {
        kind: form.get("kind"),
        via: "file",
        rows: sheet.lines,
      }),
      requestId,
    )
    return r.ok ? r : { ...r, lines: sheet.lines.map((l) => l.line) }
  },
)

/** 목표 넣기 양식(한 브랜드 · 달의 세 지표 — 한 트랜잭션) */
export const setTargets = action(async (s, requestId, input: unknown) =>
  result(await writeTargets(s, requestId, input), requestId),
)
