// 먼저 순서 5 판정 표 C29(plan a5-plan.md) · 결정 D-013 — 수집 코드의 정적 검사
// - 큐 잠금은 행 잠금만(권고 잠금 pg_advisory 없음 — 트랜잭션 풀러에서 지켜지지 않음)
// - 임대 · 시각은 clock_timestamp()(now()는 트랜잭션 시작 시각이라 잠금을 기다린 시간이 빠짐)
// - 트랜잭션 안에서 HTTP · 기다림 없음(고객사마다 연결 하나 — 연결을 쥔 채 네트워크를 기다리면 같은 인스턴스의 DB 일이 막힘)
// - 수집기는 데이터 · 토큰 요청을 send · tokenRequest로만(호출 제한 · 만료 규칙을 거침)
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const DIR = join(import.meta.dirname, "../../lib/collect")

/** 주석을 뺀 본문 */
const strip = (/** @type {string} */ s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1")

/** @returns {{ file: string, src: string }[]} */
export function collectSources(dir = DIR) {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".mjs"))
    .map((f) => ({ file: f, src: strip(readFileSync(join(dir, f), "utf8")) }))
}

/** `$transaction(` 호출마다 괄호가 닫힐 때까지의 본문 */
export function transactionBodies(/** @type {string} */ src) {
  return callBodies(src, "$transaction")
}

/** 함수 호출 `<name>(`마다 괄호가 닫힐 때까지의 본문 */
export function callBodies(
  /** @type {string} */ src,
  /** @type {string} */ name,
) {
  /** @type {string[]} */
  const out = []
  let i = src.indexOf(`${name}(`)
  while (i >= 0) {
    let depth = 0
    let j = i + name.length
    for (; j < src.length; j++) {
      if (src[j] === "(") depth++
      else if (src[j] === ")" && --depth === 0) break
    }
    out.push(src.slice(i, j + 1))
    i = src.indexOf(`${name}(`, j)
  }
  return out
}

/** 위반 목록 @param {{ file: string, src: string }[]} files */
export function violations(files) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files) {
    if (/pg_advisory/i.test(src)) bad.push(`${file}: pg_advisory`)
    if (/(?<![.\w])now\(\)/i.test(src)) bad.push(`${file}: now()`)
    for (const body of transactionBodies(src))
      for (const call of [
        "fetch(",
        "send(",
        "tokenRequest(",
        "request(",
        "sleep(",
        "setTimeout(",
      ])
        if (body.includes(call))
          bad.push(`${file}: 트랜잭션 안에서 ${call.slice(0, -1)}`)
    if (
      file !== "http.mjs" &&
      /import\s*{[^}]*\brequest\b[^}]*}\s*from\s*"\.\/http\.mjs"/.test(src)
    )
      bad.push(`${file}: request를 직접 가져옴`)
  }
  return bad
}

describe("C29 수집 코드 정적 검사", () => {
  it("lib/collect에 위반 없음", () => {
    const files = collectSources()
    expect(files.length).toBeGreaterThan(5)
    expect(violations(files)).toEqual([])
  })

  it("검사가 위반을 잡음(견본)", () => {
    const sample = [
      {
        file: "a.mjs",
        src: "await tx.$queryRaw`SELECT pg_advisory_xact_lock(1)`",
      },
      {
        file: "b.mjs",
        src: "const t = Date.now(); await tx.$queryRaw`SELECT lease_until <= now()`",
      },
      {
        file: "c.mjs",
        src: "await db.$transaction(async (tx) => { const r = await tokenRequest(http, p, {}); return f(r) }, X)",
      },
      { file: "d.mjs", src: 'import { request, send } from "./http.mjs"' },
      {
        file: "e.mjs",
        src: "await db.$transaction(async (tx) => { await x(); }); await tokenRequest(http, p, {})",
      },
    ]
    expect(violations(sample)).toEqual([
      "a.mjs: pg_advisory",
      "b.mjs: now()",
      "c.mjs: 트랜잭션 안에서 tokenRequest",
      "d.mjs: request를 직접 가져옴",
    ])
  })
})

