// 결정 D-062 — pnpm release(scripts/release-run.sh): 게이트 → [되풀이] → 예약 앞뒤 59분 기다림 → 배포 전 확인 → 배포 → 배포 뒤 확인 → SQL 검산
// 앞 단계가 실패하면 뒤 단계는 돌지 않음 · 같은 트리에서 이미 통과한 게이트는 다시 돌지 않음 · 시작 전 확인 · 끝 알림 한 번(단계 알림은 끔)
// 위반 주입: 가짜 pnpm · docker · vercel · sleep을 PATH 앞에 · 임시 레포(원격 갈래까지) · 요약은 RELEASE_OUT_DIR · HOME 임시(알림은 가짜)
import { spawnSync } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { cleanEnv } from "../runner-env.mjs"
import { cronMinutes, waitFor } from "../../scripts/release/window.mjs"

const ROOT = join(import.meta.dirname, "../..")
const TMP = mkdtempSync(join(tmpdir(), "release-test-"))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))

/** @param {string} cwd @param {string} cmd */
const sh = (cwd, cmd) =>
  spawnSync("bash", ["-c", cmd], { cwd, encoding: "utf8" })

/** 실행기 · 공용 부분 · 예약 계산 · vercel.json만 담은 임시 레포(원격 갈래에 push까지) */
function repo() {
  const dir = mkdtempSync(join(TMP, "repo-"))
  const remote = mkdtempSync(join(TMP, "remote-"))
  for (const f of [
    "scripts/release-run.sh",
    "scripts/lib/runner.sh",
    "scripts/release/window.mjs",
    "vercel.json",
  ]) {
    mkdirSync(join(dir, f, ".."), { recursive: true })
    copyFileSync(join(ROOT, f), join(dir, f))
  }
  const git = "git -c user.name=t -c user.email=t@t.invalid"
  sh(remote, "git init -q --bare")
  const r = sh(
    dir,
    `git init -q -b main && ${git} add -A && ${git} commit -qm a && git remote add origin ${remote} && git push -q -u origin main`,
  )
  if (r.status !== 0) throw new Error(r.stderr)
  return dir
}

