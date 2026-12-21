// 연결 추가 단계 표시(W8c — 맨 위 가로 단계 · 판정 W8-9)
export const ADD_STEPS = (n: number) =>
  ["곳 고르기", "자격 증명 · 시험", "저장"].map((label, i) => ({
    id: String(i),
    label,
    state: (i < n ? "done" : i === n ? "now" : "todo") as
      "done" | "now" | "todo",
  }))

// SC-6.7 통장 연결(W13e) — 종류 「은행 통장」을 고르면 같은 단계 줄의 이름이 바뀜(SC-6.1과 일관 · 「없음」 13/15와 갈림 → 판정 W13-19)
export const BANK_STEPS = (n: number) =>
  ["곳 고르기", "은행", "인증", "계좌 · 기간"].map((label, i) => ({
    id: String(i),
    label,
    state: (i < n ? "done" : i === n ? "now" : "todo") as
      "done" | "now" | "todo",
  }))