/**
 * 계정 watermark를 쓰는 곳 — lib/collect/queue.mjs mergeWatermark 하나만(8-J: 옛 기간 다시 수집 · 옛 날짜 파일이
 * 「마지막으로 받은 기간 끝」을 앞날로 물려 「데이터 늦음」으로 보인 결함 — 쓰는 곳마다 `watermark ||`로 덮어썼다)
 * @param {{ file: string, src: string }[]} files
 */
export function watermarkWriters(files) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files) {
    const body =
      file.endsWith("lib/collect/queue.mjs") || file === "queue.mjs"
        ? src.replace(/export async function mergeWatermark\([\s\S]*?\n}\n/, "")
        : src
    if (/SET\s+watermark\s*=/i.test(body))
      bad.push(`${file}: watermark를 직접 씀`)
  }
  return bad
}

/** @param {string} dir @returns {{ file: string, src: string }[]} */
function sourcesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.(m?js|tsx?)$/.test(e.name))
    .map((e) => {
      const full = join(e.parentPath, e.name)
      return {
        file: full.slice(join(DIR, "../..").length + 1),
        src: strip(readFileSync(full, "utf8")),
      }
    })
}

describe("watermark를 쓰는 곳은 mergeWatermark 하나 (8-J)", () => {
  it("lib · app에 위반 없음(시험 DB 비우기 lib/db/tables.mjs는 뺌)", () => {
    const root = join(DIR, "../..")
    const files = [
      ...sourcesUnder(join(root, "lib")),
      ...sourcesUnder(join(root, "app")),
    ].filter((f) => f.file !== "lib/db/tables.mjs")
    expect(files.length).toBeGreaterThan(50)
    expect(watermarkWriters(files)).toEqual([])
  })

  it("검사가 위반을 잡음(견본)", () => {
    expect(
      watermarkWriters([
        {
          file: "lib/ops/x.ts",
          src: "await tx.$executeRaw`UPDATE source_account SET watermark = watermark || ${j}::jsonb`",
        },
        {
          file: "lib/collect/queue.mjs",
          src: "export async function mergeWatermark(tx) {\n  await tx.$executeRaw`UPDATE source_account SET watermark = ${m}::jsonb`\n}\nasync function f() { await tx.$executeRaw`UPDATE source_account SET watermark = '{}'` }",
        },
        {
          file: "lib/collect/queue.mjs",
          src: "export async function mergeWatermark(tx) {\n  await tx.$executeRaw`UPDATE source_account SET watermark = ${m}::jsonb`\n}\n",
        },
      ]),
    ).toEqual([
      "lib/ops/x.ts: watermark를 직접 씀",
      "lib/collect/queue.mjs: watermark를 직접 씀",
    ])
  })
})

/**
 * void를 돌려주는 PostgreSQL 함수를 $queryRaw로 부르는 곳(뒤 순서 12 · 재현 R-080 — Prisma가 void 열을 읽지 못해
 * P2010이 나고 mock 예산 바꾸기가 503이 됨). 값이 필요 없는 호출은 $executeRaw로 부른다
 * @param {{ file: string, src: string }[]} files
 */
export function voidQueryRaw(files) {
  /** @type {string[]} */
  const bad = []
  const re =
    /\$queryRaw(?:Unsafe)?\s*(?:`|\(\s*["'`])\s*SELECT\s+(pg_advisory_(?:xact_)?lock(?:_shared)?|pg_sleep(?:_for|_until)?|pg_notify)\s*\(/gi
  for (const { file, src } of files)
    for (const m of src.matchAll(re)) bad.push(`${file}: $queryRaw로 ${m[1]}`)
  return bad
}

