#!/usr/bin/env node
// 요구 구체화 문서 검사 — 요구 ID · 시험 ID · 사고 목록이 문서 사이에서 어긋나지 않는지 본다.
//
// 쓰는 법: node scripts/spec-check.mjs [문서 폴더 — 기본 docs/spec]
// 종료 코드: 0 통과 · 1 어긋남 · 2 문서가 없음
//
// 보는 것
//   1. 요구 ID 표와 추적표의 요구가 같은 벌이다(빠짐 · 남음 · 겹침 없음)
//   2. 문서 어디에 나오는 요구 ID든 요구 ID 표에 있다
//   3. 문서 어디에 나오는 시험 ID든 시험 목록에 있고, 시험 목록의 시험은 모두 추적표에 걸린다.
//      예외 문서가 쓰는 시험은 모두 추적표에 있다. 추적표의 요구마다 시험이 하나 이상이다
//   4. 액션플랜 3장 4번의 사고 12가지가 예외 문서에 한 줄씩 있다
//   5. 문서 어디에 나오는 예외 ID(F · E)든 예외 문서에 그 줄이 있다
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

export const FILES = [
  "README.md",
  "screens.md",
  "api.md",
  "data-model.md",
  "exceptions.md",
]

// 액션플랜 3장 4번 「일부러 사고를 낸다」의 목록. 둘로 나뉜 것(경계 밀림 · 같은 판 다른 내용)은 둘로 센다
export const INCIDENTS = [
  { id: "F01", key: "인증 만료" },
  { id: "F02", key: "호출 제한" },
  { id: "F03", key: "페이지 중간 실패" },
  { id: "F04", key: "일부 구간" },
  { id: "F05", key: "타임아웃" },
  { id: "F06", key: "같은 페이지 중복" },
  { id: "F07", key: "바뀌는 정산" },
  { id: "F08", key: "옛 응답" },
  { id: "F09", key: "끼어듦" },
  { id: "F10", key: "빠짐" },
  { id: "F11", key: "수정 버전이 같은데" },
  { id: "F12", key: "수정 시각이 같은데" },
]

const REQ = /\bREQ-\d{2}\b/g
const TEST = /\bT-\d{2}\b/g
const EXC = /\b[EF]\d{2}\b/g

/**
 * `## 제목`부터 다음 `## `까지
 * @param {string} md
 * @param {string} title
 */
