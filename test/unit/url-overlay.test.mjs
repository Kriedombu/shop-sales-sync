// 주소에 남긴 창 · 서랍의 닫기는 주소가 아직 그 창을 가리킬 때만 주소를 바꾼다(lib/client/url-overlay.ts overlayInUrl).
// 까닭(재현 R-317 · 브라우저 점검 C5): kui 오버레이는 뒤로 가기로 주소가 바뀌면 스스로 닫으며 onOpenChange(false)를 부르는데,
// 닫기가 늘 router.push하자 알림 → 작업 서랍 → 뒤로가 수집 로그로 튀었다(같은 화면 안 뒤로도 같은 주소가 한 번 더 쌓임)
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../..")

/** @returns {string[]} */
function walk(/** @type {string} */ dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(f) ? [p] : []
  })
}

/** start 뒤 첫 여는 괄호({ 또는 ()부터 짝이 맞는 닫는 괄호까지 @param {string} src @param {number} start */
function block(src, start) {
  const open = src.slice(start).search(/[{(]/)
  if (open < 0) return ""
  let depth = 0
  for (let i = start + open; i < src.length; i++) {
    const c = src[i]
    if (c === "{" || c === "(") depth++
    else if (c === "}" || c === ")") {
      depth--
      if (depth === 0) return src.slice(start, i + 1)
    }
  }
  return src.slice(start)
}

/**
 * 위반: 닫기 처리기(const close… = () => … · onClose={…})가 router.push · replace를 부르는데 overlayInUrl로 거르지 않음
 * @param {{ file: string, src: string }[]} files
 */
export function closeNavViolations(files) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files)
    for (const m of src.matchAll(
      /const (close\w*) = \([^)]*\) =>|onClose=\{|onOpenChange=\{/g,
    )) {
      const body = m[0].startsWith("const")
        ? block(src, m.index + m[0].length)
        : block(src, m.index + m[0].length - 1)
      if (/router\.(push|replace)\(/.test(body) && !/overlayInUrl\(/.test(body))
        bad.push(
          `${file}:${src.slice(0, m.index).split("\n").length} ${m[1] ?? m[0]}`,
        )
    }
  return bad
}

const files = walk(join(ROOT, "app")).map((p) => ({
  file: relative(ROOT, p),
  src: readFileSync(p, "utf8"),
}))

describe("주소로 여는 창 · 서랍의 닫기", () => {
  it("닫기가 주소를 바꾸면 overlayInUrl로 거름", () => {
    expect(closeNavViolations(files)).toEqual([])
  })
  it("검사가 옛 꼴을 잡음(위반 주입)", () => {
    const old = `const closeJob = () => {
    setPicked(null)
    startOpen(() => router.push(jobHref(null), { scroll: false }))
  }`
    const oldProp = `<AuthDialog onClose={() => router.replace(path, { scroll: false })} />`
    expect(closeNavViolations([{ file: "a.tsx", src: old }])).toHaveLength(1)
    expect(closeNavViolations([{ file: "b.tsx", src: oldProp }])).toHaveLength(
      1,
    )
    const ok = old.replace(
      "    startOpen",
      '    if (overlayInUrl(path, "job"))\n      startOpen',
    )
    expect(closeNavViolations([{ file: "c.tsx", src: ok }])).toEqual([])
  })
  it("실제 앱에 걸러 낸 닫기가 넷(작업 · 실행 · 대조 건 서랍 · 은행 창)", () => {
    const n = files.filter((f) => /overlayInUrl\(/.test(f.src)).length
    expect(n).toBe(4)
  })
})

describe("열기 이동이 끝나기 전 닫기(R-320)", () => {
  /** 열기 transition(opening)이 있는 파일의 닫기가 opening ||을 담지 않음 @param {{ file: string, src: string }[]} fs */
  const bad = (fs) =>
    fs
      .filter((f) => /const \[opening, startOpen\]/.test(f.src))
      .flatMap((f) =>
        [...f.src.matchAll(/const (close\w*) = \(\) =>/g)]
          .filter((m) => {
            const body = block(f.src, (m.index ?? 0) + m[0].length)
            return /router\.push\(/.test(body) && !/opening \|\|/.test(body)
          })
          .map((m) => `${f.file} ${m[1]}`),
      )
  it("주소로 여는 서랍의 닫기는 여는 중에도 닫기 이동을 함", () => {
    expect(bad(files)).toEqual([])
  })
  it("검사가 옛 꼴을 잡음(위반 주입)", () => {
    const src = files.find((f) => f.file.endsWith("collect/collect-view.tsx"))
    expect(src).toBeTruthy()
    const old = {
      file: "x.tsx",
      src: String(src?.src).replace("opening || overlayInUrl", "overlayInUrl"),
    }
    expect(bad([old])).toHaveLength(1)
  })
})

describe("알림 줄 누름 뒤 router.refresh 없음(R-318)", () => {
  const src = readFileSync(
    join(ROOT, "app/(app)/notifications/notes-view.tsx"),
    "utf8",
  )
  /** onRowClick 몸 @param {string} s */
  const rowClick = (s) => {
    const i = s.indexOf("const onRowClick")
    return i < 0 ? "" : block(s, s.indexOf("=>", i))
  }
  it("줄 누름은 셸에 알리고 라우터 캐시를 비우지 않음", () => {
    const body = rowClick(src)
    expect(body).toContain("notesRead(")
    expect(body).not.toMatch(/router\.refresh\(/)
  })
  it("검사가 옛 꼴을 잡음(위반 주입)", () => {
    const old = src.replace("notesRead(1)", "router.refresh()")
    expect(rowClick(old)).toMatch(/router\.refresh\(/)
  })
})
