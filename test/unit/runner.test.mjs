// 결정 D-043 — 사람이 돌리는 긴 실행기(scripts/verify-run.sh · scripts/shots-run.sh)가 시간을 헛되이 쓰지 않음
// - 남은 단계를 못 쓰게 하는 실패(포트 · 메모리 · 디스크 · Docker · 시험 DB)가 출력에 보이면 그 자리에서 묶음째 끊고 「중단」
// - 보통 실패는 끊지 않음(한 번에 모든 실패를 봄) · 시작 전 Docker 확인 · 요약 머리의 작업 트리 지문 · 도는 중 고쳐도 안전(main)
// - 사람이 멈춤(Ctrl-C): 단계는 새 세션이라 터미널 신호가 닿지 않음 → 감시 고리가 받아 단계를 끊고 「중단」 · 알림(재현 R-084)
// 가짜 docker · pnpm을 PATH 앞에 두는 위반 주입 — 실제 요약 파일을 덮지 않게 VERIFY_OUT_DIR · 알림이 가지 않게 HOME을 임시 폴더로
import { spawn, spawnSync } from "node:child_process"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { cleanEnv } from "../runner-env.mjs"

const ROOT = join(import.meta.dirname, "../..")
const LIB = join(ROOT, "scripts/lib/runner.sh")
const TMP = mkdtempSync(join(tmpdir(), "runner-test-"))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))

/** @param {string} script @param {Record<string, string>} [env] */
const bash = (script, env = {}) =>
  spawnSync("bash", ["-c", script], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 60_000,
    env: cleanEnv(env),
  })

/** PATH 앞에 둘 가짜 명령 폴더 @param {Record<string, string>} bins */
function fakeBin(bins) {
  const dir = mkdtempSync(join(TMP, "bin-"))
  for (const [name, body] of Object.entries(bins)) {
    const f = join(dir, name)
    writeFileSync(f, `#!/bin/sh\n${body}\n`)
    chmodSync(f, 0o755)
  }
  return dir
}

/** 남은 sleep(줄 처음부터 맞춤 — 이 시험 명령 글 자체를 찾지 않게) */
const leftover = (/** @type {string} */ secs) =>
  spawnSync("pgrep", ["-f", `^sleep ${secs.replace(".", "\\.")}$`]).status === 0

describe("watch_run — 중단 낱말이면 묶음째 끊음 (D-043)", () => {
  it("포트가 이미 쓰임이 나오면 바로 99 · 걸린 줄 · 손주 프로세스까지 끊김", () => {
    const part = join(TMP, "a.txt")
    const t = Date.now()
    const r = bash(
      `source ${LIB}; watch_run ${part} sh -c 'sleep $((40+1)).3 & echo 시작; echo "Error: listen EADDRINUSE: address already in use :::3931"; sleep 30; echo 끝'; echo "code=$? line=$FATAL_LINE"`,
    )
    expect(r.stdout).toContain("code=99 line=Error: listen EADDRINUSE")
    expect(Date.now() - t).toBeLessThan(10_000)
    expect(readFileSync(part, "utf8")).not.toContain("끝")
    expect(leftover("41.3")).toBe(false)
  })

  it("보통 실패는 끊지 않고 종료 코드 · 출력 그대로", () => {
    const part = join(TMP, "b.txt")
    const r = bash(
      `source ${LIB}; watch_run ${part} sh -c 'echo 하나; echo "FAIL test/x.test.mjs"; echo 둘; exit 3'; echo "code=$? line=$FATAL_LINE"`,
    )
    expect(r.stdout.trim()).toBe("code=3 line=")
    expect(readFileSync(part, "utf8")).toBe("하나\nFAIL test/x.test.mjs\n둘\n")
  })

  it("중단 낱말 견본 — 시험 DB · 메모리 · 디스크 · Docker는 걸리고, 시험 안의 일부러 낸 연결 실패는 걸리지 않음", () => {
    const hit = (/** @type {string} */ line) =>
      // 줄은 환경 변수로 — 따옴표 안에 넣으면 백틱 · $를 bash가 풀어 버림
      bash(`source ${LIB}; [[ $LINE =~ $FATAL_RE ]]`, { LINE: line }).status ===
      0
    for (const line of [
      "connect ECONNREFUSED 127.0.0.1:55432",
      "Can't reach database server at `127.0.0.1:55432`",
      "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory",
      "ENOSPC: no space left on device",
      "failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine",
    ])
      expect(hit(line), line).toBe(true)
    for (const line of [
      "connect ECONNREFUSED 127.0.0.1:59999",
      "mock 오류 ad-g P2010",
      "× M18 예산 읽기 · 바꾸기",
    ])
      expect(hit(line), line).toBe(false)
  })
})