/** 가짜 명령 · 출력 폴더 · 알림 기록을 갖춘 환경 */
function setup({
  failAt = "",
  docker = 0,
  clock = "2026-12-25T03:00:00Z",
} = {}) {
  const dir = repo()
  const out = mkdtempSync(join(TMP, "out-"))
  const home = mkdtempSync(join(TMP, "home-"))
  const bin = mkdtempSync(join(TMP, "bin-"))
  const calls = join(out, "calls.txt")
  const clockFile = join(out, "clock.txt")
  writeFileSync(clockFile, clock)
  const env = join(out, "supabase.env")
  writeFileSync(env, "")
  mkdirSync(join(home, ".claude/hooks"), { recursive: true })
  const notify = join(home, ".claude/hooks/notify-done.sh")
  writeFileSync(notify, `#!/bin/sh\necho "$1" >> ${join(out, "notify.txt")}\n`)
  chmodSync(notify, 0o755)
  const bins = {
    // 단계마다 요약 파일을 쓰고 FAIL_AT과 같은 인자면 실패
    pnpm: `echo "$* | 알림끔=$SSS_NO_NOTIFY | $(cat ${clockFile})" >> ${calls}
case "$*" in
  verify) f=verify-all.txt ;;
  verify:repeat*) f=verify-repeat.txt ;;
  "check:deploy before") f=deploy-check-before.txt ;;
  deploy:prod) f=deploy-prod.txt ;;
  "check:deploy after") f=deploy-check-after.txt ;;
  sql:hand) f=sql-hand.txt ;;
  *) exit 9 ;;
esac
if [ "$*" = "$FAIL_AT" ]; then echo "판정: 실패 1단계" > "$RELEASE_OUT_DIR/$f"; exit 1; fi
echo "판정: 통과" > "$RELEASE_OUT_DIR/$f"`,
    docker: `exit ${docker}`,
    vercel: "exit 0",
    // 기다림은 시계 파일을 그만큼 앞으로
    sleep: `echo "sleep $1" >> ${calls}
node -e 'const fs=require("fs");const f=process.argv[1];fs.writeFileSync(f,new Date(new Date(fs.readFileSync(f,"utf8")).getTime()+Number(process.argv[2])*1000).toISOString())' ${clockFile} "$1"`,
  }
  for (const [name, body] of Object.entries(bins)) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`)
    chmodSync(join(bin, name), 0o755)
  }
  /** @param {string[]} [args] */
  const run = (args = []) => {
    const r = spawnSync(
      "bash",
      [join(dir, "scripts/release-run.sh"), ...args],
      {
        cwd: dir,
        encoding: "utf8",
        timeout: 60_000,
        env: cleanEnv({
          PATH: `${bin}:${process.env.PATH}`,
          HOME: home,
          RELEASE_OUT_DIR: out,
          RELEASE_NOW_FILE: clockFile,
          SSS_SUPABASE_ENV: env,
          FAIL_AT: failAt,
        }),
      },
    )
    const read = (/** @type {string} */ f) =>
      existsSync(join(out, f)) ? readFileSync(join(out, f), "utf8") : ""
    return {
      status: r.status,
      stdout: r.stdout,
      summary: read("release.txt"),
      calls: read("calls.txt").trim().split("\n").filter(Boolean),
      notes: read("notify.txt").trim().split("\n").filter(Boolean),
    }
  }
  return { dir, out, run }
}

/** 부른 단계(가짜 pnpm 인자만) @param {string[]} calls */
const stages = (calls) =>
  calls.filter((c) => !c.startsWith("sleep")).map((c) => c.split(" | ")[0])

const ALL = [
  "verify",
  "check:deploy before",
  "deploy:prod",
  "check:deploy after",
  "sql:hand",
]

describe("pnpm release — 차례 · 멈춤 · 알림 한 번", () => {
  it("모두 통과: 게이트 → 배포 전 확인 → 배포 → 배포 뒤 확인 → SQL 검산 · 단계 알림은 끔 · 끝 알림 한 번", () => {
    const r = setup().run()
    expect(r.status).toBe(0)
    expect(stages(r.calls)).toEqual(ALL)
    expect(r.calls.every((c) => c.includes("알림끔=1"))).toBe(true)
    expect(r.summary.split("\n")[0]).toMatch(/^판정: 통과 — /)
    expect(r.notes).toEqual(["release"])
  })

  it("게이트가 실패하면 배포 단계는 하나도 돌지 않음", () => {
    const r = setup({ failAt: "verify" }).run()
    expect(r.status).toBe(1)
    expect(stages(r.calls)).toEqual(["verify"])
    expect(r.summary.split("\n")[0]).toMatch(/^판정: 중단 — 게이트 전체/)
    expect(r.summary).toContain("판정: 실패 1단계")
    expect(r.notes).toEqual(["release"])
  })

  it("배포가 실패하면 배포 뒤 확인 · SQL 검산은 돌지 않음", () => {
    const r = setup({ failAt: "deploy:prod" }).run()
    expect(stages(r.calls)).toEqual(ALL.slice(0, 3))
    expect(r.summary.split("\n")[0]).toMatch(/^판정: 중단 — 운영 배포/)
  })

  it("같은 트리에서 이미 통과한 게이트는 다시 돌지 않음 — 트리가 다르면 돎", () => {
    const s = setup()
    const fp = sh(s.dir, "bash scripts/lib/runner.sh fingerprint").stdout.trim()
    writeFileSync(
      join(s.out, "verify-all.txt"),
      `판정: 통과 · 모두 1초\nshop-sales-sync verify:all · 시각 · abc · 트리 ${fp}\n`,
    )
    const r = s.run()
    expect(stages(r.calls)).toEqual(ALL.slice(1))
    expect(r.summary).toContain("같은 트리에서 이미 통과")
    writeFileSync(
      join(s.out, "verify-all.txt"),
      "판정: 통과 · 모두 1초\nshop-sales-sync verify:all · 시각 · abc · 트리 000000000000\n",
    )
    rmSync(join(s.out, "calls.txt"))
    expect(stages(s.run().calls)).toEqual(ALL)
  })

  it("--repeat: 게이트 다음 되풀이를 그 인자로", () => {
    const r = setup().run(["--repeat", "10", "test/e2e/a.test.mjs"])
    expect(stages(r.calls)).toEqual([
      "verify",
      "verify:repeat 10 test/e2e/a.test.mjs",
      ...ALL.slice(1),
    ])
  })

  it("시작 전 확인: 커밋 안 한 변경 · push 안 한 커밋 · Docker가 걸리면 어느 단계도 돌지 않음", () => {
    const dirty = setup()
    writeFileSync(join(dirty.dir, "new.txt"), "x")
    const a = dirty.run()
    expect(a.calls).toEqual([])
    expect(a.summary).toContain("커밋 안 한 변경")
    expect(a.notes).toEqual(["release"])

    const ahead = setup()
    sh(
      ahead.dir,
      "git -c user.name=t -c user.email=t@t.invalid commit -q --allow-empty -m b",
    )
    const b = ahead.run()
    expect(b.calls).toEqual([])
    expect(b.summary).toContain("push 안 한 커밋")

    const c = setup({ docker: 1 }).run()
    expect(c.calls).toEqual([])
    expect(c.summary).toContain("Docker에 닿지 않음")
  })

  it("예약(한국 06:00) 앞뒤 59분이면 07:00까지 기다린 뒤 배포 전 확인 — 게이트는 기다리지 않음", () => {
    // 한국 05:30
    const r = setup({ clock: "2026-12-24T20:30:00Z" }).run()
    expect(r.status).toBe(0)
    expect(r.calls.filter((c) => c.startsWith("sleep")).length).toBeGreaterThan(
      0,
    )
    const at = (/** @type {string} */ name) =>
      new Date(
        /** @type {string} */ (
          r.calls.find((c) => c.startsWith(`${name} |`))
        ).split(" | ")[2],
      ).getTime()
    expect(at("verify")).toBe(Date.parse("2026-12-24T20:30:00Z"))
    expect(at("check:deploy before")).toBeGreaterThanOrEqual(
      Date.parse("2026-12-24T22:00:00Z"),
    )
    expect(stages(r.calls)).toEqual(ALL)
  })
})

describe("예약 앞뒤 59분 셈(scripts/release/window.mjs)", () => {
  const crons = cronMinutes([
    { schedule: "0 21 * * *" },
    { schedule: "0 9 * * *" },
  ])
  const wait = (/** @type {string} */ iso) =>
    waitFor(new Date(iso), crons).waitMs / 1000

  it("한국 05:00:59까지는 0 · 05:01부터 07:00까지 기다림 · 18시도 같음", () => {
    expect(wait("2026-12-24T20:00:59Z")).toBe(0)
    expect(wait("2026-12-24T20:01:00Z")).toBe(7140)
    expect(wait("2026-12-24T21:59:59Z")).toBe(1)
    expect(wait("2026-12-24T22:00:00Z")).toBe(0)
    expect(wait("2026-12-25T08:30:00Z")).toBe(5400)
    expect(wait("2026-12-25T03:00:00Z")).toBe(0)
  })

  it("날마다 도는 꼴이 아닌 예약은 셈하지 않고 멈춤", () => {
    expect(() => cronMinutes([{ schedule: "*/5 * * * *" }])).toThrow()
  })
})

describe("release가 부르는 단계 실행기는 SSS_NO_NOTIFY면 알리지 않음(실행 한 번에 알림 한 번)", () => {
  it("package.json의 verify · verify:repeat · check:deploy · deploy:prod · sql:hand가 가리키는 실행기 모두", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"))
    const files = [
      ...new Set(
        [
          "verify",
          "verify:repeat",
          "check:deploy",
          "deploy:prod",
          "sql:hand",
        ].map((k) => {
          const m = /^bash (\S+)/.exec(pkg.scripts[k] ?? "")
          if (!m) throw new Error(`${k}: bash 실행기가 아님`)
          return m[1]
        }),
      ),
    ]
    expect(files.length).toBeGreaterThan(2)
    for (const f of files) {
      const calls = readFileSync(join(ROOT, f), "utf8")
        .split("\n")
        .filter((l) => /"\$NOTIFY"\s+"/.test(l))
      expect(calls.length, f).toBeGreaterThan(0)
      for (const l of calls)
        expect(l, f).toMatch(
          /\[ -z "\$\{SSS_NO_NOTIFY:-\}" \] && \[ -x "\$NOTIFY" \]/,
        )
    }
  })
})
