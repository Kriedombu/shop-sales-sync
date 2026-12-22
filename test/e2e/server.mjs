// 빌드된 앱(next build 뒤)을 시험 안에서 띄운다. 고객사 연결은 시험 준비가 넘긴 값(inject("tenantEnv"))
import { spawn } from "node:child_process"
import { join } from "node:path"
import { assertPortFree } from "../../scripts/lib/port-free.mjs"
import { stopProc } from "../../scripts/lib/stop-proc.mjs"

const ROOT = join(import.meta.dirname, "../..")

/**
 * @param {{ port: number, tenantEnv: Record<string, string>, extraEnv?: Record<string, string> }} opts
 */
export async function startServer({ port, tenantEnv, extraEnv = {} }) {
  const base = `http://127.0.0.1:${port}`
  await assertPortFree(port)
  const proc = spawn(
    join(ROOT, "node_modules/.bin/next"),
    ["start", "-p", String(port), "-H", "127.0.0.1"],
    {
      cwd: ROOT,
      stdio: ["ignore", "ignore", "pipe"],
      env: { ...process.env, ...tenantEnv, APP_ORIGIN: base, ...extraEnv },
    },
  )
  let stderr = ""
  proc.stderr?.on("data", (d) => (stderr += String(d)))
  // 응답할 때까지 상태를 조회한다(고정 시간 기다림 없음)
  const end = Date.now() + 60000
  for (;;) {
    if (proc.exitCode !== null)
      throw new Error(
        `next start가 끝남(${proc.exitCode}) ${stderr.slice(0, 500)}`,
      )
    try {
      const r = await fetch(`${base}/login`)
      if (r.status === 200) break
    } catch {
      // 아직 안 뜸
    }
    if (Date.now() > end) throw new Error("60초 안에 뜨지 않음")
    await new Promise((r) => setTimeout(r, 200))
  }
  return {
    base,
    proc,
    stderr: () => stderr,
    /** 끄고 끝날 때까지 기다림 — 정리(resetQueue 등)는 이 뒤에(R-100) */
    stop: () => stopProc(proc),
  }
}

/**
 * Set-Cookie 한 줄에서 세션 쿠키 값과 속성
 * @param {Response} res
 */
export function sessionCookieOf(res) {
  const raw = res.headers
    .getSetCookie()
    .find((c) => c.startsWith("__Host-sid="))
  if (!raw) return null
  const [pair, ...attrs] = raw.split(";").map((s) => s.trim())
  return { value: pair.slice("__Host-sid=".length), attrs, raw }
}

/**
 * 로그인 화면의 체험 계정 버튼 선택자. 버튼 글(COPY.login)이 아니라 계정 값으로 고른다 —
 * 글을 바꾸면(2026-12-19 「담당자로」 → 「관리자로」) 글로 고른 시험이 모두 깨졌다
 * @param {string} account demo-a · demo-a-viewer · demo-b · demo-b-viewer
 */
export const loginButton = (account) =>
  `button[type="submit"][name="account"][value="${account}"]`

/**
 * 데모 계정으로 로그인하고 쿠키 값을 돌려준다
 * @param {string} base
 * @param {string} account
 * @param {Record<string, string>} [extra] 본문에 더할 칸
 */
export async function login(base, account, extra = {}) {
  const res = await fetch(`${base}/api/session`, {
    method: "POST",
    redirect: "manual",
    headers: {
      Origin: base,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ account, ...extra }),
  })
  return { res, cookie: sessionCookieOf(res) }
}
