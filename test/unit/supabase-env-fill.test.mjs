import { describe, expect, it } from "vitest"
import {
  deriveUrls,
  FillError,
  renderEnv,
} from "../../scripts/supabase-env-fill.mjs"

// 지어낸 값(실제 프로젝트 아님)
const REF = "abcdefghij0123456789"
const HOST = "aws-1-ap-northeast-2.pooler.supabase.com"
const TX = `postgresql://postgres.${REF}:[YOUR-PASSWORD]@${HOST}:6543/postgres`
const SESSION = `postgresql://postgres.${REF}:[YOUR-PASSWORD]@${HOST}:5432/postgres`

describe("deriveUrls", () => {
  it("트랜잭션 풀러 문자열에서 두 연결을 만든다", () => {
    const r = deriveUrls(TX, "pw")
    expect(r.ref).toBe(REF)
    expect(r.hasPassword).toBe(false)
    const run = new URL(r.databaseUrl)
    expect(run.port).toBe("6543")
    expect(run.searchParams.get("pgbouncer")).toBe("true")
    expect(run.searchParams.get("connection_limit")).toBe("1")
    expect(run.password).toBe("pw")
    const mig = new URL(r.directUrl)
    expect(mig.port).toBe("5432")
    expect(mig.search).toBe("")
    expect(mig.hostname).toBe(HOST)
    expect(decodeURIComponent(mig.username)).toBe(`postgres.${REF}`)
  })

  it("세션 풀러 문자열을 넣어도 결과가 같다(바꿔 넣는 실수가 생기지 않음)", () => {
    expect(deriveUrls(SESSION, "pw")).toEqual(deriveUrls(TX, "pw"))
  })

  it("비밀번호의 특수 문자를 퍼센트 부호로 바꾸고 되읽으면 원래 값", () => {
    const pw = "a@b:c/d?e#f%g h"
    const r = deriveUrls(TX, pw)
    for (const url of [r.databaseUrl, r.directUrl]) {
      const u = new URL(url)
      expect(decodeURIComponent(u.password)).toBe(pw)
      expect(u.hostname).toBe(HOST)
      expect(u.pathname).toBe("/postgres")
    }
  })

  it("문자열에 비밀번호가 이미 있으면 그것을 쓴다", () => {
    const r = deriveUrls(TX.replace("[YOUR-PASSWORD]", "p%40ss"), undefined)
    expect(r.hasPassword).toBe(true)
    expect(decodeURIComponent(new URL(r.directUrl).password)).toBe("p@ss")
  })

  it.each([
    ["빈 문자열", ""],
    [
      "Direct connection",
      `postgresql://postgres:[YOUR-PASSWORD]@db.${REF}.supabase.co:5432/postgres`,
    ],
    ["다른 프로토콜", TX.replace("postgresql:", "https:")],
    ["사용자 이름에 ref 없음", TX.replace(`postgres.${REF}`, "postgres")],
  ])("%s는 거절", (_name, s) => {
    expect(() => deriveUrls(s, "pw")).toThrow(FillError)
  })

  it("비밀번호가 없으면 거절", () => {
    expect(() => deriveUrls(TX, "")).toThrow(FillError)
    expect(() => deriveUrls(TX, undefined)).toThrow(FillError)
  })

  it("오류 문장에 붙여 넣은 값이 섞이지 않는다", () => {
    try {
      deriveUrls(TX.replace(HOST, "secret-host.example.com"), "pw")
    } catch (e) {
      expect(String(e)).not.toContain("secret-host")
      return
    }
    throw new Error("거절되지 않음")
  })
})

describe("renderEnv", () => {
  it("readTenants가 읽는 이름으로 쓴다", () => {
    const a = deriveUrls(TX, "pw")
    const text = renderEnv({ a, b: a })
    expect(text).toMatch(/^TENANTS=a,b$/m)
    for (const k of [
      "DATABASE_URL_A",
      "DIRECT_URL_A",
      "DATABASE_URL_B",
      "DIRECT_URL_B",
    ])
      expect(text).toMatch(new RegExp(`^${k}=postgresql://`, "m"))
  })
})
