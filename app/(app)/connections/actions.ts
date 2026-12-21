"use server"
// 연결 화면의 Server Actions(docs/spec/api.md 「Server Actions」 · SC-6). 입력에 고객사가 없다 — 세션이 정한다
// 모두 관리자만(E26 — 조회자는 화면에서 비활성 + 서버가 FORBIDDEN). 바꾸는 것은 쓰기 층(lib/ops/sources · files) 한 트랜잭션
// 지금 수집 · 처음부터 다시 받기는 수집 로그와 같은 액션(app/(app)/collect/actions.ts)을 연결 하나로 부른다
import { COPY } from "@/app/copy"
import { action } from "@/lib/auth/guard"
import { invalid } from "@/lib/ops/common"
import {
  addManualRows,
  previewSourceFile,
  uploadSourceFile,
  type FilePreview,
  type Inserted,
} from "@/lib/ops/files"
import { COST_SHEET_MAX_BYTES as FILE_MAX_BYTES } from "@/lib/settings/sheet"
import {
  addFileSource,
  bankAccounts,
  connectBank,
  issueSecret,
  pauseSource,
  reconnectSource,
  resumeSource,
  setAutoPause,
  testConnection,
} from "@/lib/ops/sources"
import { result, runAfter } from "../ops-result"

const R = COPY.screens.connections.reconnect
const A = COPY.screens.connections.addFlow

/** 멈추기(REQ-34 · T-66) — 이미 멈췄으면 그 시각(기록 0줄) */
export const pause = action(async (s, requestId, input: unknown) =>
  result(await pauseSource(s, requestId, input), requestId),
)

/** 다시 켜기 — 연속 실패 0 · 멈춘 곳부터 이어 받음(T-66) */
export const resume = action(async (s, requestId, input: unknown) =>
  result(await resumeSource(s, requestId, input), requestId),
)

/** 저절로 멈춤 기준(REQ-40 · 1-10) */
export const saveThreshold = action(async (s, requestId, input: unknown) =>
  result(await setAutoPause(s, requestId, input), requestId),
)

/** 파일로 넣는 곳 만들기(결정 8-6 ① · REQ-27) — 브랜드 × 종류마다 하나 */
export const addFile = action(async (s, requestId, input: unknown) =>
  result(await addFileSource(s, requestId, input), requestId, {
    file_source_exists: A.file.exists,
  }),
)

/** 시험 연결(REQ-37 · T-69) — 저장 0 · 맞는지만 */
export const testConn = action(async (s, requestId, input: unknown) => {
  const r = await testConnection(s, input)
  return result(r, requestId)
})

/** 다시 연결(REQ-37 · T-69 · E38) — 시험이 맞을 때만 저장 · 인증 거절로 멈춘 작업은 다시 대기 → 같은 함수 안에서 처리 */
export const reconnect = action(async (s, requestId, input: unknown) => {
  const r = await reconnectSource(s, requestId, input)
  if (r.ok && r.data.requeued > 0) runAfter(s, requestId)
  return result(r, requestId, {
    auth: R.testFirst,
    unreachable: R.unreachable,
  })
})

/** 비밀 다시 만들기(협업 J-26) — 모의 판매자 센터가 새 비밀을 한 번 줌 · 우리 자격 증명은 그대로 */
export const newSecret = action(async (s, requestId, input: unknown) => {
  try {
    return result(await issueSecret(s, requestId, input), requestId)
  } catch (e) {
    const code =
      (e as { status?: number; name?: string })?.status ??
      (e as { name?: string })?.name ??
      "unknown"
    console.error(`mock credentials 실패 ${code}`)
    return {
      ok: false as const,
      code: "CONFLICT" as const,
      message: R.rotateErrorHelp,
      requestId,
      reason: "mock_unreachable",
    }
  }
})

const B = A.bank.auth

/** 통장 연결 ③ 인증(SC-6.7) — 빠른조회 자격 증명이 맞으면 계좌 목록(저장 0) */
export const checkBank = action(async (s, requestId, input: unknown) =>
  result(await bankAccounts(s, input), requestId, {
    auth: B.rejected.detail,
    unreachable: B.unreachable.detail,
  }),
)

/** 통장 연결 ④ 연결 — 자격 증명 저장 · 시작일부터 오늘까지 받기 → 같은 함수 안에서 처리 */
export const connectBankAccount = action(
  async (s, requestId, input: unknown) => {
    const r = await connectBank(s, requestId, input)
    if (r.ok && r.data.jobIds.length > 0) runAfter(s, requestId)
    return result(r, requestId, {
      auth: B.rejected.detail,
      unreachable: B.unreachable.detail,
    })
  },
)

/** 올린 파일 → 이름 · 바이트(900KB를 넘으면 읽지 않고 크기 오류로) */
async function fileOf(form: FormData) {
  const f = form.get("file")
  if (!(f instanceof File)) return null
  if (f.size > FILE_MAX_BYTES)
    return { name: f.name, bytes: new Uint8Array(FILE_MAX_BYTES + 1) }
  return { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }
}

/** 파일 미리 보기(SC-6.5 ② — 넣지 않음 · 기록 0) */
export const previewFile = action(async (s, requestId, form: FormData) => {
  const file = await fileOf(form)
  if (!file)
    return result<FilePreview>(
      invalid([{ field: "file", code: "required" }]),
      requestId,
    )
  const r = await previewSourceFile(s, form.get("accountId"), file)
  return { ...result(r, requestId), sheet: "sheet" in r ? r.sheet : undefined }
})

/** 파일 올리기(REQ-27 · T-59 · E36 · E37) — 틀린 줄이 하나라도 있으면 0줄 */
export const uploadFile = action(async (s, requestId, form: FormData) => {
  const file = await fileOf(form)
  if (!file)
    return result<Inserted>(
      invalid([{ field: "file", code: "required" }]),
      requestId,
    )
  const r = await uploadSourceFile(s, requestId, form.get("accountId"), file)
  return {
    ...result(r, requestId),
    sheet: r.sheet,
    lines: r.lines,
  }
})

/** 손 입력(REQ-27) — 1-200줄 · 틀린 칸은 줄 번호와 함께 */
export const addRows = action(async (s, requestId, input: unknown) =>
  result(await addManualRows(s, requestId, input), requestId),
)