describe("void를 돌려주는 함수는 $executeRaw로 (R-080)", () => {
  it("lib · app · scripts에 위반 없음", () => {
    const root = join(DIR, "../..")
    const files = ["lib", "app", "scripts"].flatMap((d) =>
      sourcesUnder(join(root, d)),
    )
    expect(files.length).toBeGreaterThan(50)
    expect(voidQueryRaw(files)).toEqual([])
  })

  it("검사가 위반을 잡음(견본)", () => {
    expect(
      voidQueryRaw([
        {
          file: "a.mjs",
          src: "await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${k}))`",
        },
        {
          file: "b.mjs",
          src: 'await tx.$queryRawUnsafe("select pg_sleep(1)")',
        },
        {
          file: "c.mjs",
          src: "await tx.$executeRaw`SELECT pg_advisory_xact_lock(1)`; await tx.$queryRaw`SELECT pg_try_advisory_lock(1)`",
        },
      ]),
    ).toEqual([
      "a.mjs: $queryRaw로 pg_advisory_xact_lock",
      "b.mjs: $queryRaw로 pg_sleep",
    ])
  })
})

/**
 * 사건 줄(job_event · recon_event)을 넣는 곳은 시각 칸을 clock_timestamp()로 직접 적는다(R-325 — 기본값 now()는
 * 트랜잭션 시작 시각이라 같은 트랜잭션에서 clock_timestamp()로 찍은 복구 시각이 끝 사건보다 늦게 보였다).
 * 칸을 빼거나(기본값에 맡김) Prisma create로 넣으면 위반
 * @param {{ file: string, src: string }[]} files
 */
export function eventTimeDefaults(files) {
  /** @type {Record<string, string>} */
  const col = { job_event: "occurred_at", recon_event: "at" }
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files) {
    for (const m of src.matchAll(
      /INSERT\s+INTO\s+(job_event|recon_event)\s*\(([^)]*)\)/gi,
    )) {
      const table = m[1].toLowerCase()
      const cols = m[2].split(",").map((c) => c.trim().toLowerCase())
      if (!cols.includes(col[table]))
        bad.push(`${file}: ${table} 시각을 기본값 now()에 맡김`)
    }
    for (const m of src.matchAll(/\.(jobEvent|reconEvent)\.create(?:Many)?\(/g))
      bad.push(`${file}: ${m[1]}를 Prisma create로 넣음`)
  }
  return bad
}

describe("사건 줄의 시각은 clock_timestamp()로 직접 (R-325)", () => {
  it("lib · app · scripts에 위반 없음", () => {
    const root = join(DIR, "../..")
    const files = ["lib", "app", "scripts"].flatMap((d) =>
      sourcesUnder(join(root, d)),
    )
    expect(files.length).toBeGreaterThan(50)
    expect(
      files.filter((f) =>
        /INSERT\s+INTO\s+(job_event|recon_event)/i.test(f.src),
      ).length,
    ).toBeGreaterThanOrEqual(4)
    expect(eventTimeDefaults(files)).toEqual([])
  })

  it("검사가 위반을 잡음(견본)", () => {
    expect(
      eventTimeDefaults([
        {
          file: "a.mjs",
          src: "await q.$executeRaw`INSERT INTO job_event (request_id, tenant, type) VALUES (${a}, ${b}, ${c})`",
        },
        {
          file: "b.mjs",
          src: "await q.$executeRaw`INSERT INTO job_event (occurred_at, request_id) VALUES (clock_timestamp(), ${a})`",
        },
        {
          file: "c.ts",
          src: "await tx.$executeRaw`INSERT INTO recon_event (case_key, kind, detail) VALUES (${k}, ${x}, ${d})`",
        },
        { file: "d.ts", src: "await db.jobEvent.create({ data })" },
      ]),
    ).toEqual([
      "a.mjs: job_event 시각을 기본값 now()에 맡김",
      "c.ts: recon_event 시각을 기본값 now()에 맡김",
      "d.ts: jobEvent를 Prisma create로 넣음",
    ])
  })
})

