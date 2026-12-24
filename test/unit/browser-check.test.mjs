// 브라우저 점검(scripts/browser-check)의 판정 · 표 — 브라우저 없이. 엔진 셋 점검 자체는 pnpm verify:browser
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  classify,
  exitCode,
  KNOWN_LIMITS as REAL_LIMITS,
  table,
} from "../../scripts/browser-check/limits.mjs"

const KNOWN_LIMITS = [
  {
    id: "12 글자",
    engine: "webkit",
    match: /머리 [0-9]+px/,
    why: "견본",
  },
]

describe("브라우저 점검 판정", () => {
  it("결함 줄이 알려진 한계의 꼴 · 엔진과 맞을 때만 「한계」", () => {
    const o = { known: KNOWN_LIMITS, useLimits: true }
    expect(
      classify("12 글자 200%", "webkit", "결함", "머리 40px", o).verdict,
    ).toBe("한계")
    expect(
      classify("12 글자 200%", "chromium", "결함", "머리 40px", o).verdict,
    ).toBe("결함")
    expect(
      classify("12 글자 200%", "webkit", "결함", "본문 40px", o).verdict,
    ).toBe("결함")
    expect(
      classify("12 글자 200%", "webkit", "통과", "머리 40px", o).verdict,
    ).toBe("통과")
  })
  it("LIMITS=0(useLimits false)이면 한계를 쓰지 않음 — 위반 주입 · 전체 보기", () => {
    expect(
      classify("12 글자 200%", "webkit", "결함", "머리 40px", {
        known: KNOWN_LIMITS,
        useLimits: false,
      }).verdict,
    ).toBe("결함")
  })
  it("결함 · 확인 못 함이 있으면 종료 코드 1 · 관찰 · 한계 · 통과만이면 0", () => {
    const r = (/** @type {any} */ verdict) => ({
      id: "x",
      engine: "chromium",
      verdict,
      detail: "",
    })
    expect(exitCode([r("통과"), r("관찰"), r("한계")])).toBe(0)
    expect(exitCode([r("통과"), r("결함")])).toBe(1)
    expect(exitCode([r("확인 못 함")])).toBe(1)
  })
  it("점검 × 엔진 표 — 줄이 여럿이면 판정별 수 · 없는 칸은 —", () => {
    const t = table(
      [
        { id: "1 뒤로", engine: "chromium", verdict: "통과", detail: "" },
        { id: "1 뒤로", engine: "chromium", verdict: "결함", detail: "" },
        { id: "1 뒤로", engine: "webkit", verdict: "통과", detail: "" },
      ],
      ["chromium", "firefox", "webkit"],
    )
    expect(t).toContain("| 1 뒤로 | **결함** 1 · 통과 1 | — | 통과 |")
  })
})

