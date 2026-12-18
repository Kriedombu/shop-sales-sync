import { describe, expect, it } from "vitest"
import {
  buildUrls,
  explainLogin,
  FillError,
  parsePasted,
  passwordCandidates,
  renderEnv,
} from "../../scripts/supabase-env-fill.mjs"

// 지어낸 값(실제 프로젝트 아님)
const REF = "abcdefghij0123456789"
const HOST = "aws-1-ap-northeast-2.pooler.supabase.com"
const PH = "[YOUR-PASSWORD]"
const tx = (/** @type {string} */ pw) =>
  `postgresql://postgres.${REF}:${pw}@${HOST}:6543/postgres`

describe("parsePasted", () => {
  it("비밀번호를 넣은 트랜잭션 풀러 문자열을 나눈다", () => {
    expect(parsePasted(tx("plainpw"))).toEqual({
      user: `postgres.${REF}`,
      ref: REF,
      host: HOST,
      password: "plainpw",
    })
  })

  it("세션 풀러 문자열 · 앞뒤 공백 · 줄바꿈도 같게 읽는다", () => {
    const s = `  ${tx("plainpw").replace(":6543/", ":5432/")}\n`
    expect(parsePasted(s)).toEqual(parsePasted(tx("plainpw")))
  })

  it.each([
    ["@", "a@b"],
    [":", "a:b"],
    ["/", "a/b"],
    ["?", "a?b"],
    ["#", "a#b"],
    ["%", "a%zz"],
    ["공백", "a b"],
    ["여러 기호", "p@:/?#%[]!$&'()*+,;=~x"],
  ])("기호 %s가 든 비밀번호를 그대로 잘라 낸다", (_n, pw) => {
    expect(parsePasted(tx(pw)).password).toBe(pw)
  })

  it.each([
    ["[YOUR-PASSWORD] 그대로", tx(PH)],
    ["비밀번호 빈 칸", tx("")],
    ["빈 문자열", ""],
    [
      "Direct connection",
      `postgresql://postgres:${PH}@db.${REF}.supabase.co:5432/postgres`,
    ],
    ["다른 프로토콜", tx("pw").replace("postgresql:", "https:")],
    ["사용자 이름에 ref 없음", tx("pw").replace(`postgres.${REF}`, "postgres")],
  ])("%s는 거절", (_name, s) => {
    expect(() => parsePasted(s)).toThrow(FillError)
  })

  it("오류 문장에 붙여 넣은 값이 섞이지 않는다", () => {
    try {
      parsePasted(tx("secret-pw").replace(HOST, "secret-host.example.com"))
    } catch (e) {
      expect(String(e)).not.toContain("secret")
      return
    }
    throw new Error("거절되지 않음")
  })
})

describe("passwordCandidates", () => {
  it("퍼센트 부호 꼴이 없으면 넣은 그대로 하나", () => {
    expect(passwordCandidates("a@b")).toEqual(["a@b"])
  })
  it("퍼센트 부호 꼴이면 넣은 그대로 → 푼 값 순서", () => {
    expect(passwordCandidates("a%40b")).toEqual(["a%40b", "a@b"])
  })
  it("풀 수 없는 꼴이면 넣은 그대로만", () => {
    expect(passwordCandidates("a%E0%A4b")).toEqual(["a%E0%A4b"])
  })
})

describe("buildUrls", () => {
  it("6543 · pgbouncer · connection_limit=1과 5432를 만들고 비밀번호를 되읽으면 원래 값", () => {
    const pw = "p@:/?#%[]!$&'()*+,;=~ x"
    const r = buildUrls(parsePasted(tx("x")), pw)
    const run = new URL(r.databaseUrl)
    expect(run.port).toBe("6543")
    expect(run.searchParams.get("pgbouncer")).toBe("true")
    expect(run.searchParams.get("connection_limit")).toBe("1")
    const mig = new URL(r.directUrl)
    expect(mig.port).toBe("5432")
    expect(mig.search).toBe("")
    for (const u of [run, mig]) {
      expect(u.hostname).toBe(HOST)
      expect(u.pathname).toBe("/postgres")
      expect(decodeURIComponent(u.username)).toBe(`postgres.${REF}`)
      expect(decodeURIComponent(u.password)).toBe(pw)
    }
  })
})

describe("explainLogin", () => {
  it("코드를 사람 말로 · 값 없이", () => {
    expect(explainLogin("28P01")).toMatch(/비밀번호가 맞지 않음/)
    expect(explainLogin("XX000")).toMatch(/찾지 못함/)
    expect(explainLogin("ENOTFOUND")).toMatch(/네트워크/)
    expect(explainLogin("P9999")).toBe("로그인 실패(P9999)")
  })
})

describe("renderEnv", () => {
  it("readTenants가 읽는 이름으로 쓴다", () => {
    const a = buildUrls(parsePasted(tx("x")), "pw")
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
