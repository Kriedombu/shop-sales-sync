#!/usr/bin/env node
// 사람이 돌리는 명령(pnpm supabase:setup의 첫 단계): 레포 밖 비밀 파일(SSS_SUPABASE_ENV · 기본 ~/.config/shop-sales-sync/supabase.env)을
// 터미널에서 묻고 답해 채운다. 고객사마다 Supabase 「Connect」의 풀러 문자열 하나와 DB 비밀번호만 받고,
// 트랜잭션 풀러(DATABASE_URL · 6543 · pgbouncer=true · connection_limit=1)와 세션 풀러(DIRECT_URL · 5432)를 스스로 만든다 —
// 두 문자열을 바꿔 넣거나 옵션을 빠뜨리는 일(2026-12-18 05:26 check 「설정 꼴」 실패 2건)이 생기지 않게.
// 비밀번호는 화면에 찍지 않고, 결과 파일에는 판정만 남긴다(연결 문자열 · 비밀번호 · 프로젝트 ref 없음).
// 종료 코드: 0 채움 · 1 입력이 틀림 · 2 터미널이 아님 · 사람이 그만둠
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

const PLACEHOLDER = "[YOUR-PASSWORD]"
const POOLER_HOST = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/
const TENANTS = ["a", "b"]

export class FillError extends Error {
  /** @param {string} message 값이 들어가지 않은 설명 */
  constructor(message) {
    super(message)
    this.name = "FillError"
  }
}

/**
 * Supabase 「Connect」의 풀러 문자열(트랜잭션 · 세션 어느 쪽이든)에서 두 연결 문자열을 만든다.
 * @param {string} pasted 붙여 넣은 문자열(비밀번호 자리는 [YOUR-PASSWORD]여도 되고 실제 값이어도 됨)
 * @param {string | undefined} password 비밀번호(붙여 넣은 문자열에 이미 있으면 undefined)
 * @returns {{ databaseUrl: string, directUrl: string, ref: string, hasPassword: boolean }}
 */
export function deriveUrls(pasted, password) {
  /** @type {URL} */
  let u
  try {
    u = new URL(pasted.trim())
  } catch {
    throw new FillError("연결 문자열 꼴이 아님(postgresql://로 시작하는 한 줄)")
  }
  if (u.protocol !== "postgresql:" && u.protocol !== "postgres:")
    throw new FillError("postgresql://로 시작하지 않음")
  if (!POOLER_HOST.test(u.hostname))
    throw new FillError(
      "풀러 문자열이 아님 — 「Connect」에서 Transaction pooler나 Session pooler를 고르세요(Direct connection 아님)",
    )
  const m = /^postgres\.([a-z0-9]{20})$/.exec(decodeURIComponent(u.username))
  if (!m) throw new FillError("사용자 이름이 postgres.<프로젝트 ref> 꼴이 아님")
  const inUrl = decodeURIComponent(u.password)
  const hasPassword = inUrl !== "" && inUrl !== PLACEHOLDER
  if (!hasPassword && !password) throw new FillError("비밀번호가 비어 있음")
  const encoded = hasPassword
    ? u.password
    : encodeURIComponent(/** @type {string} */ (password))
  const make = (/** @type {string} */ port, /** @type {string} */ search) => {
    const x = new URL(u.toString())
    x.password = encoded
    x.port = port
    x.pathname = "/postgres"
    x.search = search
    x.hash = ""
    return x.toString()
  }
  return {
    databaseUrl: make("6543", "?pgbouncer=true&connection_limit=1"),
    directUrl: make("5432", ""),
    ref: m[1],
    hasPassword,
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
        "Supabase 대시보드 → 프로젝트 → 위쪽 「Connect」 → Transaction pooler(또는 Session pooler) 문자열을 복사해 붙여 넣으세요.",
        "[YOUR-PASSWORD]가 그대로 있어도 됩니다 — 비밀번호는 따로 묻습니다(화면에 찍히지 않음).",
        "",
      ].join("\n"),
    )
    /** @type {Record<string, { databaseUrl: string, directUrl: string }>} */
    const byTenant = {}
    /** @type {string | undefined} */
    let lastPassword
    for (const id of TENANTS) {
      const pasted = await ask(
        `고객사 ${id} — 프로젝트 shop-sales-sync-${id}의 풀러 문자열: `,
      )
      // 먼저 꼴만 본다(비밀번호를 묻기 전에 틀린 문자열을 걸러냄)
      const probe = deriveUrls(pasted, "x")
      /** @type {string | undefined} */
      let password
      if (!probe.hasPassword) {
        const prompt = lastPassword
          ? `고객사 ${id} — DB 비밀번호(Enter = 고객사 ${TENANTS[0]}의 것과 같음): `
          : `고객사 ${id} — DB 비밀번호: `
        const typed = await askHidden(prompt)
        password = typed === "" ? lastPassword : typed
        lastPassword = password
      }
      const urls = deriveUrls(pasted, password)
      if (Object.values(byTenant).some((t) => t.directUrl.includes(urls.ref)))
        throw new FillError(
          `고객사 ${id}의 문자열이 앞 고객사와 같은 프로젝트입니다 — shop-sales-sync-${id} 프로젝트의 것을 넣으세요`,
        )
      byTenant[id] = urls
      console.log(
        `  고객사 ${id}: 프로젝트 ref ${urls.ref} · 트랜잭션 풀러 6543 · 세션 풀러 5432 만듦`,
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