describe("시험 파일이 큐를 남기지 않음", () => {
  it("resetQueue를 쓰는 시험 파일은 afterAll에서도 큐를 비움(파일 순서는 지난 실행 기록으로 정해져 CI와 다를 수 있음)", () => {
    const root = join(import.meta.dirname, "..")
    /** @type {string[]} */
    const bad = []
    for (const dir of ["db", "e2e"])
      for (const f of readdirSync(join(root, dir)).filter((x) =>
        x.endsWith(".test.mjs"),
      )) {
        const src = readFileSync(join(root, dir, f), "utf8")
        if (
          src.includes("resetQueue") &&
          !callBodies(src, "afterAll").some((b) => b.includes("resetQueue("))
        )
          bad.push(`${dir}/${f}`)
      }
    expect(bad).toEqual([])
  })
})

const STOP = /[\w$]+\??\.stop(?:\?\.)?\(\)/g
const CLEANUP = /\b(?:resetQueue|resetSettings|clean|q)\(|TRUNCATE|DELETE FROM/

/**
 * 띄운 앱 끄기 위반(2026-12-22 R-100) — ① stop()을 기다리지 않음(`await` · 화살표 반환 없이) ② afterAll에서 끄기 전에 DB를 비움.
 * SIGTERM만 보내고 바로 TRUNCATE하면 아직 도는 서버 작업(연결 뒤 다시 받기)과 교착이 났다(recon-screen 11번 중 5번)
 * @param {{ file: string, src: string }[]} files
 */
export function stopViolations(files) {
  /** @type {string[]} */
  const bad = []
  for (const { file, src } of files) {
    const code = strip(src)
    for (const m of code.matchAll(STOP)) {
      const before = code.slice(Math.max(0, (m.index ?? 0) - 6), m.index)
      if (!/(?:await |=> )$/.test(before))
        bad.push(`${file}: 기다리지 않는 ${m[0]}`)
    }
    for (const body of callBodies(code, "afterAll")) {
      const s = body.search(new RegExp(STOP.source))
      const c = body.search(CLEANUP)
      if (s >= 0 && c >= 0 && c < s)
        bad.push(`${file}: afterAll에서 앱을 끄기 전에 DB 정리`)
    }
  }
  return bad
}

describe("띄운 앱은 끝날 때까지 기다려 끈 뒤 정리(R-100)", () => {
  it("e2e 시험 · 앱을 띄우는 스크립트: stop()을 모두 기다림 · afterAll에서 끄기가 DB 정리보다 먼저", () => {
    const root = join(import.meta.dirname, "../..")
    const files = [
      ...readdirSync(join(root, "test/e2e"))
        .filter((x) => x.endsWith(".mjs"))
        .map((f) => `test/e2e/${f}`),
      ...["scripts/db/supabase.mjs", "scripts/repro/scenario.mjs"],
      ...readdirSync(join(root, "scripts/demo"))
        .filter((x) => x.endsWith(".mjs"))
        .map((f) => `scripts/demo/${f}`),
    ].map((file) => ({ file, src: readFileSync(join(root, file), "utf8") }))
    const one = new RegExp(STOP.source)
    expect(files.filter((f) => one.test(f.src)).length).toBeGreaterThan(20)
    expect(stopViolations(files)).toEqual([])
  })

  it("위반 주입: 기다리지 않는 끄기 · 끄기 전 정리는 걸리고 바른 꼴은 지나감", () => {
    expect(
      stopViolations([
        {
          file: "a",
          src: "afterAll(async () => {\n  srv?.stop()\n  await resetQueue(u)\n})",
        },
        {
          file: "b",
          src: "afterAll(async () => {\n  await resetQueue(u)\n  await srv?.stop()\n})",
        },
        { file: "c", src: "try {\n  x()\n} finally {\n  s.stop()\n}" },
        { file: "d", src: "} finally {\n  mock.stop?.()\n}" },
        {
          file: "ok",
          src: "afterAll(async () => {\n  await browser?.close()\n  await srv?.stop()\n  await resetQueue(u)\n  await clean()\n})\nafterAll(() => srv?.stop())\nawait mock.stop?.()",
        },
      ]),
    ).toEqual([
      "a: 기다리지 않는 srv?.stop()",
      "b: afterAll에서 앱을 끄기 전에 DB 정리",
      "c: 기다리지 않는 s.stop()",
      "d: 기다리지 않는 mock.stop?.()",
    ])
  })
})

// 먼저 순서 6 결정 6-1 ① · 계획 6-C 3 — 겹쳐 받기 꼴(오프셋 채널 O · 쪽 번호 채널 P)
// 결과로 보는 시험은 test/e2e/versions.test.mjs V9 · V12(위반 주입 5 · 7이 빨강) — 여기서는 식이 바뀌면 바로 빨강
describe("시험이 시드 계정 수를 숫자로 박지 않음", () => {
  // 뒤 순서 13에서 계정이 12 → 21이 되자 db · e2e 시험 열 곳이 「12」 · 「11」을 박아 CI가 빨강(2026-12-22 c8c64e2) —
  // 작업 · 계정 수는 collect-kit의 SEED_ACCOUNTS로
  const COUNT =
    /\b(enqueued|done|jobs|jobIds|cancelled|acc|cred)\b[^\n]{0,30}?[(:]\s*(1[12]|2[01])\b|작업 (1[12]|2[01])개/
  it("db · e2e 시험 파일에 작업 · 계정 수 숫자(11 · 12 · 20 · 21)가 없음", () => {
    const root = join(import.meta.dirname, "..")
    /** @type {string[]} */
    const bad = []
    for (const dir of ["db", "e2e"])
      for (const f of readdirSync(join(root, dir)).filter((x) =>
        x.endsWith(".test.mjs"),
      ))
        readFileSync(join(root, dir, f), "utf8")
          .split("\n")
          .forEach((line, i) => {
            if (COUNT.test(line))
              bad.push(`${dir}/${f}:${i + 1} ${line.trim()}`)
          })
    expect(bad).toEqual([])
  })
  it("견본: 박은 숫자를 잡고 시드 값 · 다른 숫자는 넘김", () => {
    for (const x of [
      "expect(r.enqueued).toBe(12)",
      "{ enqueued: 11, skipped: [] }",
      "expect(out).toMatchObject({ done: 12, waiting: 0 })",
      "expect(c).toEqual({ a: { jobs: 12, trig: 2 } })",
      "data: { cancelled: 12, requested: 0 }",
      "acc: 21,",
      'toContain("작업 12개 중")',
      "expect(r.data.jobIds).toHaveLength(11)",
    ])
      expect(COUNT.test(x), x).toBe(true)
    for (const x of [
      "expect(r.enqueued).toBe(SEED_ACCOUNTS)",
      "expect(out.done).toBe(1)",
      "expect(h).toHaveLength(12)",
      "expect(rows).toHaveLength(20)",
      "jobs: SEED_ACCOUNTS, trig: 2",
    ])
      expect(COUNT.test(x), x).toBe(false)
  })
})

describe("계정을 브랜드와 묶는 조회는 LEFT JOIN (뒤 순서 13 · lib/db/brand.mjs)", () => {
  // 모의은행 K 계정은 브랜드가 없다 — INNER JOIN이면 작업 상세 · 같은 실행 작업 · 끝내 실패 띠 · 내보내기 · 확인 목록에서
  // 소리 없이 빠졌다(2854689 CI: 내보내기 줄 20 ≠ 작업 21). 브랜드 없는 계정을 일부러 빼는 조회만 까닭과 함께 예외
  const INNER =
    /(?<!LEFT\s+)\bJOIN\s+brand\s+(\w+)\s+ON\s+\1\.id\s*=\s*\w+\.brand_id\b/
  /** @type {Record<string, string>} */
  const EXCEPT = {
    "lib/notify/after-run.mjs":
      "브랜드마다 매출 · 광고 지표(브랜드 없는 계정은 견줄 대상 아님)",
    "lib/recon/recompute.mjs": "정산서 계정만(늘 브랜드가 있음)",
    "lib/agent/runs.ts": "광고 예산 제안(매체 계정 — 늘 브랜드가 있음)",
    "lib/agent/spikes.mjs": "광고비 급증(매체 계정 — 늘 브랜드가 있음)",
  }
  it("lib · app에 예외 밖 INNER JOIN 없음 · 예외는 아직 INNER JOIN을 씀(낡은 예외 없음)", () => {
    const all = [
      ...sourcesUnder(join(DIR, "..")),
      ...sourcesUnder(join(DIR, "../../app")),
    ]
    const hit = all.filter(({ src }) => INNER.test(src)).map(({ file }) => file)
    expect(hit.filter((f) => !(f in EXCEPT))).toEqual([])
    expect(Object.keys(EXCEPT).filter((f) => !hit.includes(f))).toEqual([])
  })
  it("견본: INNER JOIN을 잡고 LEFT JOIN · 다른 열은 넘김", () => {
    for (const x of [
      "JOIN source s ON s.code = a.source_code\n     JOIN brand b ON b.id = a.brand_id",
      "FROM c JOIN brand x ON x.id = c.brand_id",
    ])
      expect(INNER.test(x), x).toBe(true)
    for (const x of [
      "LEFT JOIN brand b ON b.id = a.brand_id",
      "LEFT  JOIN brand b ON b.id = a.brand_id",
      "FROM cost_rate c JOIN brand b ON b.id = c.target",
    ])
      expect(INNER.test(x), x).toBe(false)
  })
})

describe("곳이 사고를 받는지는 글자만 보지 않음 (뒤 순서 13 · lib/faults/catalog.mjs faultSupported)", () => {
  // 정산서 P와 모의몰 P는 글자가 같다 — 글자만 보면 은행 · 정산서 사고 칸이 판매 곳에도 생겼다(사고 스위치 칸 98 ≠ 61 · 0654072 CI)
  const LETTER_ONLY = /\.sources\b[^;\n]*\.includes\(\s*\w+\.letter\s*\)/
  /** @type {Record<string, string>} */
  const EXCEPT = {
    "lib/faults/catalog.mjs": "faultSupported 자신(글자 뒤에 종류를 봄)",
    "lib/mock/store.mjs":
      "모의 서버의 supports(글자 뒤에 종류를 봄 · 앱과 따로 도는 서버)",
  }
  it("lib · app에 예외 밖 글자만 보는 판정 없음 · 예외는 아직 그 꼴(낡은 예외 없음)", () => {
    const all = [
      ...sourcesUnder(join(DIR, "..")),
      ...sourcesUnder(join(DIR, "../../app")),
    ]
    const hit = all
      .filter(({ src }) => LETTER_ONLY.test(src))
      .map(({ file }) => file)
    expect(hit.filter((f) => !(f in EXCEPT))).toEqual([])
    expect(Object.keys(EXCEPT).filter((f) => !hit.includes(f))).toEqual([])
  })
  it("견본: 글자만 보는 판정을 잡고 공용 함수는 넘김", () => {
    expect(
      LETTER_ONLY.test(
        'if (!(f.sources as readonly string[]).includes(r.letter)) return ""',
      ),
    ).toBe(true)
    expect(LETTER_ONLY.test("!f.sources.includes(s.letter)")).toBe(true)
    expect(LETTER_ONLY.test("if (!faultSupported(r.code, f.code))")).toBe(false)
  })
})

describe("겹쳐 받기 꼴 (먼저 순서 6)", () => {
  it("모의몰 O: 다음 오프셋은 offset + 100 − 겹침(20) · 끝 응답의 total을 첫 total과 견줌", async () => {
    const { OFFSET_OVERLAP } = await import("../../lib/collect/config.mjs")
    expect(OFFSET_OVERLAP).toBe(20)
    const src = strip(readFileSync(join(DIR, "sources.mjs"), "utf8")).replace(
      /\s+/g,
      " ",
    )
    expect(src).toContain("offset: offset + 100 - OFFSET_OVERLAP")
    expect(src).toContain("last && firstTotal - total > OFFSET_OVERLAP")
  })

  it("모의몰 P: 끊긴 작업은 k−1쪽부터 · 겹친 첫 쪽은 같은 페이지 중복(F06)으로 보지 않음 · 다른 곳은 그대로", async () => {
    const { ADAPTERS } = await import("../../lib/collect/sources.mjs")
    const { resumeCursor } = await import("../../lib/collect/run.mjs")
    const saved = {
      from: "2026-12-01",
      to: "2026-12-05",
      page: 3,
      prev_sig: "s2",
      first_sig: "s1",
    }
    expect(resumeCursor(ADAPTERS["mall-p"], saved)).toEqual({
      ...saved,
      page: 2,
      prev_sig: null,
      first_sig: "s1",
    })
    expect(resumeCursor(ADAPTERS["mall-p"], { ...saved, page: 2 })).toEqual({
      ...saved,
      page: 1,
      prev_sig: null,
      first_sig: null,
    })
    const one = { ...saved, page: 1 }
    expect(resumeCursor(ADAPTERS["mall-p"], one)).toBe(one)
    for (const s of ["mall-c", "mall-o", "mall-l", "ad-g", "ad-m"])
      expect(resumeCursor(ADAPTERS[s], saved), s).toBe(saved)
  })
})

// 설정 값이 실제로 쓰이는지(먼저 순서 11 · 재현 R-070 — README가 인용하는 값 둘이 코드에서 쓰이지 않던 일)
// Next의 maxDuration은 정적 숫자여야 해서 상수를 불러올 수 없다 → 숫자가 RUN_LIMIT_SEC와 같은지 본다
describe("수집 설정 값", () => {
  const ROOT = join(import.meta.dirname, "../..")
  /** @returns {string[]} */
  const files = (/** @type {string} */ dir) =>
    readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(ts|tsx|mjs)$/.test(f))
      .map((f) => join(dir, f))
  const code = [...files("app"), ...files("lib"), "proxy.ts"]
    .filter(
      (f) => !f.startsWith("app/design") && !f.startsWith("app/layout-preview"),
    )
    .map((f) => ({ f, src: strip(readFileSync(join(ROOT, f), "utf8")) }))

  it("config.mjs의 내보낸 값은 모두 다른 곳에서 쓰임(RUN_LIMIT_SEC는 아래 maxDuration 견줌으로)", async () => {
    const cfg = await import("../../lib/collect/config.mjs")
    const unused = Object.keys(cfg).filter(
      (k) =>
        k !== "RUN_LIMIT_SEC" &&
        !code.some(
          (x) =>
            x.f !== join("lib", "collect", "config.mjs") &&
            new RegExp(`\\b${k}\\b`).test(x.src),
        ),
    )
    expect(unused).toEqual([])
  })

  it("한 실행의 작업 수 JOBS_PER_RUN = 고객사 시드 계정 수(예약 한 번의 작업이 한 실행에 모두 듦 — 뒤 순서 13에서 계정이 12 → 21)", async () => {
    const { JOBS_PER_RUN } = await import("../../lib/collect/config.mjs")
    const { SEED_ACCOUNTS, seedPairs } = await import("../../lib/db/seed.mjs")
    expect(SEED_ACCOUNTS).toBe(seedPairs("b").length)
    expect(JOBS_PER_RUN).toBe(SEED_ACCOUNTS)
  })

  it("함수 한도 maxDuration 숫자 = RUN_LIMIT_SEC", async () => {
    const { RUN_LIMIT_SEC } = await import("../../lib/collect/config.mjs")
    const found = code.flatMap(({ f, src }) =>
      [...src.matchAll(/export const maxDuration = (\d+)/g)].map((m) => ({
        f,
        n: Number(m[1]),
      })),
    )
    expect(found.length).toBeGreaterThan(0)
    expect(found.filter((x) => x.n !== RUN_LIMIT_SEC)).toEqual([])
  })

  it("견본: 쓰이지 않는 이름 · 다른 숫자를 잡음", () => {
    const src = "export const maxDuration = 60\nconst A = 1"
    expect(
      [...src.matchAll(/export const maxDuration = (\d+)/g)].map((m) =>
        Number(m[1]),
      ),
    ).toEqual([60])
    expect(new RegExp("\\bNOT_USED\\b").test(src)).toBe(false)
  })
})
