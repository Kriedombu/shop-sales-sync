// 시안 상태 8종 — 검수 기준의 여덟 상태(docs/화면-정리.md 「상태 8종」 · docs/spec/screens.md 「상태 명세」).
// 주소의 ?state=로 바꿔 본다. 「기본」은 명세의 「성공 + 경고」(숫자는 보이되 위에 경고 띠)다
export const VIEW_STATES = [
  "base",
  "empty",
  "loading",
  "success",
  "rejected",
  "error",
  "forbidden",
  "many",
  "long",
] as const

export type ViewState = (typeof VIEW_STATES)[number]

export const VIEW_STATE_NAME: Record<ViewState, string> = {
  base: "기본(성공 + 경고)",
  empty: "빈",
  loading: "로딩",
  success: "성공",
  rejected: "거절",
  error: "오류",
  forbidden: "권한 없음",
  many: "많음",
  long: "긴 문자열",
}

export const viewStateOf = (v: string | string[] | null | undefined) =>
  (VIEW_STATES as readonly string[]).includes(String(v))
    ? (v as ViewState)
    : "base"

export type SearchParams = Promise<Record<string, string | string[]>>