describe("watch_run — 감시 고리가 비정상으로 끝나면 단계 결과를 믿지 않음 (R-086)", () => {
  it("감시 고리를 SIGKILL → 쓰기 실패를 무시하고 0으로 끝나는 단계도 99 · 「출력 감시가 끊김」(거짓 통과 없음)", async () => {
    const part = join(TMP, "lost.txt")
    // 단계: 출력이 끊겨도(EPIPE) 무시하고 0으로 끝남 — 고치기 전 Ctrl-C 뒤 e2e가 요약에 「✓」로 남은 꼴
    const child = spawn(
      "bash",
      [
        "-c",
        `source ${LIB}; watch_run ${part} sh -c 'trap "" PIPE; echo 시작; sleep 2; echo 끝 2>/dev/null; exit 0'; echo "code=$? line=$FATAL_LINE"`,
      ],
      { cwd: ROOT },
    )
    let stdout = ""
    child.stdout.on("data", (d) => (stdout += d))
    const exited = new Promise((res) => child.on("exit", res))
    for (let i = 0; i < 100; i++) {
      try {
        if (readFileSync(part, "utf8").includes("시작")) break
      } catch {
        // 아직 없음
      }
      await new Promise((r) => setTimeout(r, 50))
    }
    // 감시 고리 = 실행기 bash의 자식 중 bash(단계는 sh)
    const kids = spawnSync("pgrep", ["-P", String(child.pid), "-x", "bash"], {
      encoding: "utf8",
    }).stdout.trim()
    expect(kids).toMatch(/^\d+$/)
    process.kill(Number(kids), "SIGKILL")
    await exited
    expect(stdout.trim()).toMatch(
      /^code=99 line=출력 감시가 끊김 — 이 단계 결과를 믿을 수 없음 \(감시 종료 코드 137\)$/,
    )
  }, 20_000)
})

describe("fingerprint — 커밋 안 한 변경 · 새 파일까지 담은 작업 트리 지문", () => {
  it("새 파일이 생기면 바뀌고 지우면 돌아옴", () => {
    const repo = mkdtempSync(join(TMP, "repo-"))
    const git = (/** @type {string} */ s) =>
      bash(`cd ${repo} && git -c user.name=t -c user.email=t@t.invalid ${s}`)
    git("init -q")
    writeFileSync(join(repo, "a.txt"), "a")
    git("add -A")
    git("commit -qm a")
    const fp = () => bash(`cd ${repo} && bash ${LIB} fingerprint`).stdout.trim()
    const a = fp()
    expect(a).toMatch(/^[0-9a-f]{12}$/)
    writeFileSync(join(repo, "b.txt"), "b")
    const b = fp()
    expect(b).not.toBe(a)
    rmSync(join(repo, "b.txt"))
    expect(fp()).toBe(a)
    // 지문을 재도 실제 스테이징은 그대로
    expect(git("status --porcelain").stdout).toBe("")
  })
})

