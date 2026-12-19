// 연결 추가 단계 표시(W8c — 맨 위 가로 단계 · 판정 W8-9)
export const ADD_STEPS = (n: number) =>
  ["곳 고르기", "자격 증명 · 시험", "저장"].map((label, i) => ({
    id: String(i),
    label,
    state: (i < n ? "done" : i === n ? "now" : "todo") as
      "done" | "now" | "todo",
  }))
