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
//   6. api.md 「한눈에」 · 「은행 · 정산서」 · 「사고 손잡이」 표와 몇몇 숫자가 모의 서버의 정한 값(lib/mock/sources.mjs)과 같다
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import {
  FAULT_TTL_SEC,
  ALL_SOURCES,
  MOCK_FAULTS,
  MOCK_SOURCES,
  RECON_SOURCES,
  RETRY_AFTER,
  SLOW_MS,
} from "../lib/mock/sources.mjs"
import {
  FAULT_CATALOG,
  FAULT_SOURCES,
  FAULT_TTL_MIN,
} from "../lib/faults/catalog.mjs"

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
/** 시험 ID 꼴(두 자리 · 세 자리 — 뒤 순서 14부터 T-100). spec-evidence도 이것을 씀 — 두 자리만 보면 T-100을 건너뛰거나 T-10으로 읽음 */
export const TEST_ID = /\bT-\d{2,3}\b/g
const TEST = TEST_ID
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
  const testRows = rows(/** @type {string} */ (testSec), /^T-\d{2,3}$/).map(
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

/** 초 → 「N분」 · 「N시간」(문서가 쓰는 꼴) */
const span = (/** @type {number} */ sec) =>
  sec >= 7200 && sec % 3600 === 0 ? `${sec / 3600}시간` : `${sec / 60}분`

/** `###` 절(다음 `##` · `###`까지) */
function subsection(/** @type {string} */ md, /** @type {string} */ title) {
  const lines = md.split("\n")
  const start = lines.findIndex((l) => l.trim() === `### ${title}`)
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((l) => /^#{2,3} /.test(l))
  return (end < 0 ? rest : rest.slice(0, end)).join("\n")
}

/**
 * 6. 모의 서버 계약 ↔ 정한 값
 * @param {string} api api.md 내용
 * @param {{ sources?: typeof MOCK_SOURCES, recon?: typeof RECON_SOURCES, faults?: typeof MOCK_FAULTS }} [given] 시험에서 바꿔 넣음
 * @returns {string[]}
 */
export function checkMock(
  api,
  { sources = MOCK_SOURCES, recon = RECON_SOURCES, faults = MOCK_FAULTS } = {},
) {
  /** @type {string[]} */
  const problems = []
  const glance = subsection(api, "한눈에")
  const faultSec = section(api, "사고 손잡이")
  if (glance === null) problems.push("api.md: 「### 한눈에」 절이 없음")
  if (faultSec === null) problems.push("api.md: 「## 사고 손잡이」 절이 없음")
  if (glance === null || faultSec === null) return problems

  // 한눈에: 곳마다 한 줄
  const byCode = new Map(
    rows(glance, /`(mall|ad)-[a-z]`/).map((c) => [
      /** @type {RegExpExecArray} */ (/`((?:mall|ad)-[a-z])`/.exec(c[0]))[1],
      c,
    ]),
  )
  for (const code of byCode.keys())
    if (!sources.some((s) => s.code === code))
      problems.push(`api.md 한눈에: ${code}는 모의 서버에 없음`)
  for (const s of sources) {
    const c = byCode.get(s.code)
    const at = `api.md 한눈에 ${s.code}`
    if (!c) {
      problems.push(`${at}: 줄이 없음`)
      continue
    }
    if (!c[0].includes(s.display_name))
      problems.push(`${at}: 이름이 「${s.display_name}」가 아님`)
    if (c[1] !== (s.kind === "sales" ? "매출" : "광고비"))
      problems.push(`${at}: 종류가 ${s.kind}와 다름`)
    const sizes = [...(c[2] ?? "").matchAll(/\((\d+)\)/g)].map((m) =>
      Number(m[1]),
    )
    const want = s.pageSize === null ? [] : [s.pageSize]
    if (sizes.join() !== want.join())
      problems.push(
        `${at}: 페이지 크기 ${sizes.join() || "없음"} ≠ ${want.join() || "없음"}`,
      )
    if (
      s.cursorTtlSec &&
      !(c[2] ?? "").includes(`커서 수명 ${span(s.cursorTtlSec)}`)
    )
      problems.push(`${at}: 커서 수명이 ${span(s.cursorTtlSec)}가 아님`)
    if (s.tokenTtlSec && !(c[3] ?? "").includes(span(s.tokenTtlSec)))
      problems.push(`${at}: 토큰 수명이 ${span(s.tokenTtlSec)}가 아님`)
    if (s.skewSec && !(c[3] ?? "").includes(`±${s.skewSec}초`))
      problems.push(`${at}: 서명 시각 허용이 ±${s.skewSec}초가 아님`)
    const rev = c[6] ?? ""
    if (
      s.revisionField
        ? !rev.includes(`\`${s.revisionField}\``)
        : !rev.includes("없음")
    )
      problems.push(`${at}: 수정 정보가 ${s.revisionField ?? "없음"}와 다름`)
  }
  const o = sources.find((s) => s.overlap)
  if (o && !api.includes(`offset + limit − ${o.overlap}`))
    problems.push(`api.md: ${o.code} 겹침이 ${o.overlap}건이 아님`)
  const m = sources.find((s) => s.maxRangeDays)
  if (m && !api.includes(`${m.maxRangeDays}일을 넘으면`))
    problems.push(`api.md: ${m.code} 기간 상한이 ${m.maxRangeDays}일이 아님`)

  // 은행 · 정산서(뒤 순서 13): 곳마다 한 줄 — 이름 · 종류 · 쪽 크기
  const reconSec = subsection(api, "은행 · 정산서(뒤 순서 13)")
  if (reconSec === null)
    problems.push("api.md: 「### 은행 · 정산서(뒤 순서 13)」 절이 없음")
  else {
    const byRecon = new Map(
      rows(reconSec, /`(bank|settle)-[a-z]`/).map((c) => [
        /** @type {RegExpExecArray} */ (
          /`((?:bank|settle)-[a-z])`/.exec(c[0])
        )[1],
        c,
      ]),
    )
    for (const code of byRecon.keys())
      if (!recon.some((s) => s.code === code))
        problems.push(`api.md 은행 · 정산서: ${code}는 모의 서버에 없음`)
    for (const s of recon) {
      const c = byRecon.get(s.code)
      const at = `api.md 은행 · 정산서 ${s.code}`
      if (!c) {
        problems.push(`${at}: 줄이 없음`)
        continue
      }
      if (!c[0].includes(s.display_name))
        problems.push(`${at}: 이름이 「${s.display_name}」가 아님`)
      if (c[1] !== (s.kind === "bank" ? "은행" : "정산서"))
        problems.push(`${at}: 종류가 ${s.kind}와 다름`)
      const sizes = [...(c[3] ?? "").matchAll(/\((\d+)\)/g)].map((m) =>
        Number(m[1]),
      )
      if (sizes.join() !== String(s.pageSize))
        problems.push(
          `${at}: 쪽 크기 ${sizes.join() || "없음"} ≠ ${s.pageSize}`,
        )
      if (
        s.feeRate !== undefined &&
        !(c[4] ?? "").includes(`${+(s.feeRate * 100).toFixed(1)}%`)
      )
        problems.push(`${at}: 수수료율이 ${s.feeRate * 100}%가 아님`)
    }
  }

  // 사고 손잡이: 사고마다 한 줄
  const ALL = sources.map((s) => s.letter)
  const fRows = new Map(
    rows(faultSec, /^F\d{2} /).map((c) => [c[0].slice(0, 3), c]),
  )
  for (const id of fRows.keys())
    if (!faults.some((f) => f.id === id))
      problems.push(`api.md 사고 손잡이: ${id}는 모의 서버에 없음`)
  for (const f of faults) {
    const c = fRows.get(f.id)
    const at = `api.md 사고 손잡이 ${f.id}`
    if (!c) {
      problems.push(`${at}: 줄이 없음`)
      continue
    }
    if (c[1] !== `\`${f.code}\``)
      problems.push(`${at}: 코드가 ${f.code}가 아님`)
    // 은행 · 정산서 사고는 「은행 K」 · 「정산서 P · C · O · L」 꼴(정산서 글자는 판매 곳과 같음 — 종류로 가름)
    const prefix = f.kind ? (f.kind === "bank" ? "은행 " : "정산서 ") : ""
    if (prefix && !(c[2] ?? "").startsWith(prefix))
      problems.push(`${at}: 곳이 「${prefix.trim()}」로 시작하지 않음`)
    const where =
      c[2] === "모두" ? ALL : (c[2] ?? "").slice(prefix.length).split(" · ")
    if ([...where].sort().join() !== [...f.sources].sort().join())
      problems.push(`${at}: 곳 ${where.join("·")} ≠ ${f.sources.join("·")}`)
    const n = f.count(null)
    const times = [`${n}번`]
    for (const p of f.params)
      if (f.count(p) !== n) times.push(`\`${p}\`면 ${f.count(p)}번`)
    if (c[3] !== times.join(" · "))
      problems.push(`${at}: 횟수 「${c[3]}」 ≠ 「${times.join(" · ")}」`)
    const params = new Set(
      [...(c[4] ?? "").matchAll(/매개변수 `([a-z]+)`/g)].map((x) => x[1]),
    )
    if ([...params].sort().join() !== [...f.params].sort().join())
      problems.push(
        `${at}: 매개변수 ${[...params].join(",") || "없음"} ≠ ${f.params.join(",") || "없음"}`,
      )
  }
  if (!faultSec.includes(`${FAULT_TTL_SEC / 60}분이 지나면`))
    problems.push(
      `api.md 사고 손잡이: 저절로 꺼지는 시간이 ${FAULT_TTL_SEC / 60}분이 아님`,
    )
  const slow = fRows.get("F05")?.[4] ?? ""
  if (!slow.includes(`${SLOW_MS / 1000}초 늦춤`))
    problems.push(`api.md 사고 손잡이 F05: 늦춤이 ${SLOW_MS / 1000}초가 아님`)
  const rate = fRows.get("F02")?.[4] ?? ""
  for (const sec of [RETRY_AFTER.short, RETRY_AFTER.long])
    if (!rate.includes(`Retry-After: ${sec}`))
      problems.push(`api.md 사고 손잡이 F02: Retry-After ${sec}가 없음`)
  return problems
}

/**
 * 7. 앱의 사고 스위치 표(lib/faults/catalog.mjs — 앱은 lib/mock을 가져오지 않음 · M15) ↔ 모의 서버의 정한 값
 * @param {{ sources?: typeof ALL_SOURCES, faults?: typeof MOCK_FAULTS, appSources?: readonly { code: string, letter: string, name: string, kind: string }[], appFaults?: readonly { id: string, code: string, name: string, sources: readonly string[], kind?: string }[], ttlMin?: number }} [given] 시험에서 바꿔 넣음
 * @returns {string[]}
 */
export function checkFaultCatalog({
  sources = ALL_SOURCES,
  faults = MOCK_FAULTS,
  appSources = FAULT_SOURCES,
  appFaults = FAULT_CATALOG,
  ttlMin = FAULT_TTL_MIN,
} = {}) {
  /** @type {string[]} */
  const problems = []
  const at = "lib/faults/catalog.mjs"
  for (const s of sources) {
    const a = appSources.find((x) => x.code === s.code)
    if (!a) problems.push(`${at}: 곳 ${s.code}가 없음`)
    else if (
      a.letter !== s.letter ||
      a.name !== s.display_name ||
      a.kind !== s.kind
    )
      problems.push(
        `${at}: 곳 ${s.code}의 글자 · 이름 · 종류가 모의 서버와 다름`,
      )
  }
  for (const a of appSources)
    if (!sources.some((s) => s.code === a.code))
      problems.push(`${at}: 곳 ${a.code}는 모의 서버에 없음`)
  for (const f of faults) {
    const a = appFaults.find((x) => x.id === f.id)
    if (!a) {
      problems.push(`${at}: 사고 ${f.id}가 없음`)
      continue
    }
    if (a.code !== f.code)
      problems.push(`${at} ${f.id}: 코드가 ${f.code}가 아님`)
    if ([...a.sources].sort().join() !== [...f.sources].sort().join())
      problems.push(
        `${at} ${f.id}: 곳 ${a.sources.join("·")} ≠ ${f.sources.join("·")}`,
      )
    if ((a.kind ?? null) !== (f.kind ?? null))
      problems.push(
        `${at} ${f.id}: 곳 종류가 ${f.kind ?? "판매 · 광고"}가 아님`,
      )
  }
  for (const a of appFaults)
    if (!faults.some((f) => f.id === a.id))
      problems.push(`${at}: 사고 ${a.id}는 모의 서버에 없음`)
  if (ttlMin * 60 !== FAULT_TTL_SEC)
    problems.push(
      `${at}: 저절로 꺼지는 시간 ${ttlMin}분 ≠ ${FAULT_TTL_SEC / 60}분`,
    )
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
  const problems = [
    ...checkSpec(docs),
    ...checkMock(docs["api.md"]),
    ...checkFaultCatalog(),
  ]
  if (problems.length) {
    console.error(`문서 검사 실패: ${problems.length}곳`)
    for (const p of problems) console.error(`  ${p}`)
    process.exit(1)
  }
  console.log(`문서 검사 통과: ${FILES.length}개 문서`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  main(process.argv[2] ?? "docs/spec")
