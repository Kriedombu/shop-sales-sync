#!/usr/bin/env node
// 사람이 돌리는 명령(pnpm supabase:setup의 첫 단계): 레포 밖 비밀 파일(SSS_SUPABASE_ENV · 기본 ~/.config/shop-sales-sync/supabase.env)을
// 터미널에서 묻고 답해 채운다. 고객사마다 Supabase 「Connect」의 풀러 문자열 하나를 [YOUR-PASSWORD] 자리에 비밀번호를 넣어 받고,
// 트랜잭션 풀러(DATABASE_URL · 6543 · pgbouncer=true · connection_limit=1)와 세션 풀러(DIRECT_URL · 5432)를 스스로 만든다 —
// 두 문자열을 바꿔 넣거나 옵션을 빠뜨리는 일(2026-12-18 05:26 check 「설정 꼴」 실패 2건)이 생기지 않게.
// 받은 문자열로 그 자리에서 로그인해 보고, 되는 것만 파일에 쓴다(2026-12-18 08:40 migrate P1000 — 끝까지 가서야 알게 된 일).
// 비밀번호 칸은 URL 해석기에 맡기지 않고 그대로 잘라 쓴다(% # / ? 가 든 비밀번호가 바뀌거나 잘리지 않게).
// 입력은 화면에 찍지 않고, 결과 파일에는 판정만 남긴다(연결 문자열 · 비밀번호 · 프로젝트 ref 없음).
// 종료 코드: 0 채움 · 1 입력이 틀림 · 로그인 실패 · 2 터미널이 아님 · 사람이 그만둠
import { createInterface } from "node:readline/promises"
import { Writable } from "node:stream"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"
import { homedir } from "node:os"
import { pathToFileURL } from "node:url"
import pg from "pg"

const PLACEHOLDER = "[YOUR-PASSWORD]"
const POOLER_HOST = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/
const TENANTS = ["a", "b"]
const TRIES = 3

export class FillError extends Error {
  /** @param {string} message 값이 들어가지 않은 설명 */
  constructor(message) {
    super(message)
    this.name = "FillError"
  }
}

/**
 * 붙여 넣은 풀러 문자열을 나눈다. 비밀번호는 첫 「:」 뒤부터 마지막 「@」 앞까지를 그대로 쓴다.
 * @param {string} pasted
 * @returns {{ user: string, ref: string, host: string, password: string }}
 */
