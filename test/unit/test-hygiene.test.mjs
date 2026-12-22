// 시험 · 실행기가 「남이 남긴 것」을 자기 것으로 읽지 않게 막는 검사(2026-12-19 e2e 7건 빨강의 원인 둘)
// ① next start를 띄우는 곳은 먼저 assertPortFree — 앞 실행이 남긴 서버가 포트를 쥐고 있으면 그 서버를 보고 지나감
// ② 시험의 mock.change 읽기는 id 표시(changeMark) 뒤만 — 같은 파일 안 앞 시험의 줄까지 세지 않게.
//    파일 사이는 resetQueue가 비운다(2026-12-20 — 비우지 않던 때 파일 차례가 바뀌자 T-74가 앞 파일의 끼어든 주문 15건까지 셈)
// ③ 로그인 버튼은 계정 값으로 고른다(loginButton) — 버튼 글(form[aria-label=…])로 고르면 글을 바꿀 때
//    시험이 모두 깨진다(2026-12-19 「담당자로」 → 「관리자로」 체험 버튼 글 바꿈에 e2e 4파일 빨강)
// ⑤ 쪽 머리 동작은 pressAction(press.mjs)으로 — 「더보기」로 접혔는지는 동작 수 · 폭이 정한다. 파일마다 베낀 도우미 둘 ·
//    자리를 가정한 시험(매출 「질문하기」)이 생겨 2026-12-22 CI 4건 빨강(재현 R-086)
// ⑥ beforeAll이 모은 표(COLLECT_TABLES)에 넣은 준비를 같은 파일의 시험 본문이 비우지 않는다(seedSales · resetQueue ·
//    CLEAR_COLLECTED_SQL) — 앞 시험이 뒤 시험의 준비를 지운다(2026-12-22 실제 모드 급증 질문 시험 · 재현 R-088). 준비는 그 시험 안에
// ⑦ e2e는 확인 출력의 제안 건수를 숫자로 단언하지 않는다 — 모의 매체 G는 날마다 캠페인 수가 달라 저절로 급증이 생기고
//    한국 00 – 09시에는 「어제」(UTC 날짜)가 시각 비율로 차올라 같은 코드가 시각에 따라 2건 · 3건이 된다(2026-12-23 CI 빨강 둘 · 재현 R-310).
//    주입한 캠페인이 제안 줄에 있는지를 단언한다
// ④ axe는 test/e2e/axe.mjs 한 곳에서만 돌리고 건너뛸 규칙(KNOWN)도 거기 하나 — 화면 시험 여덟 파일에 베낀 KNOWN을
//    디자인 시스템이 고친 뒤 따로 지워야 했다(2026-12-20 kriedombu-ui v0.12.0 · 재현 기록 「베낀 목록」)
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  COLLECT_TABLES,
  SEED_TABLES,
  SETTINGS_TABLES,
} from "../../lib/db/tables.mjs"
import { MOCK_KEEP_TABLES, MOCK_RESET_TABLES } from "../collect-kit.mjs"

const ROOT = join(import.meta.dirname, "../..")

/** @returns {string[]} */
function walk(/** @type {string} */ dir) {
  return readdirSync(dir).flatMap((f) => {
    if (f === "node_modules" || f.startsWith(".")) return []
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : /\.mjs$/.test(f) ? [p] : []
  })
}

/** 위반: next start를 띄우기 전에 assertPortFree를 부르지 않음 */
export function portViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files) {
    for (const m of src.matchAll(/\["start",\s*"-p"/g)) {
      const before = src.slice(0, m.index)
      const spawnAt = before.lastIndexOf("spawn(")
      const checkAt = before.lastIndexOf("await assertPortFree(")
      if (checkAt < 0 || checkAt > spawnAt || spawnAt - checkAt > 400)
        bad.push(file.replace(ROOT + "/", ""))
    }
  }
  return bad
}