describe("verify-run.sh — 위반 주입(가짜 docker · pnpm)", () => {
  const run = (/** @type {string} */ mode, /** @type {string} */ bin) => {
    const out = mkdtempSync(join(TMP, "out-"))
    const t = Date.now()
    const r = bash(`bash scripts/verify-run.sh ${mode}`, {
      PATH: `${bin}:${process.env.PATH}`,
      VERIFY_OUT_DIR: out,
      HOME: out,
    })
    return {
      r,
      ms: Date.now() - t,
      sum: readFileSync(join(out, `verify-${mode}.txt`), "utf8"),
    }
  }

  it("Docker에 닿지 않으면 시작 전 확인에서 멈춤 — 긴 단계(빌드 · db 시험)는 돌지 않음", () => {
    const bin = fakeBin({
      docker: "exit 1",
      pnpm: 'echo "pnpm $*" >> "$VERIFY_OUT_DIR/pnpm-called"; exit 0',
    })
    const { r, sum, ms } = run("db", bin)
    expect(r.status).toBe(1)
    expect(sum.split("\n")[0]).toMatch(/^판정: 중단 — 시작 전 확인/)
    expect(sum).toContain("Docker에 닿지 않음")
    expect(sum).not.toContain("test:db")
    expect(ms).toBeLessThan(15_000)
    expect(sum).toMatch(/트리 [0-9a-f]{12}/)
  })

  it("단계 도중 중단 낱말 → 그 단계를 끊고 뒤 단계는 돌지 않음 · 보통 실패는 뒤 단계가 돎", () => {
    const fatal = fakeBin({
      pnpm: 'if [ "$1" = guard ]; then echo "Error: listen EADDRINUSE :::3931"; sleep 30; fi; echo "pnpm $*"; exit 0',
    })
    const a = run("fast", fatal)
    expect(a.sum.split("\n")[0]).toBe(
      `판정: 중단 — guard · 모두 ${a.sum.match(/모두 (\d+)초/)?.[1]}초`,
    )
    expect(a.sum).toContain("✗ guard 중단")
    expect(a.sum).not.toContain("spec:check")
    expect(a.ms).toBeLessThan(15_000)

    const plain = fakeBin({
      pnpm: 'if [ "$1" = guard ]; then echo "가드 실패 1건"; exit 1; fi; exit 0',
    })
    const b = run("fast", plain)
    expect(b.sum.split("\n")[0]).toMatch(/^판정: 실패 1단계/)
    expect(b.sum).toContain("✗ guard 종료 코드 1")
    expect(b.sum).toContain("✓ test:unit")
  })
})

