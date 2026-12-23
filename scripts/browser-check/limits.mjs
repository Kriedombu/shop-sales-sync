// 브라우저 점검의 판정 — 결함 줄 가운데 「알려진 한계」(결정 · 재현 기록에 까닭을 적은 것)는 줄 모양이 그대로일 때만
// 「한계」로 바꿔 종료 코드에서 뺀다. 모양이 달라지면(새 화면 · 다른 수치) 다시 결함으로 남는다.
// LIMITS=0이면 한계를 쓰지 않는다(전체 보기 · 위반 주입). 앞 회차 점검(백엔드 잎 scripts/verify-w7/limits.mjs)의 꼴

/** @typedef {"통과" | "결함" | "확인 못 함" | "관찰" | "한계"} Verdict */
/** @typedef {{ id: string, engine: string, verdict: Verdict, detail: string }} Result */

/**
 * 알려진 한계 — id(점검 이름 앞부분) · 엔진(없으면 모두) · 결함 줄이 맞아야 할 꼴 · 근거
 * @type {{ id: string, engine?: string, match: RegExp, why: string }[]}
 */
export const KNOWN_LIMITS = [
  {
    id: "7 키보드 — 열자마자 Tab",
    match: /창이 보인 뒤 초점이 들어가기 전 Tab이 창 밖/,
    why: "kui 입력 창 · 서랍은 보인 뒤 0.03 – 0.14초 지나 초점을 창 안으로 옮긴다 — 그 틈의 Tab · 협업 요청 K-20",
  },
  {
    id: "7 키보드 — 창",
    match:
      /^확인 창 「[^」]+」[^:]*: 연 것 .* · 열면 초점이 창 안 true · Tab이 창 안 true · Esc로 닫힘 false(?: 〔[^〕]*〕)? · 닫힌 뒤 초점이 연 단추 true$/,
    why: "kui ConfirmDialog는 Esc로 닫히지 않음(isKeyboardDismissDisabled) · 협업 요청 K-21",
  },
  {
    // 내용이 안 보여도 까닭 안내가 보일 때만 — 안내가 없으면 결함
    id: "14 자바스크립트 꺼짐",
    match:
      /^로그인\(HTML 폼\) 됨 · 내용이 안 보임 \d+곳: .* · JS 필요 안내 보임 true$/,
    why: "로그인한 화면은 JS가 필요한 화면으로 두고 셸에 <noscript> 안내 — 협업 요청 H-24 판정 전 기본안(C6)",
  },
  {
    // 크기가 14px 한 가지일 때만 — 앱이 다른 크기(12px 등)를 넣으면 결함으로 남는다
    id: "16 아이폰 입력 칸",
    engine: "webkit",
    match: /^보이는 칸 \d+ 가운데 16px 미만 \d+\(14px\) — /,
    why: "kui compact 밀도 입력 글자 토큰 --kui-i-fs 14px — 터치 화면 예외 없음 · 협업 요청 K-22",
  },
]

/**
 * @param {string} id @param {string} engine @param {Verdict} verdict @param {string} detail
 * @param {{ known?: typeof KNOWN_LIMITS, useLimits?: boolean }} [opts]
 * @returns {{ verdict: Verdict, detail: string }}
 */
export function classify(id, engine, verdict, detail, opts = {}) {
  const known = opts.known ?? KNOWN_LIMITS
  const useLimits = opts.useLimits ?? process.env.LIMITS !== "0"
  if (verdict !== "결함" || !useLimits) return { verdict, detail }
  const k = known.find(
    (x) =>
      id.startsWith(x.id) &&
      (!x.engine || x.engine === engine) &&
      x.match.test(detail),
  )
  return k
    ? { verdict: "한계", detail: `${detail} — 알려진 한계(${k.why})` }
    : { verdict, detail }
}

/** 결함 · 확인 못 함이 하나라도 있으면 1 @param {Result[]} results */
export function exitCode(results) {
  return results.some((r) => r.verdict === "결함" || r.verdict === "확인 못 함")
    ? 1
    : 0
}

/**
 * 점검 × 엔진 표(마크다운). 칸에는 판정 · 줄이 여럿이면 판정별 수
 * @param {Result[]} results @param {string[]} engines
 */
export function table(results, engines) {
  const ids = [...new Set(results.map((r) => r.id))]
  const cell = (/** @type {string} */ id, /** @type {string} */ e) => {
    const rs = results.filter((r) => r.id === id && r.engine === e)
    if (!rs.length) return "—"
    /** @type {Record<string, number>} */
    const n = {}
    for (const r of rs) n[r.verdict] = (n[r.verdict] ?? 0) + 1
    const order = ["결함", "확인 못 함", "한계", "관찰", "통과"]
    return order
      .filter((v) => n[v])
      .map((v) =>
        rs.length === 1
          ? v === "결함"
            ? "**결함**"
            : v
          : `${v === "결함" ? "**결함**" : v} ${n[v]}`,
      )
      .join(" · ")
  }
  return [
    `| 점검 | ${engines.join(" | ")} |`,
    `| --- | ${engines.map(() => "---").join(" | ")} |`,
    ...ids.map(
      (id) => `| ${id} | ${engines.map((e) => cell(id, e)).join(" | ")} |`,
    ),
  ].join("\n")
}
