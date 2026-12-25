// 시험에 남은 옛 화면 글 검사(재현 R-358 — scripts/copy-stale.mjs)
// 고치기 전: R-357에서 app/copy.ts의 「주소의 기간을 읽지 못해 지난 7일로 보입니다」를 「최근 7일로」로 바꾸고
//   그 글을 글자 그대로 적은 e2e 시험(연결 상태 견본) 한 줄을 남겨 게이트 · CI의 e2e가 40분 뒤 빨강
import { execFileSync } from "node:child_process"
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { staleExpectations, textPieces } from "../../scripts/copy-stale.mjs"

const ROOT = join(import.meta.dirname, "..", "..")
const OLD = `export const COPY = { a: { periodReset: "주소의 기간을 읽지 못해 지난 7일로 보입니다", keep: "그대로 남는 글" } }\n`
const NEW = `export const COPY = { a: { periodReset: "주소의 기간을 읽지 못해 최근 7일로 보입니다", keep: "그대로 남는 글" } }\n`
const OLD_TEST = `it("상세", () => { see(["state=period", "주소의 기간을 읽지 못해 지난 7일로 보입니다"]) })\n`
const NEW_TEST = `it("상세", () => { see(["state=period", COPY.a.periodReset]) })\n`

describe("R-358 시험에 남은 옛 화면 글", () => {
  it("글 조각: 문자열 · 템플릿 조각 · 줄 번호", () => {
    expect(
      textPieces("x.mjs", 'const a = "가나다"\nconst b = `라마 ${x} 바사`\n'),
    ).toEqual([
      { text: "가나다", line: 1 },
      { text: "라마", line: 2 },
      { text: "바사", line: 2 },
    ])
  })

  it("옛 꼴: copy에서 빠진 글을 시험이 글자 그대로 기대 → 위반 하나(줄 번호 · 빠진 글)", () => {
    const v = staleExpectations({
      oldCopy: OLD,
      newCopy: NEW,
      corpus: NEW,
      tests: [{ file: "test/e2e/x.test.mjs", src: OLD_TEST }],
    })
    expect(v).toHaveLength(1)
    expect(v[0]).toMatch(
      /^test\/e2e\/x\.test\.mjs:1 「주소의 기간을 읽지 못해 지난 7일로 보입니다」/,
    )
  })

  it("빠진 글의 한 조각만 기대해도 위반 · 짧은 낱말(4자 아래)은 보지 않음", () => {
    const src = `see("못해 지난 7일로")\nsee("지난")\n`
    const v = staleExpectations({
      oldCopy: OLD,
      newCopy: NEW,
      corpus: NEW,
      tests: [{ file: "t.mjs", src }],
    })
    expect(v).toHaveLength(1)
    expect(v[0]).toMatch(/^t\.mjs:1 /)
  })

  it("새 꼴: 시험이 COPY에서 가져다 씀 → 위반 0", () => {
    expect(
      staleExpectations({
        oldCopy: OLD,
        newCopy: NEW,
        corpus: NEW,
        tests: [{ file: "t.mjs", src: NEW_TEST }],
      }),
    ).toEqual([])
  })

  it("copy에서 빠졌어도 앱 소스(lib/ 등)에 그 글이 남아 화면에 나가면 위반 아님 · copy가 그대로면 보지 않음", () => {
    const moved = staleExpectations({
      oldCopy: OLD,
      newCopy: NEW,
      corpus: `${NEW}\nconst s = "주소의 기간을 읽지 못해 지난 7일로 보입니다"\n`,
      tests: [{ file: "t.mjs", src: OLD_TEST }],
    })
    expect(moved).toEqual([])
    expect(
      staleExpectations({
        oldCopy: OLD,
        newCopy: OLD,
        corpus: OLD,
        tests: [{ file: "t.mjs", src: OLD_TEST }],
      }),
    ).toEqual([])
  })

  describe("명령: 임시 레포에서 앞 판 → 새 판 · 작업 트리", () => {
    const dir = mkdtempSync(join(tmpdir(), "copy-stale-"))
    afterAll(() => rmSync(dir, { recursive: true, force: true }))
    const git = (/** @type {string[]} */ args) =>
      execFileSync("git", args, { cwd: dir, encoding: "utf8" })
    /** @param {string[]} args */
    const run = (args) => {
      try {
        const out = execFileSync(
          process.execPath,
          ["scripts/copy-stale.mjs", ...args],
          { cwd: dir, encoding: "utf8", stdio: "pipe" },
        )
        return { code: 0, out }
      } catch (e) {
        const err = /** @type {{ status: number, stderr: string }} */ (e)
        return { code: err.status, out: err.stderr }
      }
    }
    const put = (/** @type {string} */ p, /** @type {string} */ s) => {
      mkdirSync(join(dir, p, ".."), { recursive: true })
      writeFileSync(join(dir, p), s)
    }
    const commit = (/** @type {string} */ m) => {
      git(["add", "-A"])
      git(["-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", m])
      return git(["rev-parse", "HEAD"]).trim()
    }

    git(["init", "-q"])
    git(["config", "user.email", "t@t"])
    git(["config", "user.name", "t"])
    mkdirSync(join(dir, "scripts"))
    cpSync(
      join(ROOT, "scripts/copy-stale.mjs"),
      join(dir, "scripts/copy-stale.mjs"),
    )
    symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"))
    writeFileSync(join(dir, ".gitignore"), "node_modules\n")
    const first = run(["HEAD"])
    put("app/copy.ts", OLD)
    put("test/e2e/x.test.mjs", OLD_TEST)
    const base = commit("앞 판")
    put("app/copy.ts", NEW)
    const bad = commit("copy만 바꿈")

    it("앞 판에 app/copy.ts가 없으면(첫 커밋 전) 알리고 통과", () => {
      expect(first.code).toBe(0)
    })

    it("옛 꼴(copy만 바꾼 커밋) 빨강 · 위반 줄에 파일:줄", () => {
      const r = run([base, bad])
      expect(r.code).toBe(1)
      expect(r.out).toContain("test/e2e/x.test.mjs:1")
    })

    it("새 꼴(시험도 COPY로 고친 작업 트리) 초록", () => {
      put("test/e2e/x.test.mjs", NEW_TEST)
      expect(run([base])).toMatchObject({ code: 0 })
    })

    it("R-365 실행기(scripts/)도 읽는 곳 — 옛 글을 기다리는 배포 뒤 확인은 빨강 · COPY로 고치면 초록", () => {
      put(
        "scripts/deploy/x.mjs",
        `await seen("주소의 기간을 읽지 못해 지난 7일로 보입니다")\n`,
      )
      git(["add", "scripts/deploy/x.mjs"]) // 작업 트리 꼴은 git이 아는 파일만 본다(커밋에 들어갈 것)
      const r = run([base])
      expect(r.code).toBe(1)
      expect(r.out).toContain("scripts/deploy/x.mjs:1")
      put("scripts/deploy/x.mjs", `await seen(COPY.a.periodReset)\n`)
      expect(run([base])).toMatchObject({ code: 0 })
    })

    it("앞 판을 주지 않으면 종료 2", () => {
      expect(run([]).code).toBe(2)
    })
  })

  it("훅 둘이 검사를 부름 — 커밋 훅은 HEAD · push 훅은 원격 커밋 → 보낼 커밋", () => {
    const pre = readFileSync(join(ROOT, ".githooks/pre-commit"), "utf8")
    const push = readFileSync(join(ROOT, ".githooks/pre-push"), "utf8")
    expect(pre).toContain("node scripts/copy-stale.mjs HEAD || exit 1")
    expect(push).toContain(
      'node scripts/copy-stale.mjs "$RSHA" "$LSHA" || exit 1',
    )
    // 커밋 훅의 검사는 가드(exec)보다 앞 — exec 뒤 줄은 돌지 않는다
    expect(pre.indexOf("copy-stale.mjs")).toBeLessThan(
      pre.indexOf("exec node scripts/guard.mjs"),
    )
  })
})
