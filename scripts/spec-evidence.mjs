#!/usr/bin/env node
// 요구사항-검증 추적표(docs/spec/README.md)의 「증거」 칸을 만든다 — 손으로 적지 않는다(먼저 순서 11 · 계획 11-D).
//   시험: 그 요구의 시험 ID(T-nn)를 시험 이름(it · describe)이나 파일 머리 주석에 적은 시험 파일(test/ 아래 · 「.test.mjs」 뺌). 시험 ID를 적지 않고
//         같은 것을 지키는 시험은 아래 BY_HAND에 파일을 적는다(test/unit/spec-evidence.test.mjs가 그 파일이 있는지 봄)
//   재현: 원문이 정한 네 사고(재현 기록 R-101 – R-104 · scripts/repro/incidents.mjs — 옛 꼴에서 사고가 나고 지금 코드에서 막힘)가 지키는 요구
//   운영: 2026-12-21 – 12-22 배포 뒤 공개 주소에서 확인한 항목(재현 기록 R-201 – R-206 · scripts/deploy/check.mjs · incidents.mjs · agent-check.mjs)
// 쓰는 법: node scripts/spec-evidence.mjs [--write] — 없으면 다른 줄 수만 찍고 종료 1(다르면) · --write는 문서를 고침
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join, relative } from "node:path"
import { pathToFileURL } from "node:url"
import { TEST_ID } from "./spec-check.mjs"

const ROOT = join(import.meta.dirname, "..")
export const DOC = join(ROOT, "docs/spec/README.md")
const TESTS = join(ROOT, "test")

/** 시험 ID를 적지 않고 같은 것을 지키는 시험(파일은 test/ 기준 · 「.test.mjs」 뺌) · 문자열은 아직 만들지 않은 몫 */
export const BY_HAND = /** @type {Record<string, string[] | string>} */ ({
  // 고객사 DB 나눔(A의 역할로 B에 붙으면 거절 · 마이그레이션 고객사마다) · Supabase 나눔 판정
  "T-28": ["db/tenants", "db/supabase-check"],
  // 오류 유형마다 해결 안내(screens.job.fix.<유형>)를 예외 표와 견줌
  "T-68": ["unit/exceptions-screen"],
  // 실행 상세의 단계(기다림 · 인증 · 가져오기 · 끝)와 사건 줄
  "T-70": ["db/runs"],
  // 뒤 순서 12(승인형 에이전트 · AI 질문) — T-51 · T-80 – T-86 · T-88 · T-89는 test/db/agent · agent-approve · unit/agent ·
  // e2e/agent(12-E · 12-F). T-87(실제 모드)은 test/live/agent-live — 사람이 키를 넣고 pnpm agent:live(2026-12-22 b61436b 3/3 통과)
  // 뒤 순서 13(입금 대조) — T-90 – T-96 · T-99는 test/unit/recon-rules · test/db/recon(13-D) · T-97 · T-98은 e2e/recon-screen(13-F)
  // 뒤 순서 14(운영 지표 · 성능 기록) — T-100 – T-107은 test/db/metrics · perf · unit/metrics-range · perf-* · e2e/metrics-screen · metrics-previews
})

/** 요구마다 그것을 지키는 재현 사고(재현 기록 R-101 – R-104 · 사고와 요구 글을 맞대 고름 — 2026-12-23 협업 G-6) */
export const IN_REPRO = /** @type {Record<string, string[]>} */ ({
  "REQ-04": ["R-104"], // 사고에도 규칙대로 기다리거나 다시 함 — 인증 실패는 다시 하지 않고 멈춤
  "REQ-05": ["R-102"], // 커서에서 이어 받기 · 겹쳐 받기 — 경계 밀림 · 일부 구간만 응답
  "REQ-06": ["R-101"], // 같은 기간을 몇 번 받아도 한 번
  "REQ-07": ["R-103"], // 늦은 정산 · 옛 판 · 같은 판 다른 내용
  "REQ-15": ["R-101"], // 겹친 실행 · 늦은 작업자에도 한 번 — 임대 번호 갈래(duplicate-lease)
  "REQ-33": ["R-104"], // 인증 끝내 실패 알림 · 저절로 멈춤
  "REQ-37": ["R-104"], // 인증 실패를 다시 해 보지 않음
})

/** 요구마다 운영에서 확인한 것(2026-12-21 – 12-22 · 재현 기록 R-201 – R-206) */
export const IN_PROD = /** @type {Record<string, string>} */ ({
  "REQ-01": "P5 06시 예약 · 작업 12/12 끝",
  "REQ-06": "같은 원본 두 번 0 · 집계 = 지금 판",
  "REQ-07": "지금 판 = 판 규칙의 가장 큰 판",
  "REQ-08": "D1 통합 매출 · D2 화면 열",
  "REQ-09": "D2 수집 로그 · 작업 상세",
  "REQ-12": "D6 다른 고객사 작업 찾을 수 없음",
  "REQ-13": "D6 비밀 없는 · 틀린 예약 401",
  "REQ-16": "일 집계 · 묶음 집계 = 지금 판",
  "REQ-19": "A1 모의 응답 띠 · A3 급증 질문에 답 · A4 실제 호출 0 · 키 꼴 0",
  "REQ-21": "D3 채널별 내보내기 200 CSV",
  "REQ-33": "인증 끝내 실패마다 알림",
  "REQ-37": "인증 실패 재시도 대기 0",
  "REQ-48": "A3 급증 → 제안 · A4 승인 → 매체 예산 = 제안 · A5 기록 순서",
})

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? walk(join(dir, e.name))
      : e.name.endsWith(".test.mjs")
        ? [join(dir, e.name)]
        : [],
  )
}

