#!/usr/bin/env node
// 시험에 남은 옛 화면 글 검사(재현 R-358)
//   app/copy.ts에서 글을 바꾸면 그 글을 글자 그대로 적어 둔 시험이 40분짜리 e2e에서야 빨강이 된다
//   (R-357에서 「지난 7일로」 → 「최근 7일로」를 바꾸고 연결 상태 견본 시험 한 줄을 남겨 게이트 · CI가 빨강)
//   → 앞 판(base)의 app/copy.ts에 있던 글 조각 L이 새 판에서 빠졌고,
//     시험 파일(test/)의 글 T가 L 안에 들어 있으며, T가 새 판 앱 소스(app/ · lib/ — app/design/ 뺌) 어디에도 없으면 위반
//   고치는 법: 시험이 화면 글을 COPY(app/copy.ts)에서 가져다 쓰게 한다 — 글자 그대로 다시 적지 않는다
//   화면을 읽는 곳은 시험만이 아니다(재현 R-365): 배포 뒤 확인(scripts/deploy/agent-check.mjs)이 사고 스위치의
//   「켰습니다. 30분 뒤 …」를 글자 그대로 기다려 R-364에서 그 글을 바꾼 뒤 게이트 · CI가 50분 뒤 빨강
//   → 읽는 곳 READERS = test/ · scripts/ 둘 다 본다
// 쓰는 법: node scripts/copy-stale.mjs <앞 판> [<새 판>]
//   새 판을 주지 않으면 작업 트리 — 커밋 훅은 HEAD · push 훅은 원격 커밋과 보낼 커밋
//   앞 판에 app/copy.ts가 없으면(첫 커밋 · 새 브랜치) 알리고 통과
// 종료 코드: 0 통과 · 1 위반 · 2 쓰는 법이 틀림
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import ts from "typescript"

const ROOT = join(import.meta.dirname, "..")
export const COPY_FILE = "app/copy.ts"
const HANGUL = /[가-힣]/
/** 화면 글을 읽는 곳 — 시험과 실행기(배포 뒤 확인 · 녹화 · 그림 찍기 · 화면 검산) */
export const READERS = ["test", "scripts"]
/** 이보다 짧은 글은 보지 않는다(「연결」 같은 낱말은 어디에나 있음) */
export const MIN_LEN = 4

/** 글 조각(문자열 · 템플릿 조각 · JSX 글)과 줄 번호 @param {string} file @param {string} src */
export function textPieces(file, src) {
  const sf = ts.createSourceFile(
    file,
    src,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx")
      ? ts.ScriptKind.TSX
      : file.endsWith(".ts")
        ? ts.ScriptKind.TS
        : ts.ScriptKind.JS,
  )
  /** @type {{ text: string, line: number }[]} */
  const out = []
  /** @param {ts.Node} n */
  const visit = (n) => {
    if (
      ts.isStringLiteral(n) ||
      ts.isNoSubstitutionTemplateLiteral(n) ||
      ts.isTemplateHead(n) ||
      ts.isTemplateMiddle(n) ||
      ts.isTemplateTail(n) ||
      ts.isJsxText(n)
    ) {
      const text = n.text.trim()
      if (HANGUL.test(text))
        out.push({
          text,
          line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1,
        })
    }
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return out
}

/**
 * @param {{ oldCopy: string, newCopy: string, corpus: string, tests: { file: string, src: string }[] }} input
 *   corpus = 새 판 앱 소스(app/ · lib/ — app/copy.ts 포함)를 이은 글
 * @returns {string[]} 위반 줄
 */
export function staleExpectations({ oldCopy, newCopy, corpus, tests }) {
  const now = new Set(textPieces(COPY_FILE, newCopy).map((p) => p.text))
  const removed = [
    ...new Set(
      textPieces(COPY_FILE, oldCopy)
        .map((p) => p.text)
        .filter((t) => !now.has(t)),
    ),
  ]
  if (removed.length === 0) return []
  /** @type {string[]} */
  const out = []
  for (const { file, src } of tests) {
    for (const { text, line } of textPieces(file, src)) {
      if (text.length < MIN_LEN || corpus.includes(text)) continue
      const was = removed.find((r) => r.includes(text))
      if (was)
        out.push(
          `${file}:${line} 「${text}」 — ${COPY_FILE}에서 빠진 글 「${was}」(시험 · 실행기는 COPY에서 가져다 쓴다)`,
        )
    }
  }
  return out
}

/** @param {string[]} args */
const git = (args) =>
  execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  })

/** 판(rev)이나 작업 트리(null)의 파일 목록 @param {string | null} rev @param {string[]} dirs */
function listAt(rev, dirs) {
  const out = rev
    ? git(["ls-tree", "-r", "--name-only", rev, "--", ...dirs])
    : git(["ls-files", "--", ...dirs])
  return out
    .split("\n")
    .filter((p) => p && /\.(ts|tsx|mjs|js)$/.test(p))
    .filter((p) => rev !== null || existsSync(join(ROOT, p)))
}

/** @param {string | null} rev @param {string} path */
const readAt = (rev, path) =>
  rev ? git(["show", `${rev}:${path}`]) : readFileSync(join(ROOT, path), "utf8")

/** @param {string} rev */
function hasCopy(rev) {
  try {
    git(["cat-file", "-e", `${rev}:${COPY_FILE}`])
    return true
  } catch {
    return false
  }
}

/** @param {string} base @param {string | null} head */
export function check(base, head = null) {
  if (!hasCopy(base)) return { skipped: true, violations: [] }
  const oldCopy = readAt(base, COPY_FILE)
  const newCopy = readAt(head, COPY_FILE)
  if (oldCopy === newCopy) return { skipped: false, violations: [] }
  const corpus = listAt(head, ["app", "lib"])
    .filter((p) => !p.startsWith("app/design/"))
    .map((p) => readAt(head, p))
    .join("\n")
  const tests = listAt(head, READERS).map((file) => ({
    file,
    src: readAt(head, file),
  }))
  return {
    skipped: false,
    violations: staleExpectations({ oldCopy, newCopy, corpus, tests }),
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [base, head] = process.argv.slice(2)
  if (!base) {
    console.error("쓰는 법: node scripts/copy-stale.mjs <앞 판> [<새 판>]")
    process.exit(2)
  }
  const { skipped, violations } = check(base, head ?? null)
  if (skipped) {
    console.log(`옛 화면 글 검사: ${base}에 ${COPY_FILE} 없음 — 건너뜀`)
  } else if (violations.length > 0) {
    console.error(
      `옛 화면 글 검사: 시험 · 실행기가 ${COPY_FILE}에서 빠진 글을 기대함 ${violations.length}곳`,
    )
    for (const v of violations) console.error(`  ${v}`)
    process.exit(1)
  } else {
    console.log("옛 화면 글 검사 통과")
  }
}