export function parsePasted(pasted) {
  const m =
    /^postgres(?:ql)?:\/\/([^:@/]+):(.*)@([^@/:?#]+)(?::\d+)?(?:\/[^?#]*)?(?:\?[^#]*)?$/s.exec(
      pasted.trim(),
    )
  if (!m)
    throw new FillError(
      "연결 문자열 꼴이 아님(postgresql://postgres.<ref>:<비밀번호>@<호스트>:<포트>/postgres 한 줄)",
    )
  const [, user, password, host] = m
  if (!POOLER_HOST.test(host))
    throw new FillError(
      "풀러 문자열이 아님 — 「Connect」에서 Transaction pooler를 고르세요(Direct connection 아님)",
    )
  const r = /^postgres\.([a-z0-9]{20})$/.exec(user)
  if (!r) throw new FillError("사용자 이름이 postgres.<프로젝트 ref> 꼴이 아님")
  if (password === "" || password.includes(PLACEHOLDER))
    throw new FillError(
      "비밀번호가 없음 — [YOUR-PASSWORD] 자리를 지우고 DB 비밀번호를 넣으세요",
    )
  return { user, ref: r[1], host, password }
}

/**
 * 로그인해 볼 비밀번호 후보: 넣은 그대로 · 퍼센트 부호 꼴이면 푼 값도
 * @param {string} raw
 */
export function passwordCandidates(raw) {
  const out = [raw]
  if (/%[0-9A-Fa-f]{2}/.test(raw))
    try {
      const d = decodeURIComponent(raw)
      if (d !== raw) out.push(d)
    } catch {
      // 풀 수 없는 꼴이면 넣은 그대로만
    }
  return out
}

/**
 * 두 연결 문자열을 만든다(비밀번호는 퍼센트 부호로 바꿔 넣음)
 * @param {{ user: string, host: string }} p
 * @param {string} password 날 비밀번호
 */
export function buildUrls({ user, host }, password) {
  const enc = encodeURIComponent(password)
  const base = `postgresql://${user}:${enc}@${host}`
  return {
    databaseUrl: `${base}:6543/postgres?pgbouncer=true&connection_limit=1`,
    directUrl: `${base}:5432/postgres`,
  }
}

/** 로그인 실패 코드를 사람 말로(값 없음) */
export function explainLogin(/** @type {string} */ code) {
  if (code === "28P01") return "비밀번호가 맞지 않음(28P01)"
  if (code === "XX000")
    return "풀러가 이 프로젝트를 찾지 못함(XX000 — 문자열의 사용자 이름 · 호스트 확인)"
  if (/^(ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET)$/.test(code))
    return `연결 안 됨(${code} — 네트워크 확인)`
  return `로그인 실패(${code})`
}

/** 세션 풀러로 로그인해 본다 → null(됨) 또는 오류 코드 */
async function tryLogin(/** @type {string} */ url) {
  const c = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 10000,
  })
  try {
    await c.connect()
    await c.query("select 1")
    return null
  } catch (e) {
    const any = /** @type {any} */ (e)
    return String(any?.code ?? any?.name ?? "알 수 없음")
  } finally {
    await c.end().catch(() => {})
  }
}

/**
 * 비밀 파일 내용(값이 든 줄 4개 + 머리말)
 * @param {Record<string, { databaseUrl: string, directUrl: string }>} byTenant
 */
export function renderEnv(byTenant) {
  const ids = Object.keys(byTenant)
  const lines = [
    "# shop-sales-sync — Supabase 연결 정보. pnpm supabase:setup이 만들었다(scripts/supabase-env-fill.mjs).",
    "# 레포 · 대화에 붙이지 않는다. 다시 채우려면 pnpm supabase:setup",
    `TENANTS=${ids.join(",")}`,
  ]
  for (const id of ids) {
    const key = id.toUpperCase()
    lines.push(`DATABASE_URL_${key}=${byTenant[id].databaseUrl}`)
    lines.push(`DIRECT_URL_${key}=${byTenant[id].directUrl}`)
  }
  return lines.join("\n") + "\n"
}

/** 이미 값이 든 줄이 있는지(빈 틀이면 false) */
function hasValues(/** @type {string} */ file) {
  return /^(DATABASE_URL|DIRECT_URL)_[A-Z0-9]+=\S/m.test(
    readFileSync(file, "utf8"),
  )
}

