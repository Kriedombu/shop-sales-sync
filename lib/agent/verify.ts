// 답 글 속 숫자가 근거에 있는지(data-model.md agent_run.unverified — 「근거에서 찾지 못한 숫자」).
// 답을 막지 않는다 — 화면이 근거 표 아래에 따로 보인다(모델이 숫자를 지어내도 사람이 알아챌 수 있게).
// - 근거 = 이 실행의 도구 결과에 든 모든 숫자(근거 표 값 · 급증 · 제안 금액 · 비율)
// - 견주지 않는 것: 날짜(2026-12-20 · 12월 20일) · 100 아래 정수(기간 일수 · 건수 · 「7일」 같은 말) · 퍼센트 기준 같은 고정 말(2.5배 · 1만 원)
// - 「만 원」은 × 10,000으로 맞춰 견준다. 소수는 0.05 안이면 같음(비율 반올림)

/** 도구 결과에서 숫자를 모두 모은다 */
export function numbersIn(v: unknown, out: number[] = []): number[] {
  if (typeof v === "number" && Number.isFinite(v)) out.push(v)
  else if (typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v))
    out.push(Number(v))
  else if (Array.isArray(v)) for (const x of v) numbersIn(x, out)
  else if (v && typeof v === "object")
    for (const x of Object.values(v)) numbersIn(x, out)
  return out
}

/** 규칙 글에 늘 나오는 고정 숫자(급증 기준 · 제안 범위) */
const FIXED = [2.5, 10_000, 0.3, 1, 7, 24, 31, 70, 30]

/** 답 글의 숫자 가운데 근거에 없는 것(글 그대로 — 화면에 보임) */
export function unverifiedNumbers(answer: string, toolResults: unknown[]) {
  const known = numbersIn(toolResults)
  const has = (x: number) =>
    FIXED.includes(x) ||
    known.some((k) =>
      Number.isInteger(x) && Number.isInteger(k)
        ? k === x || Math.abs(k) === Math.abs(x)
        : Math.abs(k - x) < 0.05,
    )
  const text = answer
    // 날짜는 견주지 않는다
    .replace(/\d{4}-\d{2}-\d{2}/g, " ")
    .replace(/\d{1,2}\s*월\s*\d{1,2}\s*일/g, " ")
  const out: string[] = []
  for (const m of text.matchAll(/-?\d[\d,]*(?:\.\d+)?(\s*만)?/g)) {
    const raw = m[0].trim()
    const base = Number(raw.replace(/[,\s만]/g, ""))
    if (!Number.isFinite(base)) continue
    const x = m[1] ? base * 10_000 : base
    if (Number.isInteger(x) && Math.abs(x) < 100) continue
    if (!has(x) && !out.includes(raw)) out.push(raw)
  }
  return out
}