describe("perf/run.sh — 위반 주입(가짜 docker · 측정)(T-106 실행기 · D-049)", () => {
  /** 가짜 docker — inspect는 공유 메모리 바이트를 답함(1GB · R-306) */
  const docker = (/** @type {number} */ shm = 1073741824) =>
    `case "$1" in inspect) echo ${shm} ;; ps) echo cid ;; esac; exit 0`
  const DOCKER_OK = docker()
  /** @param {Record<string, string>} bins @param {string} measure 가짜 측정(vitest 자리) 몸 */
  const run = (bins, measure = "exit 0") => {
    const out = mkdtempSync(join(TMP, "perf-"))
    const bin = fakeBin({ ...bins, "fake-vitest": measure })
    const t = Date.now()
    const r = bash(`bash scripts/perf/run.sh`, {
      PATH: `${bin}:${process.env.PATH}`,
      PERF_OUT_DIR: out,
      PERF_VITEST: join(bin, "fake-vitest"),
      HOME: out,
    })
    return {
      r,
      ms: Date.now() - t,
      sum: readFileSync(join(out, "perf.txt"), "utf8"),
      out,
    }
  }

  it("Docker에 닿지 않으면 시작 전 확인에서 멈춤 — 측정은 돌지 않음", () => {
    const { r, sum, ms, out } = run(
      { docker: "exit 1" },
      'echo called > "$PERF_BODY.called"; exit 0',
    )
    expect(r.status).toBe(2)
    expect(sum.split("\n")[0]).toMatch(
      /^판정: 중단 — 시작 전 확인 · Docker에 닿지 않음/,
    )
    expect(existsSync(join(out, "perf-body.txt.called"))).toBe(false)
    expect(sum).toMatch(/트리 [0-9a-f]{12}/)
    expect(ms).toBeLessThan(15_000)
  })

  it("로컬 DB 공유 메모리(/dev/shm)가 512MB 미만이면 시작 전 확인에서 멈춤(R-306) — 측정은 돌지 않음", () => {
    const { r, sum, ms, out } = run(
      { docker: docker(67108864) },
      'echo called > "$PERF_BODY.called"; exit 0',
    )
    expect(r.status).toBe(2)
    expect(sum.split("\n")[0]).toMatch(
      /^판정: 중단 — 시작 전 확인 · 로컬 DB 공유 메모리\(\/dev\/shm\) 64MB/,
    )
    expect(existsSync(join(out, "perf-body.txt.called"))).toBe(false)
    expect(ms).toBeLessThan(15_000)
    // 답이 숫자가 아니어도(컨테이너를 못 찾음) 0으로 보고 멈춤
    const z = run({
      docker: 'case "$1" in inspect) echo "no such object" ;; esac; exit 0',
    })
    expect(z.r.status).toBe(2)
    expect(z.sum.split("\n")[0]).toMatch(/공유 메모리\(\/dev\/shm\) 0MB/)
  })

  it("측정 도중 중단 낱말(시험 DB 연결 거절) → 끊고 「중단 — 측정」 · 손주까지", () => {
    const { r, sum, ms } = run(
      { docker: DOCKER_OK },
      'sleep 43.7 & echo "Error: connect ECONNREFUSED 127.0.0.1:55432"; sleep 30; exit 0',
    )
    expect(r.status).toBe(99)
    expect(sum.split("\n")[0]).toMatch(/^판정: 중단 — 측정 · .*ECONNREFUSED/)
    expect(ms).toBeLessThan(15_000)
    expect(leftover("43.7")).toBe(false)
  })

  it("측정 본문의 판정을 맨 위로 · 본문 없음 · 통과라 적고 실패로 끝남은 실패", () => {
    const body = (/** @type {string} */ first, /** @type {number} */ code) =>
      `printf '%s\\n' '${first}' '경우 줄' > "$PERF_BODY"; exit ${code}`
    const a = run({ docker: DOCKER_OK }, body("판정: 실패 — 측정 무효 1건", 1))
    expect(a.r.status).toBe(1)
    expect(a.sum.split("\n")[0]).toMatch(/^판정: 실패 — 측정 무효 1건 · 모두/)
    expect(a.sum).toContain("경우 줄")

    const b = run({ docker: DOCKER_OK }, "exit 1")
    expect(b.sum.split("\n")[0]).toMatch(
      /^판정: 실패 — 종료 코드 1 · 본문 없음/,
    )

    const c = run({ docker: DOCKER_OK }, body("판정: 통과 — 꼴 셋", 1))
    expect(c.sum.split("\n")[0]).toMatch(
      /^판정: 실패 — 종료 코드 1\(본문은 통과라 적었으나/,
    )
  })
})

describe("agent-live.sh — 키 비밀 파일이 없으면 시작 전 확인에서 멈춤(T-87 실행기)", () => {
  it("없는 키 파일 → 몇 초 안에 「판정: 중단 — 시작 전 확인」 · 실제 모드 단계는 돌지 않음", () => {
    const out = mkdtempSync(join(TMP, "live-"))
    const t = Date.now()
    const r = bash("bash scripts/agent-live.sh", {
      SSS_AI_ENV: join(out, "no-such.env"),
      AGENT_LIVE_OUT_DIR: out,
      HOME: out,
    })
    const sum = readFileSync(join(out, "agent-live.txt"), "utf8")
    expect(r.status).toBe(1)
    expect(sum.split("\n")[0]).toMatch(/^판정: 중단 — 시작 전 확인/)
    expect(sum).toContain("키 비밀 파일이 없음")
    expect(sum).not.toContain("T-87 실제 모드")
    expect(sum).toMatch(/트리 [0-9a-f]{12}/)
    expect(Date.now() - t).toBeLessThan(15_000)
  })
})

describe("sql/hand.sh — 사람용 SQL 검산 실행기(pnpm sql:hand)", () => {
  it("DB 비밀 파일이 없으면 시작 전 확인에서 멈춤 — 읽기는 돌지 않음 · 종료 2", () => {
    const out = mkdtempSync(join(TMP, "hand-"))
    const bin = fakeBin({ node: "echo 돌면-안-됨; exit 0" })
    const r = bash("bash scripts/sql/hand.sh", {
      SSS_SUPABASE_ENV: join(out, "no-such.env"),
      SQL_HAND_OUT_DIR: out,
      HOME: out,
      PATH: `${bin}:${process.env.PATH}`,
    })
    const sum = readFileSync(join(out, "sql-hand.txt"), "utf8")
    expect(r.status).toBe(2)
    expect(sum.split("\n")[0]).toMatch(/^판정: 중단 — 시작 전 확인/)
    expect(sum).toContain("DB 비밀 파일이 없음")
    expect(sum).not.toContain("돌면-안-됨")
    expect(sum).toMatch(/트리 [0-9a-f]{12}/)
  })
  it("읽기의 판정 줄을 맨 위로 · 종료 코드 그대로 · 연결 문자열 꼴은 가림", () => {
    const out = mkdtempSync(join(TMP, "hand-"))
    const env = join(out, "fake.env")
    writeFileSync(env, "")
    const bin = fakeBin({
      node: 'case "$*" in *screen.mjs*) echo 돌면-안-됨; exit 0;; esac; echo "고객사 A"; echo "  읽지 못함 — postgresql://db-host/x-only"; echo "판정: 결함 — ① 0이 아닌 칸 1"; exit 1',
    })
    const r = bash("bash scripts/sql/hand.sh", {
      SSS_SUPABASE_ENV: env,
      SQL_HAND_OUT_DIR: out,
      HOME: out,
      PATH: `${bin}:${process.env.PATH}`,
    })
    const sum = readFileSync(join(out, "sql-hand.txt"), "utf8")
    expect(r.status).toBe(1)
    expect(sum.split("\n")[0]).toMatch(
      /^판정: 결함 — ① 0이 아닌 칸 1 · 모두 \d+초$/,
    )
    expect(sum).toContain("postgres://…(가림)")
    expect(sum).not.toContain("db-host")
    expect(sum).not.toContain("돌면-안-됨") // SQL ①이 결함이면 화면 비교는 돌지 않음
  })
  it("SQL ① 통과 뒤 화면 비교를 돌려 그 판정을 맨 위로 · 화면 비교에 SQL 글 파일을 넘김 · 종료 코드는 화면 비교의 것", () => {
    const out = mkdtempSync(join(TMP, "hand-"))
    const env = join(out, "fake.env")
    writeFileSync(env, "")
    const bin = fakeBin({
      node: 'case "$*" in *screen.mjs*) grep -q "기준 한국 날짜" "$2" && echo "받은 글 있음"; echo "  ✗ ② 매출 — SQL 1 · 화면 2"; echo "판정: 결함 — 화면 ②③④ 다른 칸 1 · 못 읽은 고객사 0"; exit 1;; esac; echo "기준 한국 날짜 2026-12-24"; echo "판정: 통과 — ① 0이 아닌 칸 0"; exit 0',
    })
    const r = bash("bash scripts/sql/hand.sh", {
      SSS_SUPABASE_ENV: env,
      SQL_HAND_OUT_DIR: out,
      HOME: out,
      PATH: `${bin}:${process.env.PATH}`,
    })
    const sum = readFileSync(join(out, "sql-hand.txt"), "utf8")
    expect(r.status).toBe(1)
    expect(sum.split("\n")[0]).toMatch(
      /^판정: 결함 — SQL ① 통과 · 화면 ②③④ 다른 칸 1 · 못 읽은 고객사 0 · 모두 \d+초$/,
    )
    expect(sum).toContain("받은 글 있음")
    expect(sum).toContain("✗ ② 매출")
  })
})

describe("verify-run.sh — 사람이 멈춤(Ctrl-C)이면 단계를 끊고 「중단」 (R-084)", () => {
  it("터미널 묶음에 SIGINT → 곧 끝남 · 요약 머리 「중단 — guard」 · 손주 sleep까지 끊김 · 뒤 단계 안 돎", async () => {
    const out = mkdtempSync(join(TMP, "out-"))
    const bin = fakeBin({
      pnpm: 'if [ "$1" = guard ]; then sleep $((42+1)).7 & echo 시작; sleep 30; fi; echo "pnpm $*"; exit 0',
    })
    // detached: 터미널처럼 실행기만의 묶음(process group) — 그 묶음에 보낸 신호 = 터미널의 Ctrl-C
    const child = spawn("bash", ["scripts/verify-run.sh", "fast"], {
      cwd: ROOT,
      detached: true,
      env: cleanEnv({
        PATH: `${bin}:${process.env.PATH}`,
        VERIFY_OUT_DIR: out,
        HOME: out,
      }),
    })
    let stdout = ""
    child.stdout.on("data", (d) => (stdout += d))
    const exited = new Promise((res) => child.on("exit", (code) => res(code)))
    const until = async (/** @type {() => boolean} */ ok) => {
      for (let i = 0; i < 200 && !ok(); i++)
        await new Promise((r) => setTimeout(r, 50))
      return ok()
    }
    const part = join(out, "verify-step.log")
    const started = await until(() => {
      try {
        return readFileSync(part, "utf8").includes("시작")
      } catch {
        return false
      }
    })
    expect(started).toBe(true)
    expect(stdout).toMatch(/… guard 도는 중 — [0-9]{2}:[0-9]{2}:[0-9]{2} 시작/)
    const t = Date.now()
    process.kill(-(/** @type {number} */ (child.pid)), "SIGINT")
    const code = await Promise.race([
      exited,
      new Promise((r) => setTimeout(() => r("시간 넘김"), 15_000)),
    ])
    if (code === "시간 넘김")
      process.kill(-(/** @type {number} */ (child.pid)), "SIGKILL")
    expect(code).toBe(1)
    expect(Date.now() - t).toBeLessThan(10_000)
    const sum = readFileSync(join(out, "verify-fast.txt"), "utf8")
    expect(sum.split("\n")[0]).toMatch(/^판정: 중단 — guard/)
    expect(sum).toContain("사람이 멈춤")
    expect(sum).not.toContain("spec:check")
    expect(leftover("43.7")).toBe(false)
  }, 30_000)
})

describe("실행기는 main 안에서 돌고 공용 감시를 씀(도는 중 고쳐도 안전)", () => {
  /** @param {string} src */
  const problems = (src) => {
    const bad = []
    if (!/^main\(\) \{$/m.test(src)) bad.push("main 없음")
    if (!/^main "\$@"\nexit \$\?\n?$/m.test(src))
      bad.push("끝이 main 부름이 아님")
    if (!src.includes("scripts/lib/runner.sh")) bad.push("공용 감시를 안 씀")
    if (!src.includes("watch_run ")) bad.push("watch_run 없음")
    if (!src.includes("$(fingerprint)")) bad.push("트리 지문 없음")
    return bad
  }
  it("verify-run.sh · shots-run.sh · agent-live.sh · perf/run.sh · sql/hand.sh", () => {
    for (const f of [
      "scripts/verify-run.sh",
      "scripts/shots-run.sh",
      "scripts/agent-live.sh",
      "scripts/perf/run.sh",
      "scripts/sql/hand.sh",
    ])
      expect(problems(readFileSync(join(ROOT, f), "utf8")), f).toEqual([])
  })
  it("검사가 위반을 잡음(견본)", () => {
    expect(problems('set -u\nstep() { "$@" > x; }\n')).toEqual([
      "main 없음",
      "끝이 main 부름이 아님",
      "공용 감시를 안 씀",
      "watch_run 없음",
      "트리 지문 없음",
    ])
  })
})

describe("단계가 남긴 프로세스 거두기 (R-362)", () => {
  it("정상으로 끝난 단계가 남긴 자식(같은 묶음)을 거두고 수를 LEFTOVER에 · 남긴 것 없으면 0", () => {
    const part = join(TMP, "leftover.log")
    // 부모는 바로 끝나고 자식 sleep만 같은 묶음에 남음(셸 백그라운드 없이 node spawn + unref)
    const spawnLeft = `node -e 'require("child_process").spawn("sleep",["41.3"],{stdio:"ignore"}).unref()'`
    const r = bash(
      `source "${LIB}"; watch_run "${part}" bash -c ${JSON.stringify(spawnLeft)}; echo "code=$? left=$LEFTOVER"`,
    )
    expect(r.stdout.trim()).toBe("code=0 left=1")
    expect(leftover("41.3")).toBe(false)
    const clean = bash(
      `source "${LIB}"; watch_run "${part}" true; echo "code=$? left=$LEFTOVER"`,
    )
    expect(clean.stdout.trim()).toBe("code=0 left=0")
  })
})

describe("겹침 · 기계 자물쇠 (R-361)", () => {
  /** 다른 프로세스가 자물쇠를 실제로 쥘 때까지(고정 시간 기다림 없음 — 부하에서 0.3초 안에 못 잡아 빨강이었다 · R-362) @param {string} lock */
  async function heldBy(lock) {
    const end = Date.now() + 10_000
    while (spawnSync("flock", ["-n", lock, "true"]).status === 0) {
      if (Date.now() > end) throw new Error("10초 안에 자물쇠를 쥐지 않음")
      await new Promise((res) => setTimeout(res, 20))
    }
  }

  /**
   * 가짜 /proc — 프로세스마다 cwd 링크 · cmdline(널 글자로 나눔)
   * @param {string} home @param {[string, string[]][]} procs [cwd, argv]
   */
  function fakeProc(home, procs) {
    const proc = mkdtempSync(join(TMP, "proc-"))
    procs.forEach(([cwd, argv], i) => {
      const d = join(proc, String(1000 + i))
      mkdirSync(d)
      mkdirSync(cwd, { recursive: true })
      symlinkSync(cwd, join(d, "cwd"))
      writeFileSync(join(d, "cmdline"), argv.join("\0") + "\0")
    })
    return proc
  }

  it("other_tests — 같은 홈 아래 다른 폴더의 시험 프로세스만 · 이 레포 · 홈 밖 · 시험 아닌 프로세스는 뺌", () => {
    const home = mkdtempSync(join(TMP, "home-"))
    const proc = fakeProc(home, [
      [
        join(home, "other-repo"),
        ["node", "--test", "test/e2e/widget.test.mjs"],
      ],
      [join(home, "other-repo"), ["chrome", "--headless=new"]], // 시험 낱말 없음
      [
        join(home, "leftover"),
        [join(home, ".cache/puppeteer/chrome/linux/chrome"), "--headless=new"],
      ], // 시험 뒤 남은 크롬(R-362)
      [
        join(home, "editor2"),
        ["node", "--test-reporter=spec-like-flag-only.js"],
      ], // 시험 실행이 아닌 --test… 깃발
      [join(home, "third"), ["node", "node_modules/.bin/vitest", "run"]],
      [join(home, "editor"), ["node", "tsserver.js"]],
      [join(home, "this-repo"), ["node", "node_modules/.bin/vitest", "run"]],
      [join(home, "this-repo", "sub"), ["node", "vitest", "run"]],
      [join(TMP, "outside"), ["node", "vitest"]],
    ])
    const r = bash(`source "${LIB}"; other_tests`, {
      PROC_DIR: proc,
      HOME: home,
      ROOT: join(home, "this-repo"),
    })
    expect(r.stdout.trim().split("\n")).toEqual(["other-repo", "third"])
  })

  it("verify-run — 다른 레포 시험이 돌면 시작 줄 · 그 단계 밑에 「겹침」 · 없으면 적지 않음", () => {
    const home = mkdtempSync(join(TMP, "home-"))
    const busy = fakeProc(home, [
      [join(home, "other-repo"), ["node", "--test", "test/e2e/a.test.mjs"]],
    ])
    const idle = fakeProc(home, [
      [join(home, "editor"), ["node", "tsserver.js"]],
    ])
    const bin = fakeBin({
      docker: "exit 0",
      pnpm: 'echo "pnpm $*"; echo " Tests  1 passed (1)"; exit 0',
    })
    const run = (/** @type {string} */ proc) => {
      const out = mkdtempSync(join(TMP, "out-"))
      bash("bash scripts/verify-run.sh db", {
        PATH: `${bin}:${process.env.PATH}`,
        VERIFY_OUT_DIR: out,
        HOME: home,
        PROC_DIR: proc,
        OVERLAP_EVERY: "0",
        OVERLAP_MIN_SECS: "0",
        BROWSER_LOCK: join(out, "lock"),
      })
      return readFileSync(join(out, "verify-db.txt"), "utf8")
    }
    const a = run(busy)
    expect(a).toContain("⚠ 시작할 때 다른 레포의 시험이 돎: other-repo")
    expect(a).toMatch(/✓ test:db [^\n]*\n {2}⚠ 겹침: [^\n]*other-repo/)
    const b = run(idle)
    expect(b).not.toContain("겹침")
    expect(b).not.toContain("다른 레포")
  })

  it("browser_lock — 다른 프로세스가 쥐고 있으면 풀릴 때까지 기다림 · 쥔 표시가 있으면 다시 잡지 않음", async () => {
    const lock = join(mkdtempSync(join(TMP, "lock-")), "browser-tests.lock")
    // 다른 실행기 흉내: flock 명령이 자물쇠를 쥔 채 1.5초(node spawn — 셸 백그라운드 없음)
    const holder = spawn("flock", [lock, "sleep", "1.5"], { stdio: "ignore" })
    const gone = new Promise((res) => holder.on("exit", res))
    await heldBy(lock)
    const t = Date.now()
    const r = bash(
      `source "${LIB}"; browser_lock; echo "waited=$BROWSER_LOCK_WAITED held=$BROWSER_LOCK_HELD"`,
      { BROWSER_LOCK: lock },
    )
    expect(r.stdout).toContain("기계 자물쇠")
    expect(r.stdout).toMatch(/waited=[12] held=1/)
    expect(Date.now() - t).toBeGreaterThan(300)
    await gone

    const holder2 = spawn("flock", [lock, "sleep", "3"], { stdio: "ignore" })
    const gone2 = new Promise((res) => holder2.on("exit", res))
    await heldBy(lock)
    const again = bash(
      `source "${LIB}"; browser_lock; echo "waited=$BROWSER_LOCK_WAITED"`,
      { BROWSER_LOCK: lock, BROWSER_LOCK_HELD: "1" },
    )
    expect(again.stdout.trim()).toBe("waited=0")
    holder2.kill()
    await gone2
  })
})