/** 위반: mock.change를 읽는 SQL 글에 id 거름(id > …)이 없음. 표시를 재는 max(id)는 됨 */
export function changeReadViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files)
    for (const m of src.matchAll(/`[^`]*`|"[^"\n]*"|'[^'\n]*'/g)) {
      const s = m[0]
      if (!/\bfrom\s+mock\.change\b/i.test(s)) continue
      if (!/\bid\s*>|max\(id\)/i.test(s))
        bad.push(`${file.replace(ROOT + "/", "")}: ${s.slice(0, 60)}`)
    }
  return bad
}

/** 위반: e2e가 단추 누르기(쪽 page를 받는 press)를 제 파일에 다시 만듦 — 공용 press.mjs(누르기 전 보임 · 켜짐을 기다림)를 쓴다(8-H).
 *  HTTP 요청 도우미 press(cookie)는 단추가 아니라 뺀다 */
export function pressViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  const PAGE_PRESS =
    /async\s+function\s+press\s*\(\s*(\/\*\*\s*@type\s*\{import\("puppeteer"\)\.Page\}\s*\*\/\s*)?page\b/
  return files
    .filter(
      ({ file, src }) => !file.endsWith("/press.mjs") && PAGE_PRESS.test(src),
    )
    .map(({ file }) => file.replace(ROOT + "/", ""))
}

/** 위반: e2e가 머리 「더보기」를 제 파일에서 눌러 동작을 고름 — 공용 pressAction(press.mjs)을 쓴다 */
export function moreViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  const MORE = /press\(\s*\w+\s*,\s*"더보기"/
  return files
    .filter(({ file, src }) => !file.endsWith("/press.mjs") && MORE.test(src))
    .map(({ file }) => file.replace(ROOT + "/", ""))
}

/** 위반: beforeAll이 모은 표에 준비를 넣는데 같은 파일의 시험(it · test) 본문이 모은 표를 비움 */
export function arrangeWipeViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  const tables = COLLECT_TABLES.join("|")
  const ARRANGE = new RegExp(
    `INSERT INTO (${tables})\\b|seedSales\\(|writePage\\(|enqueue\\(`,
  )
  const WIPE = /seedSales\(|resetQueue\(|CLEAR_COLLECTED_SQL/
  return files
    .filter(({ src }) => {
      const marks = [
        ...src.matchAll(
          // 최상위 선언(함수 · 값)도 구간 경계 — 훅 사이에 둔 도우미 본문을 앞 훅으로 세지 않음
          /^\s*(beforeAll|beforeEach|afterAll|afterEach|it|test|describe)\(|^(?:export\s+)?(?:async\s+)?(?:function|const|let)\b/gm,
        ),
      ].map((m) => ({
        k: m[1] ?? "decl",
        i: /** @type {number} */ (m.index),
      }))
      const seg = (/** @type {number} */ i) => {
        const next = marks.find((m) => m.i > i)
        return src.slice(i, next ? next.i : src.length)
      }
      const of = (/** @type {string[]} */ ks) =>
        marks.filter((m) => ks.includes(m.k)).map((m) => seg(m.i))
      return (
        of(["beforeAll"]).some((b) => ARRANGE.test(b)) &&
        of(["it", "test"]).some((t) => WIPE.test(t))
      )
    })
    .map(({ file }) => file.replace(ROOT + "/", ""))
}

/** 위반: axe를 axe.mjs 밖에서 돌리거나(axe-core 가져오기 · axe.source 넣기 · axe.run) 건너뛸 목록(KNOWN)을 제 파일에 둠 */
export function axeViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  const OWN =
    /from\s+["']axe-core["']|require\(\s*["']axe-core["']|\baxe\.source\b|\baxe\.run\s*\(|\b(const|let|var)\s+KNOWN\b/
  return files
    .filter(({ file, src }) => !file.endsWith("/e2e/axe.mjs") && OWN.test(src))
    .map(({ file }) => file.replace(ROOT + "/", ""))
}

/** 위반: e2e가 새 쪽을 open-page.mjs 밖에서 엶 — 뒤 탭은 흘려 보낸 내용이 드러나지 않아(rAF 멈춤) 「불러오는 중」을 판정한다(8-H) */
export function newPageViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  return files
    .filter(
      ({ file, src }) =>
        !file.endsWith("/open-page.mjs") && /\.newPage\s*\(/.test(src),
    )
    .map(({ file }) => file.replace(ROOT + "/", ""))
}

/** 위반: e2e가 「제안 N건」을 숫자 그대로 단언(정규식 · 글 안의 「제안 2건」 — \d로 쓴 줄 고르기는 됨) */
export function proposalCountViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  return files
    .filter(({ src }) => /제안 [0-9]+건/.test(src))
    .map(({ file }) => file.replace(ROOT + "/", ""))
}

/** 위반: 로그인 폼을 글(aria-label)로 고름 */

export function loginSelectorViolations(
  /** @type {{ file: string, src: string }[]} */ files,
) {
  return files
    .filter(({ src }) => /form\[aria-label/.test(src))
    .map(({ file }) => file.replace(ROOT + "/", ""))
}

const read = (/** @type {string[]} */ dirs) =>
  dirs
    .flatMap((d) => walk(join(ROOT, d)))
    .map((file) => ({ file, src: readFileSync(file, "utf8") }))

/** 위반: 그 스키마(기본 public)의 표가 갈래 가운데 정확히 한 곳에 있지 않음 */
export function tableViolations(
  /** @type {string} */ schema,
  /** @type {Record<string, readonly string[]>} */ groups,
  of = "public",
) {
  const models = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)]
    .filter((m) => m[2].includes(`@@schema("${of}")`))
    .map((m) => m[1])
  /** @type {string[]} */
  const bad = []
  for (const t of models) {
    const n = Object.values(groups).filter((g) => g.includes(t)).length
    if (n !== 1) bad.push(`${t}: 갈래 ${n}곳`)
  }
  for (const [name, g] of Object.entries(groups))
    for (const t of g)
      if (!models.includes(t)) bad.push(`${name}의 ${t}: 스키마에 없음`)
  return bad
}

describe("시험 위생", () => {
  it("public 표는 모두 수집 · 시드 · 설정 중 한 갈래에(lib/db/tables.mjs)", () => {
    const schema = readFileSync(join(ROOT, "prisma/schema.prisma"), "utf8")
    expect(
      tableViolations(schema, {
        COLLECT_TABLES,
        SEED_TABLES,
        SETTINGS_TABLES,
      }),
    ).toEqual([])
  })

  it("mock 표는 모두 시험 정리가 비움 · 남김(까닭) 중 한 갈래에(test/collect-kit.mjs)", () => {
    const schema = readFileSync(join(ROOT, "prisma/schema.prisma"), "utf8")
    expect(
      tableViolations(schema, { MOCK_RESET_TABLES, MOCK_KEEP_TABLES }, "mock"),
    ).toEqual([])
    // 바뀜(끼어든 건 등)은 반드시 비움 — 남기면 파일 차례에 따라 원래 데이터와 견주는 시험이 틀림(T-74)
    expect(MOCK_RESET_TABLES).toContain("mock_change")
  })

  it("표 갈래 검사가 위반을 잡음(견본)", () => {
    const schema =
      'model a {\n  x Int\n  @@schema("public")\n}\nmodel b {\n  @@schema("public")\n}\nmodel m {\n  @@schema("mock")\n}\n'
    expect(tableViolations(schema, { X: ["a"], Y: ["a", "z"] })).toEqual([
      "a: 갈래 2곳",
      "b: 갈래 0곳",
      "Y의 z: 스키마에 없음",
    ])
  })

  it("next start를 띄우는 곳은 모두 먼저 포트가 비었는지 확인", () => {
    const files = read(["scripts", "test/e2e", "test/db"])
    const spawners = files.filter((f) => /\["start",\s*"-p"/.test(f.src))
    expect(spawners.length).toBeGreaterThanOrEqual(6)
    expect(portViolations(files)).toEqual([])
  })

  it("시험의 mock.change 읽기는 id 표시 뒤만", () => {
    const files = read(["test/e2e", "test/db"])
    expect(files.some((f) => /from\s+mock\.change/i.test(f.src))).toBe(true)
    expect(changeReadViolations(files)).toEqual([])
  })

  it("로그인 버튼은 계정 값으로 고름(loginButton)", () => {
    expect(loginSelectorViolations(read(["scripts", "test/e2e"]))).toEqual([])
  })

  it("e2e 새 쪽은 open-page.mjs로만(초점 흉내)", () => {
    expect(newPageViolations(read(["test/e2e"]))).toEqual([])
    expect(
      newPageViolations([
        { file: "/x/a.test.mjs", src: "const p = await ctx.newPage()" },
        {
          file: "/x/b.test.mjs",
          src: "(await browser.createBrowserContext()).newPage()",
        },
        { file: "/x/open-page.mjs", src: "await owner.newPage()" },
        { file: "/x/ok.test.mjs", src: "await openPage(ctx)" },
      ]),
    ).toEqual(["/x/a.test.mjs", "/x/b.test.mjs"])
  })

  it("e2e 단추 누르기는 공용 press.mjs만", () => {
    expect(pressViolations(read(["test/e2e"]))).toEqual([])
    expect(
      pressViolations([
        { file: "/x/bad.test.mjs", src: "async function press(\n  page," },
        {
          file: "/x/press.mjs",
          src: "export async function press(page, name) {",
        },
        { file: "/x/ok.test.mjs", src: 'import { press } from "./press.mjs"' },
        {
          file: "/x/bad2.test.mjs",
          src: 'async function press(\n  /** @type {import("puppeteer").Page} */ page,',
        },
        { file: "/x/http.test.mjs", src: "async function press(cookie) {" },
      ]),
    ).toEqual(["/x/bad.test.mjs", "/x/bad2.test.mjs"])
  })

  it("e2e 머리 동작 「더보기」는 공용 pressAction만", () => {
    expect(moreViolations(read(["test/e2e"]))).toEqual([])
    expect(
      moreViolations([
        { file: "/x/bad.test.mjs", src: 'await press(page, "더보기", "main")' },
        { file: "/x/press.mjs", src: 'await press(page, "더보기", "main")' },
        { file: "/x/ok.test.mjs", src: 'await pressAction(page, "질문하기")' },
      ]),
    ).toEqual(["/x/bad.test.mjs"])
  })

  it("beforeAll의 모은 표 준비를 시험 본문이 비우지 않음", () => {
    expect(arrangeWipeViolations(read(["test"]))).toEqual([])
    expect(
      arrangeWipeViolations([
        {
          file: "/x/bad.test.mjs",
          src: 'beforeAll(async () => {\n  await q(u, "INSERT INTO daily_group_total VALUES (1)")\n})\nit("a", async () => {\n  await seedSales(db, u)\n})',
        },
        {
          file: "/x/ok.test.mjs",
          src: 'beforeAll(async () => {\n  await q(u, "DELETE FROM agent_run")\n})\nit("a", async () => {\n  await seedSales(db, u)\n})\nit("b", async () => {\n  await q(u, "INSERT INTO daily_group_total VALUES (1)")\n})',
        },
        {
          file: "/x/ok3.test.mjs",
          src: 'beforeAll(async () => {\n  await q(u, "DELETE FROM agent_run")\n})\nasync function arrange() {\n  await q(u, "INSERT INTO daily_group_total VALUES (1)")\n}\nit("a", async () => {\n  await seedSales(db, u)\n  await arrange()\n})',
        },
        {
          file: "/x/ok2.test.mjs",
          src: 'beforeAll(async () => {\n  await seedSales(db, u)\n})\nafterAll(async () => {\n  await resetQueue(u)\n})\nit("a", async () => {})',
        },
      ]),
    ).toEqual(["/x/bad.test.mjs"])
  })

  it("axe는 test/e2e/axe.mjs 한 곳에서만(KNOWN도 거기 하나)", () => {
    expect(
      axeViolations(
        read(["test", "scripts"]).filter(
          (f) => f.file !== import.meta.filename,
        ),
      ),
    ).toEqual([])
    expect(
      axeViolations([
        { file: "/x/a.test.mjs", src: 'import axe from "axe-core"' },
        { file: "/x/b.test.mjs", src: "await page.evaluate(axe.source)" },
        {
          file: "/x/c.test.mjs",
          src: "const r = await window.axe.run(document)",
        },
        { file: "/x/d.test.mjs", src: "const KNOWN = [{ id: 'region' }]" },
        {
          file: "/x/e2e/axe.mjs",
          src: 'import axe from "axe-core"\nexport const KNOWN = []',
        },
        {
          file: "/x/ok.test.mjs",
          src: 'import { KNOWN, axeCheck } from "./axe.mjs"\nr.axe.length',
        },
      ]),
    ).toEqual([
      "/x/a.test.mjs",
      "/x/b.test.mjs",
      "/x/c.test.mjs",
      "/x/d.test.mjs",
    ])
  })

  it("e2e는 제안 건수를 숫자로 단언하지 않음(주입한 캠페인을 단언)", () => {
    expect(proposalCountViolations(read(["test/e2e"]))).toEqual([])
    expect(
      proposalCountViolations([
        {
          file: "/x/bad.mjs",
          src: "expect(r.stdout).toMatch(/이번 실행 제안 2건/)",
        },
        {
          file: "/x/ok.mjs",
          src: "lines.find((l) => /이번 실행 제안 \\d+건/.test(l))\nexpect(line).toMatch(/G1-01 \\d+원/)",
        },
      ]),
    ).toEqual(["/x/bad.mjs"])
  })

  it("검사가 위반을 잡음(견본)", () => {
    expect(
      loginSelectorViolations([
        {
          file: "/x/bad.mjs",
          src: "page.click('form[aria-label=\"x\"] button')",
        },
        { file: "/x/ok.mjs", src: 'page.click(loginButton("demo-a"))' },
      ]),
    ).toEqual(["/x/bad.mjs"])
    expect(
      portViolations([
        {
          file: "/x/bad.mjs",
          src: 'const p = spawn(next, ["start", "-p", "1"])',
        },
        {
          file: "/x/ok.mjs",
          src: 'await assertPortFree(1)\nconst p = spawn(next, ["start", "-p", "1"])',
        },
      ]),
    ).toEqual(["/x/bad.mjs"])
    expect(
      changeReadViolations([
        {
          file: "/x/a.mjs",
          src: `q("select * from mock.change where kind = 'revise'")\nq("select coalesce(max(id), 0) from mock.change")\nq(\`SELECT x\n FROM mock.change WHERE id > $1\`)`,
        },
      ]),
    ).toEqual(["/x/a.mjs: \"select * from mock.change where kind = 'revise'\""])
  })
})