// 점검이 고르는 요소는 보이는 것 가운데서만(R-314) — 같은 목록의 숨은 사본(좁은 폭 카드 · 0×0)을 고르면
// WebKit에서 누르기를 기다리다 시간이 다 되어 앱 결함처럼 보였다(연결 목록 맨 아래 줄 C10 · 대조 줄 링크)
const BC_DIR = join(import.meta.dirname, "../../scripts/browser-check")
/** 위반: .first() · .last() · .nth( 바로 앞이 filter({ visible: true })가 아님(공백 · 줄바꿈 무시) */
export function hiddenPickViolations(/** @type {string} */ src) {
  const flat = src.replace(/\s+/g, "")
  /** @type {string[]} */
  const bad = []
  for (const m of flat.matchAll(/\.(first|last)\(\)|\.nth\(/g)) {
    const i = m.index ?? 0
    if (!flat.slice(0, i).endsWith(".filter({visible:true})"))
      bad.push(flat.slice(Math.max(0, i - 50), i + 8))
  }
  return bad
}

describe("점검은 보이는 요소만 고름", () => {
  for (const f of readdirSync(BC_DIR).filter((f) => f.endsWith(".mjs")))
    it(f, () => {
      expect(
        hiddenPickViolations(readFileSync(join(BC_DIR, f), "utf8")),
      ).toEqual([])
    })
  it("검사가 위반을 잡음(견본)", () => {
    expect(hiddenPickViolations("page.locator(s).last().click()")).toHaveLength(
      1,
    )
    expect(
      hiddenPickViolations("page.getByRole('row')\n  .nth(2)"),
    ).toHaveLength(1)
    expect(
      hiddenPickViolations(
        "page.locator(s)\n  .filter({ visible: true })\n  .first()",
      ),
    ).toEqual([])
  })
})

describe("실제 한계 목록(kui 몫)은 꼴이 같을 때만 한계", () => {
  const ok =
    "확인 창 「처음부터 다시 받기」: 연 것 단추 · 링크(Enter 직전 초점 button) · 열면 초점이 창 안 true · Tab이 창 안 true · Esc로 닫힘 false · 닫힌 뒤 초점이 연 단추 true"
  const opts = { known: REAL_LIMITS, useLimits: true }
  it("확인 창 Esc만 안 됨 → 한계 · 가둠이나 되돌림까지 틀리면 결함", () => {
    expect(classify("7 키보드 — 창", "webkit", "결함", ok, opts).verdict).toBe(
      "한계",
    )
    expect(
      classify(
        "7 키보드 — 창",
        "webkit",
        "결함",
        ok.replace(
          "Esc로 닫힘 false",
          "Esc로 닫힘 false 〔Esc 직전 초점 button「취소」 · 떠 있는 풍선 · 펼침 0〕",
        ),
        opts,
      ).verdict,
    ).toBe("한계")
    for (const bad of [
      ok.replace("Tab이 창 안 true", "Tab이 창 안 false → Tab 1번째에 body"),
      ok.replace("연 단추 true", "연 단추 false → 초점이 간 곳 body"),
      ok.replace("확인 창", "입력 창"),
    ])
      expect(
        classify("7 키보드 — 창", "webkit", "결함", bad, opts).verdict,
      ).toBe("결함")
  })
  it("열자마자 Tab — 그 꼴만 한계", () => {
    expect(
      classify(
        "7 키보드 — 열자마자 Tab",
        "chromium",
        "결함",
        "서랍 「질문하기」: 창이 보인 뒤 초점이 들어가기 전 Tab이 창 밖 button「기간」로",
        opts,
      ).verdict,
    ).toBe("한계")
  })
  it("JS 꺼짐 — 까닭 안내가 보일 때만 한계", () => {
    const line =
      "로그인(HTML 폼) 됨 · 내용이 안 보임 19곳: /(제목 「통합 매출」 · 불러오는 중에 멈춤) · 연결 행 링크 이동 안 됨 · JS 필요 안내 보임 true"
    expect(
      classify("14 자바스크립트 꺼짐", "webkit", "결함", line, opts).verdict,
    ).toBe("한계")
    for (const bad of [
      line.replace("안내 보임 true", "안내 보임 false"),
      line.replace("로그인(HTML 폼) 됨", "로그인(HTML 폼) 안 됨"),
    ])
      expect(
        classify("14 자바스크립트 꺼짐", "webkit", "결함", bad, opts).verdict,
      ).toBe("결함")
  })
  it("아이폰 입력 칸 — kui 토큰 14px 한 가지일 때만 한계", () => {
    const line =
      "보이는 칸 27 가운데 16px 미만 27(14px) — 누르면 확대됨: / 「검색」 14px"
    expect(
      classify("16 아이폰 입력 칸", "webkit", "결함", line, opts).verdict,
    ).toBe("한계")
    for (const bad of [
      line.replace("(14px)", "(12px · 14px)"),
      line.replace("(14px)", "(15px)"),
    ])
      expect(
        classify("16 아이폰 입력 칸", "webkit", "결함", bad, opts).verdict,
      ).toBe("결함")
  })
})

/** 위반: 기다리지 않고 count()를 한 번 읽어 있음 · 없음을 정함(까닭 주석 count-ok: 없이) @param {string} src */
export function onceCountViolations(src) {
  return src
    .split("\n")
    .map((l, i) => ({ l, i: i + 1 }))
    .filter(
      ({ l }) =>
        /if \(!?\(?await [\w.]+\.count\(\)\)/.test(l) && !/count-ok:/.test(l),
    )
    .map(({ l, i }) => `${i}: ${l.trim()}`)
}

describe("점검은 목록을 기다린 뒤 있음 · 없음을 정함(R-323)", () => {
  it("점검 파일에 한 번 읽는 count 판단이 없음", () => {
    for (const f of readdirSync(BC_DIR).filter((x) => x.endsWith(".mjs")))
      expect(
        onceCountViolations(readFileSync(join(BC_DIR, f), "utf8")),
      ).toEqual([])
  })
  it("검사가 옛 꼴을 잡음(위반 주입)", () => {
    expect(
      onceCountViolations("        if (!(await row.count())) {"),
    ).toHaveLength(1)
    expect(onceCountViolations("  if (await b.count()) return b")).toHaveLength(
      1,
    )
    expect(
      onceCountViolations(
        "  if (await b.count()) return b // count-ok: 위에서 기다림",
      ),
    ).toEqual([])
  })
})

/**
 * 위반: 한 페이지에서 로그아웃한 뒤, 다른 페이지가 로그인 화면으로 갔는지 보지 않고 곧바로 누름(R-338).
 * 셸은 다른 탭의 로그아웃을 알림으로 받아 남은 탭을 로그인으로 보낸다(R-337) — 옛 화면 단추를 기다리면 「확인 못 함」.
 * 점검 하나(`id: "…"` 마디)마다: 「로그아웃」 메뉴를 누른 페이지 X 뒤에 다른 페이지 Y의 누름(`.click(`)이 있으면, 그 사이에 `"/login"` 갈래가 있어야 함
 * @param {string} src
 */
export function logoutOtherTabViolations(src) {
  return src
    .split(/\n\s*\{\n\s*id: "/)
    .slice(1)
    .flatMap((block) => {
      const id = block.slice(0, block.indexOf('"'))
      const out = block.match(
        /await (\w+)\.getByRole\("menuitem", \{ name: "로그아웃" \}\)\.click\(\)/,
      )
      if (!out || out.index === undefined) return []
      const after = block.slice(out.index + out[0].length)
      // 다른 페이지(Y)의 누름: `await Y` 로 시작하는 문장(다음 `await`까지 — 여러 줄 사슬)에 `.click(`이 있음
      const starts = [...after.matchAll(/await (\w+)/g)]
      const other = starts.find(
        (m, i) =>
          m[1] !== out[1] &&
          after
            .slice(m.index ?? 0, starts[i + 1]?.index ?? after.length)
            .includes(".click("),
      )
      if (!other) return []
      return after.slice(0, other.index).includes('"/login"') ? [] : [id]
    })
}

describe("다른 탭 로그아웃 뒤 점검은 로그인 화면 갈래를 먼저 봄(R-338)", () => {
  it("점검 파일에 그 꼴이 없음", () => {
    expect(
      logoutOtherTabViolations(
        readFileSync(join(BC_DIR, "checks.mjs"), "utf8"),
      ),
    ).toEqual([])
  })
  it("검사가 옛 꼴을 잡음(위반 주입)", () => {
    const head = `  {
    id: "L 견본",
    async run(t) {
      await b.getByRole("menuitem", { name: "로그아웃" }).click()
      await b.waitForURL(/\\/login/, { timeout: 10000 })
`
    const old = `${head}      await a
        .getByRole("button", { name: "지금 수집" })
        .first()
        .click()
    },
  },`
    const ok = `${head}      if (new URL(a.url()).pathname === "/login") return
      await a.getByRole("button", { name: "지금 수집" }).click()
    },
  },`
    const same = `${head}      await b.getByRole("link", { name: "로그인" }).click()
    },
  },`
    expect(logoutOtherTabViolations(`[\n${old}\n]`)).toEqual(["L 견본"])
    expect(logoutOtherTabViolations(`[\n${ok}\n]`)).toEqual([])
    expect(logoutOtherTabViolations(`[\n${same}\n]`)).toEqual([])
  })
})