/** 머리 주석에 시험 ID가 있어도 그 시험의 증거가 아닌 것(예로 든 말) */
export const NOT_EVIDENCE = /** @type {Record<string, string[]>} */ ({
  "unit/test-hygiene": ["T-74"], // 「비우지 않던 때 T-74가 …를 셈」 — 시험 위생 규칙의 까닭
  "unit/spec-evidence": ["T-03", "T-05"], // 이 셈 규칙을 시험하는 견본 소스 글(문자열 안의 it · describe)
})

const TITLE =
  /\b(?:it|describe|test)(?:\.\w+)?\(\s*(["'`])((?:\\.|(?!\1)[\s\S])*?)\1/g

/**
 * 시험 파일 하나가 증거가 되는 시험 ID — 시험 이름(it · describe)과 파일 머리 주석에 적은 것만.
 * 본문의 견본 표(spec-check 시험의 「| T-01 | … |」)나 지나가는 주석은 세지 않는다
 * @param {string} src
 */
export function idsOfTest(src) {
  const head = []
  for (const l of src.split("\n")) {
    if (l.startsWith("#!")) continue
    if (!l.startsWith("//")) break
    head.push(l)
  }
  const titles = [...src.matchAll(TITLE)].map((m) => m[2])
  return new Set(
    [head.join("\n"), ...titles].flatMap((t) =>
      [...t.matchAll(TEST_ID)].map((m) => m[0]),
    ),
  )
}

/** 시험 ID → 그 ID를 시험 이름 · 머리 주석에 적은 시험 파일 */
export function testsById() {
  /** @type {Map<string, Set<string>>} */
  const by = new Map()
  for (const f of walk(TESTS)) {
    const name = relative(TESTS, f).replace(/\.test\.mjs$/, "")
    for (const id of idsOfTest(readFileSync(f, "utf8"))) {
      if (NOT_EVIDENCE[name]?.includes(id)) continue
      if (!by.has(id)) by.set(id, new Set())
      by.get(id)?.add(name)
    }
  }
  return by
}

/** 추적표 줄: 요구 · 시험 ID들 · 줄 번호 @param {string} doc */
export function traceRows(doc) {
  const lines = doc.split("\n")
  const start = lines.findIndex((l) => l.startsWith("## 요구사항-검증 추적표"))
  /** @type {{ line: number, req: string, tests: string[], cells: string[] }[]} */
  const rows = []
  for (
    let i = start + 1;
    i < lines.length && !lines[i].startsWith("## ");
    i++
  ) {
    const m = /^\| (REQ-\d{2}) /.exec(lines[i])
    if (!m) continue
    const cells = lines[i].split("|").slice(1, -1)
    rows.push({
      line: i,
      req: m[1],
      tests: [...cells[2].matchAll(TEST_ID)].map((x) => x[0]),
      cells,
    })
  }
  return rows
}

/**
 * 요구 하나의 증거 칸
 * @param {string} req @param {string[]} tests @param {Map<string, Set<string>>} by
 */
export function evidenceOf(req, tests, by) {
  /** @type {Set<string>} */
  const files = new Set()
  /** @type {string[]} */
  const later = []
  for (const t of tests) {
    const hand = BY_HAND[t]
    // 문자열 = 아직 만들지 않은 몫(그 시험 ID를 적은 시험이 이미 있으면 그 파일도 함께 적음)
    if (typeof hand === "string") later.push(`${t} ${hand}`)
    for (const f of [
      ...(by.get(t) ?? []),
      ...(Array.isArray(hand) ? hand : []),
    ])
      files.add(f)
  }
  const parts = []
  if (files.size) parts.push(`시험 ${[...files].sort().join(" · ")}`)
  if (later.length) parts.push(later.join(" · "))
  if (IN_REPRO[req]) parts.push(`재현 ${IN_REPRO[req].join(" · ")}`)
  if (IN_PROD[req]) parts.push(`운영 ${IN_PROD[req]}`)
  return parts.join(" / ") || "없음"
}

/** 문서의 증거 칸을 만든 값으로 바꾼 글과 다른 줄 수 @param {string} doc */
export function withEvidence(doc) {
  const by = testsById()
  const lines = doc.split("\n")
  let changed = 0
  for (const r of traceRows(doc)) {
    const want = ` ${evidenceOf(r.req, r.tests, by)} `
    if (r.cells[4].trim() !== want.trim()) changed++
    lines[r.line] = `|${[...r.cells.slice(0, 4), want].join("|")}|`
  }
  return { text: lines.join("\n"), changed }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { text, changed } = withEvidence(readFileSync(DOC, "utf8"))
  if (process.argv.includes("--write")) {
    writeFileSync(DOC, text)
    console.log(
      `추적표 증거 칸 ${changed}줄 고침(pnpm exec prettier --write docs/spec/README.md로 줄 맞춤)`,
    )
  } else {
    console.log(
      changed === 0
        ? "추적표 증거 칸 = 시험 · 운영 확인"
        : `추적표 증거 칸 ${changed}줄이 다름 — node scripts/spec-evidence.mjs --write`,
    )
    process.exitCode = changed === 0 ? 0 : 1
  }
}
