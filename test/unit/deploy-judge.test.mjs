// 배포 뒤 확인의 판정 · 함수 지역 검사(scripts/deploy/judge.mjs · region.mjs · 재현 기록 R-073)
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { COPY } from "../../app/copy"
import { FAULT_ON } from "../../scripts/deploy/agent-check.mjs"
import {
  JOB_NOT_FOUND,
  LOAD_ERROR,
  jobPage,
  runtimeLogs,
} from "../../scripts/deploy/judge.mjs"
import {
  VERCEL_REGION_OF,
  dbRegionOf,
  regionCheck,
  readVercelJson,
} from "../../scripts/deploy/region.mjs"

const ROOT = join(import.meta.dirname, "../..")
const ID = "815f7296-d6d2-449d-9f4e-a77852420717"
// 비밀번호 자리는 변수로(가드의 비밀 값 꼴 · 이메일 검사 — test/unit/supabase-env-fill.test.mjs와 같은 꼴)
const PW = "x".repeat(12)
/** @param {string} host @param {number} [port] */
const conn = (host, port = 6543) =>
  `postgresql://postgres.ref:${PW}@${host}:${port}/postgres`
const pooler = (/** @type {string} */ region) =>
  `${conn(`aws-0-${region}.pooler.supabase.com`)}?pgbouncer=true&connection_limit=1`

describe("작업 화면 판정 — ID 글자가 아니라 화면 글로", () => {
  it("판정 글이 화면 글(copy.ts)과 같음", () => {
    expect(JOB_NOT_FOUND).toBe(COPY.screens.job.notFound)
    expect(COPY.screens.job.error).toMatch(LOAD_ERROR)
  })
  it("R-365 배포 뒤 확인(에이전트 줄 A2)이 기다리는 사고 스위치 글이 화면 글(copy.ts)과 같음", () => {
    expect(FAULT_ON).toBe(COPY.screens.faults.setOn)
  })
  it("찾을 수 없음 화면에 주소의 ID가 실려도 notFound(옛 판정은 「보임」으로 틀림)", () => {
    const html = `<h2>${JOB_NOT_FOUND}</h2><script>self.__next_f.push([1,"[\\"id\\",\\"${ID}\\",\\"d\\"]"])</script>`
    expect(html.includes(ID)).toBe(true)
    expect(jobPage(html)).toBe("notFound")
  })
  it("읽기 실패 · 보임", () => {
    expect(jobPage(`<p>${COPY.screens.job.error}</p>`)).toBe("error")
    expect(jobPage(`<table><td>${ID}</td></table>`)).toBe("shown")
  })
})

describe("vercel logs --json 읽기", () => {
  const log = (/** @type {string} */ path, /** @type {string} */ m) =>
    JSON.stringify({
      type: "log",
      data: { requestPath: path, level: "error", message: m },
    })
  it("{type:log,data} 줄을 셈 · 요약 줄은 건너뜀(옛 판정은 맨 바깥 message를 찾아 늘 0줄)", () => {
    const out = [
      log("/", "통합 매출 수집 상태 읽기 실패 P2024"),
      log("/collect", "x"),
      JSON.stringify({ type: "summary", count: 2 }),
      "Fetching logs…",
    ].join("\n")
    const r = runtimeLogs(out)
    expect(r.unknown).toBe(0)
    expect(r.records.map((x) => x.requestPath)).toEqual(["/", "/collect"])
  })
  it("모르는 꼴 · 깨진 줄은 unknown으로(조용히 0줄이 되지 않게)", () => {
    const r = runtimeLogs(
      `${JSON.stringify({ level: "error", message: "옛 꼴" })}\n{broken`,
    )
    expect(r).toEqual({ records: [], unknown: 2 })
  })
})

describe("함수 지역 = DB 지역", () => {
  const t = (/** @type {string} */ id, /** @type {string} */ url) => ({
    id,
    databaseUrl: url,
  })
  it("풀러 호스트에서 AWS 지역 · 풀러가 아니면 null", () => {
    expect(dbRegionOf(pooler("ap-northeast-2"))).toBe("ap-northeast-2")
    expect(dbRegionOf(conn("aws-1-us-east-1.pooler.supabase.com", 5432))).toBe(
      "us-east-1",
    )
    expect(dbRegionOf(conn("db.ref.supabase.co", 5432))).toBe(null)
    expect(dbRegionOf("not a url")).toBe(null)
  })
  it("맞음 · 어긋남 · 지역 없음 · 고객사끼리 갈림 · 모르는 지역", () => {
    const a = t("a", pooler("ap-northeast-2"))
    const b = t("b", pooler("ap-northeast-2"))
    expect(regionCheck([a, b], { regions: ["icn1"] }).ok).toBe(true)
    const off = regionCheck([a, b], { regions: ["iad1"] })
    expect(off.ok).toBe(false)
    expect(off.lines.join("\n")).toContain('["icn1"]')
    expect(regionCheck([a, b], {}).ok).toBe(false)
    expect(
      regionCheck([a, t("b", pooler("us-east-1"))], { regions: ["icn1"] }).ok,
    ).toBe(false)
    expect(
      regionCheck([t("a", pooler("eu-central-2"))], { regions: ["fra1"] }).ok,
    ).toBe(false)
  })
  it("찍는 줄에 연결 문자열 · 호스트 · 비밀번호가 없음", () => {
    const url = pooler("ap-northeast-2")
    const r = regionCheck([t("a", url)], { regions: ["iad1"] })
    const text = r.lines.join("\n")
    for (const bit of [url, "pooler.supabase.com", "postgres.ref", PW])
      expect(text).not.toContain(bit)
  })
  it("vercel.json regions는 표에 있는 Vercel 지역 하나", () => {
    const regions = readVercelJson(ROOT).regions ?? []
    expect(regions).toHaveLength(1)
    expect(Object.values(VERCEL_REGION_OF)).toContain(regions[0])
    expect(
      JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8")).regions,
    ).toEqual(regions)
  })
})
