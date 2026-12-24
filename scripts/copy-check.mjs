#!/usr/bin/env node
// 문구 검사(이월 장부 C-039 · 결정 D-056 — 데모 B scripts/copy-check.mjs를 이 레포 꼴로 옮김)
//   ① 화면 글은 app/copy.ts 한 곳 — app/ 안 다른 .ts · .tsx의 문자열 · JSX 글에 한글이 있으면 위반
//      예외(개발자가 읽는 글): console.*(…) · new …Error(…) · failSoft(…)의 글
//      뺀 폴더: app/design/(승인된 시안 · 와이어프레임 기록 — 운영 404) · app/layout-preview/(상태 견본 — 아래 ②는 봄)
//   ② 화면에 나가는 글은 합니다체 — 해요체(…세요 · …까요? · …나요? 등) · 반말 끝맺음(…한다. · …했다.)이면 위반
//      조사도 본다 — 괄호 조사(「이(가)」) · 값 뒤 고정 조사(「${what}은」)는 위반(값의 끝소리를 모름)
//      보는 곳: app/copy.ts · app/layout-preview/ · lib/(알림 본문 · 도구 결과처럼 화면에 나가는 글)
//      예외: ①과 같은 개발자 글 · 「copy-check: 모델 지시문」 주석이 붙은 선언(모델에게 주는 지시문 — 화면 글 아님)
// 종료 코드: 0 통과 · 1 위반
import { readFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import ts from "typescript"

const ROOT = join(import.meta.dirname, "..")
export const COPY_FILE = "app/copy.ts"
export const MARK = "copy-check: 모델 지시문"
const HANGUL = /[ㄱ-ㆎ가-힣]/
// 해요체 끝: …해요 · …세요 · …어요 · …에요 · …까요 · …나요 · …죠 / 반말 끝: …한다. · …했다.(니다. 뺌)
export const HAEYO =
  /(?:[해세어아여워와봐줘돼되했었겠네에예까나]요|[가-힣]죠)(?=[.?!…]|["'`)\]]|\s|$)/
export const BANMAL = /(?<!니)다(?=[.?!])/
// 조사(블랙박스 채점 1회차 「담당자이(가)」 · 「빼기은」): 괄호로 둘 다 적은 조사 · 값(${…}) 바로 뒤의 고정 조사 →
// app/copy.ts의 iGa · eulReul · eunNeun · waGwa · euro로 값의 끝소리에 맞춰 고른다
export const JOSA_PAREN =
  /(?:을\(를\)|를\(을\)|은\(는\)|는\(은\)|이\(가\)|가\(이\)|과\(와\)|와\(과\)|\(으\)로)/
export const JOSA_AFTER = /^(?:을|를|은|는|이|가|과|와|으로|로)(?=[\s.,!?…]|$)/

/** @param {string} file @param {string} src */
const parse = (file, src) =>
  ts.createSourceFile(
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

/** 글 조각 — 문자열 · 템플릿 조각 · JSX 글 @param {ts.Node} n */
const textOf = (n) =>
  ts.isStringLiteral(n) ||
  ts.isNoSubstitutionTemplateLiteral(n) ||
  ts.isTemplateHead(n) ||
  ts.isTemplateMiddle(n) ||
  ts.isTemplateTail(n) ||
  ts.isJsxText(n)
    ? n.text
    : null

/** 가장 가까운 부름이 개발자 글 자리인가(console.* · new …Error · failSoft) @param {ts.Node} n */
function isDevText(n) {
  for (let p = n.parent; p; p = p.parent) {
    if (ts.isNewExpression(p)) return /Error$/.test(p.expression.getText())
    if (ts.isCallExpression(p)) {
      const callee = p.expression.getText()
      return /^console\.\w+$/.test(callee) || callee === "failSoft"
    }
    if (ts.isFunctionLike(p)) return false
  }
  return false
}

/** 앞 주석에 모델 지시문 표시가 있는 선언 안인가 @param {ts.Node} n @param {string} src */
function isModelPrompt(n, src) {
  for (let p = n.parent; p; p = p.parent) {
    const cs = ts.getLeadingCommentRanges(src, p.getFullStart()) ?? []
    if (cs.some((c) => src.slice(c.pos, c.end).includes(MARK))) return true
  }
  return false
}

/** @param {string} file @param {string} src @returns {{ line: number, text: string, node: ts.Node }[]} */
function pieces(file, src) {
  const sf = parse(file, src)
  /** @type {{ line: number, text: string, node: ts.Node }[]} */
  const out = []
  /** @param {ts.Node} n */
  const visit = (n) => {
    const t = textOf(n)
    if (t !== null && HANGUL.test(t))
      out.push({
        line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1,
        text: t,
        node: n,
      })
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return out
}

/** ① copy 밖 한글 화면 글 @param {{ file: string, src: string }[]} files */
export function outsideCopy(files) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files)
    for (const p of pieces(file, src))
      if (!isDevText(p.node))
        bad.push(
          `${file}:${p.line} · copy 밖 한글 화면 글 「${p.text.trim().slice(0, 30)}」`,
        )
  return bad
}

/** ② 끝맺음 @param {{ file: string, src: string }[]} files */
export function styleViolations(files) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files)
    for (const p of pieces(file, src)) {
      if (isDevText(p.node) || isModelPrompt(p.node, src)) continue
      const kind = HAEYO.test(p.text)
        ? "해요체"
        : BANMAL.test(p.text)
          ? "반말 끝맺음"
          : JOSA_PAREN.test(p.text)
            ? "괄호 조사"
            : (ts.isTemplateMiddle(p.node) || ts.isTemplateTail(p.node)) &&
                JOSA_AFTER.test(p.text)
              ? "값 뒤 고정 조사"
              : null
      if (kind)
        bad.push(
          `${file}:${p.line} · ${kind} 「${p.text.trim().slice(0, 30)}」`,
        )
    }
  return bad
}

/** 레포의 파일 목록을 나눔 @param {string[]} list git ls-files 결과 */
export function targets(list) {
  const code = list.filter((f) => /\.(tsx?|mjs|js)$/.test(f))
  return {
    outside: code.filter(
      (f) =>
        /^app\/.*\.tsx?$/.test(f) &&
        f !== COPY_FILE &&
        !f.startsWith("app/design/") &&
        !f.startsWith("app/layout-preview/"),
    ),
    style: code.filter(
      (f) =>
        f === COPY_FILE ||
        f.startsWith("app/layout-preview/") ||
        f.startsWith("lib/"),
    ),
  }
}

export function check(root = ROOT) {
  const list = execFileSync("git", ["ls-files"], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean)
  const t = targets(list)
  if (!list.includes(COPY_FILE)) return [`${COPY_FILE} 없음`]
  /** @param {string[]} fs */
  const read = (fs) =>
    fs.map((file) => ({ file, src: readFileSync(join(root, file), "utf8") }))
  return [...outsideCopy(read(t.outside)), ...styleViolations(read(t.style))]
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const bad = check()
  if (bad.length) {
    console.error(`문구 검사 걸림 ${bad.length}곳`)
    for (const b of bad) console.error(`  ${b}`)
    process.exit(1)
  }
  console.log("문구 검사 통과: 화면 글은 app/copy.ts 한 곳 · 합니다체")
}