function section(md, title) {
  const lines = md.split("\n")
  const start = lines.findIndex((l) => l.trim() === `## ${title}`)
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((l) => /^## /.test(l))
  return (end < 0 ? rest : rest.slice(0, end)).join("\n")
}

/**
 * 표에서 첫 칸이 꼴에 맞는 줄의 칸들
 * @param {string} text
 * @param {RegExp} first 첫 칸 전체 꼴
 */
function rows(text, first) {
  /** @type {string[][]} */
  const out = []
  for (const line of text.split("\n")) {
    if (!line.startsWith("|")) continue
    const cells = line
      .slice(
        1,
        line.trimEnd().endsWith("|") ? line.trimEnd().length - 1 : undefined,
      )
      .split("|")
      .map((c) => c.trim())
    if (first.test(cells[0] ?? "")) out.push(cells)
  }
  return out
}

/** @param {string} text @param {RegExp} re */
const ids = (text, re) => new Set(text.match(re) ?? [])

/**
 * @param {Record<string, string>} docs 파일 이름 → 내용
 * @returns {string[]} 어긋난 곳(빈 배열이면 통과)
 */
export function checkSpec(docs) {
  /** @type {string[]} */
  const problems = []
  const readme = docs["README.md"] ?? ""
  const exceptions = docs["exceptions.md"] ?? ""

  const reqSec = section(readme, "요구 ID")
  const testSec = section(readme, "시험 목록")
  const traceSec = section(readme, "요구사항-검증 추적표")
  if (reqSec === null) problems.push("README: 「## 요구 ID」 절이 없음")
  if (testSec === null) problems.push("README: 「## 시험 목록」 절이 없음")
  if (traceSec === null)
    problems.push("README: 「## 요구사항-검증 추적표」 절이 없음")
  if (problems.length) return problems

  // 1. 요구 ID 표 ↔ 추적표
  const reqRows = rows(/** @type {string} */ (reqSec), /^REQ-\d{2}$/).map(
    (c) => c[0],
  )
  const traceRows = rows(/** @type {string} */ (traceSec), /^REQ-\d{2}$/)
  const reqSet = new Set(reqRows)
  const traceSet = new Set(traceRows.map((c) => c[0]))
  for (const id of reqRows.filter((id, i) => reqRows.indexOf(id) !== i))
    problems.push(`요구 ID 표: ${id}가 두 번 나옴`)
  for (const id of reqSet)
    if (!traceSet.has(id)) problems.push(`추적표: ${id} 줄이 없음`)
  for (const id of traceSet)
    if (!reqSet.has(id)) problems.push(`추적표: ${id}는 요구 ID 표에 없음`)

  // 2. 문서 어디에 나오는 요구 ID든 표에 있음
  for (const f of FILES)
    for (const id of ids(docs[f] ?? "", REQ))
      if (!reqSet.has(id)) problems.push(`${f}: ${id}는 요구 ID 표에 없음`)

  // 3. 시험 ID
  const testRows = rows(/** @type {string} */ (testSec), /^T-\d{2}$/).map(
    (c) => c[0],
  )
  const testSet = new Set(testRows)
  for (const id of testRows.filter((id, i) => testRows.indexOf(id) !== i))
    problems.push(`시험 목록: ${id}가 두 번 나옴`)
  /** @type {Set<string>} */
  const traced = new Set()
  for (const cells of traceRows) {
    const tests = ids(cells[2] ?? "", TEST)
    if (tests.size === 0) problems.push(`추적표: ${cells[0]}에 시험이 없음`)
    for (const t of tests) traced.add(t)
  }
  for (const f of FILES)
    for (const id of ids(docs[f] ?? "", TEST))
      if (!testSet.has(id)) problems.push(`${f}: ${id}는 시험 목록에 없음`)
  for (const id of testSet)
    if (!traced.has(id))
      problems.push(`추적표: ${id}가 어느 요구에도 걸리지 않음`)
  for (const id of ids(exceptions, TEST))
    if (!traced.has(id)) problems.push(`exceptions.md: ${id}가 추적표에 없음`)

  // 4. 사고 12가지
  const excRows = rows(exceptions, /^[EF]\d{2}$/)
  const excById = new Map(excRows.map((c) => [c[0], c]))
  for (const { id, key } of INCIDENTS) {
    const row = excById.get(id)
    if (!row) problems.push(`exceptions.md: 사고 ${id}(${key}) 줄이 없음`)
    else if (!(row[1] ?? "").includes(key))
      problems.push(`exceptions.md: ${id} 줄이 「${key}」가 아님`)
  }

  // 5. 예외 ID 참조
  for (const f of FILES)
    for (const id of ids(docs[f] ?? "", EXC))
      if (!excById.has(id)) problems.push(`${f}: ${id}는 예외 문서에 없음`)

  return problems
}

/** @param {string} dir */
function main(dir) {
  /** @type {Record<string, string>} */
  const docs = {}
  for (const f of FILES) {
    const p = join(dir, f)
    if (!existsSync(p)) {
      console.error(`문서 검사: ${p}가 없음`)
      process.exit(2)
    }
    docs[f] = readFileSync(p, "utf8").normalize("NFC")
  }
  const problems = checkSpec(docs)
  if (problems.length) {
    console.error(`문서 검사 실패: ${problems.length}곳`)
    for (const p of problems) console.error(`  ${p}`)
    process.exit(1)
  }
  console.log(`문서 검사 통과: ${FILES.length}개 문서`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  main(process.argv[2] ?? "docs/spec")