async function main() {
  const root = join(import.meta.dirname, "..")
  const envFile =
    process.env.SSS_SUPABASE_ENV ??
    join(homedir(), ".config/shop-sales-sync/supabase.env")
  const outFile = join(root, ".test-tmp/supabase-env-fill.txt")
  mkdirSync(dirname(outFile), { recursive: true })
  const finish = (/** @type {number} */ code, /** @type {string} */ msg) => {
    const text = `shop-sales-sync supabase env fill · ${new Date().toISOString()}\n${msg}\n종료 코드 ${code}\n`
    writeFileSync(outFile, text)
    process.stdout.write(`\n${msg}\n`)
    process.exitCode = code
  }

  if (!process.stdin.isTTY) {
    finish(2, "터미널에서 직접 돌리세요(입력을 받아야 함)")
    return
  }

  let muted = false
  const out = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk)
      cb()
    },
  })
  const rl = createInterface({
    input: process.stdin,
    output: out,
    terminal: true,
  })
  const ask = (/** @type {string} */ q) => rl.question(q)
  const askHidden = async (/** @type {string} */ q) => {
    process.stdout.write(q)
    muted = true
    try {
      return await rl.question("")
    } finally {
      muted = false
      process.stdout.write("\n")
    }
  }

  try {
    if (existsSync(envFile) && hasValues(envFile)) {
      const yes = await ask(
        `${envFile}에 이미 값이 있습니다. 새로 채울까요? (y/N) `,
      )
      if (!/^y(es)?$/i.test(yes.trim())) {
        finish(2, "그만둠 — 비밀 파일을 바꾸지 않았습니다")
        return
      }
    }
    console.log(
      [
        "",
        "Supabase 대시보드 → 프로젝트 → 위쪽 「Connect」 → Transaction pooler 문자열을 복사하고,",
        "[YOUR-PASSWORD] 자리를 DB 비밀번호로 바꿔 붙여 넣으세요(대괄호도 지움 · 기호는 그대로 · 화면에 찍히지 않음).",
        "붙여 넣으면 그 자리에서 로그인해 보고, 안 되면 다시 묻습니다.",
        "",
      ].join("\n"),
    )
    /** @type {Record<string, { databaseUrl: string, directUrl: string }>} */
    const byTenant = {}
    /** @type {string[]} */
    const refs = []
    for (const id of TENANTS) {
      let done = false
      for (let i = 1; i <= TRIES && !done; i++) {
        const pasted = await askHidden(
          `고객사 ${id} — 프로젝트 shop-sales-sync-${id}의 문자열(비밀번호 넣은 것)${i > 1 ? ` · ${i}번째` : ""}: `,
        )
        /** @type {ReturnType<typeof parsePasted>} */
        let p
        try {
          p = parsePasted(pasted)
          if (refs.includes(p.ref))
            throw new FillError(
              `앞 고객사와 같은 프로젝트입니다 — shop-sales-sync-${id} 프로젝트의 문자열을 넣으세요`,
            )
        } catch (e) {
          if (!(e instanceof FillError)) throw e
          console.log(`  ✗ ${e.message}`)
          continue
        }
        if (/[^\x20-\x7e]/.test(p.password))
          console.log(
            "  ! 비밀번호에 영문 · 숫자 · 기호 밖의 글자가 있습니다(한/영 상태 확인)",
          )
        /** @type {string} */ let last = ""
        for (const pw of passwordCandidates(p.password)) {
          const urls = buildUrls(p, pw)
          const code = await tryLogin(urls.directUrl)
          if (code === null) {
            byTenant[id] = urls
            refs.push(p.ref)
            done = true
            console.log(
              `  ✓ 고객사 ${id}: 프로젝트 ref ${p.ref} · 로그인 됨 · 트랜잭션 풀러 6543 · 세션 풀러 5432 만듦`,
            )
            break
          }
          last = code
        }
        if (!done) console.log(`  ✗ ${explainLogin(last)}`)
      }
      if (!done)
        throw new FillError(
          `고객사 ${id}: ${TRIES}번 모두 로그인 실패 — 비밀 파일을 바꾸지 않았습니다`,
        )
    }
    mkdirSync(dirname(envFile), { recursive: true })
    const tmp = `${envFile}.tmp-${process.pid}`
    writeFileSync(tmp, renderEnv(byTenant), { mode: 0o600 })
    renameSync(tmp, envFile)
    finish(0, `채움 · 고객사 ${TENANTS.join(" · ")} · 권한 600 · ${envFile}`)
  } catch (e) {
    if (e instanceof FillError) finish(1, `입력이 틀림 · ${e.message}`)
    else if (/** @type {any} */ (e)?.code === "ABORT_ERR")
      finish(2, "그만둠 — 비밀 파일을 바꾸지 않았습니다")
    else finish(1, `실패 · ${/** @type {any} */ (e)?.name ?? "알 수 없음"}`)
  } finally {
    rl.close()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main()
