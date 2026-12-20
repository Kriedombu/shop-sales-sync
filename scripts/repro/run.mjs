#!/usr/bin/env node
// 재현 실행기 본체(scripts/repro/run.sh가 부름 · D-037). 사고마다 옛 꼴(패치를 얹은 worktree)과 지금 코드(이 작업 트리)에서
// ① 그 사고의 시험(Vitest — 빨강이어야 / 초록이어야) ② 장면(scripts/repro/scenario.mjs — 로그 · 데이터 · 화면)을 돌려 판정한다.
// 쓰는 법: node scripts/repro/run.mjs <이름|all> <요약 파일> <전체 기록 파일>
import { spawnSync } from "node:child_process"
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { INCIDENTS } from "./incidents.mjs"

const ROOT = join(import.meta.dirname, "../..")
const [NAME = "", OUT = "", LOG = ""] = process.argv.slice(2)
if (!(NAME === "all" || NAME in INCIDENTS) || !OUT || !LOG) {
  console.error(
    `쓰는 법: run.mjs <${[...Object.keys(INCIDENTS), "all"].join(" · ")}> <요약> <기록>`,
  )
  process.exit(2)
}
const names = NAME === "all" ? Object.keys(INCIDENTS) : [NAME]
// 옛 꼴 worktree — 레포 밖(빌드 도구가 바깥 레포의 잠금 파일을 뿌리로 잡지 않게) · 의존성 · 빌드는 남겨 다음 실행을 빠르게
const WT =
  process.env.REPRO_WT ?? join(homedir(), ".cache/shop-sales-sync/repro-wt")
const SHOTS = join(ROOT, "docs/repro")
const TMP = join(ROOT, ".test-tmp/repro")
mkdirSync(TMP, { recursive: true })
mkdirSync(SHOTS, { recursive: true })

/** @type {string[]} */
const lines = []
const say = (/** @type {string} */ s = "") => {
  lines.push(s)
  console.log(s)
}

/**
 * 명령 하나 — 출력은 전체 기록에만
 * @param {string} title @param {string} cmd @param {string[]} args @param {{ cwd?: string, env?: NodeJS.ProcessEnv, input?: string | Buffer }} [o]
 */
function run(title, cmd, args, o = {}) {
  const t0 = Date.now()
  const r = spawnSync(cmd, args, {
    cwd: o.cwd ?? ROOT,
    env: { ...process.env, ...o.env },
    input: o.input,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  })
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`
  appendFileSync(
    LOG,
    `===== ${title} (${o.cwd ?? ROOT}): ${cmd} ${args.join(" ")}\n${out}\n종료 코드 ${r.status} · ${Math.round((Date.now() - t0) / 1000)}초\n`,
  )
  return { code: r.status ?? 1, out, sec: Math.round((Date.now() - t0) / 1000) }
}
/**
 * @param {string[]} args
 * @param {string} [cwd]
 * @param {string} [input]
 */
const git = (args, cwd = ROOT, input) =>
  run(`git ${args[0]}`, "git", args, { cwd, input })

/**
 * 옛 꼴 worktree를 지금 작업 트리(커밋 안 한 변경 · 새 파일 포함)로 맞춘 뒤 옛 꼴 패치 하나를 얹는다
 * (이 worktree는 실행기 전용 — 맞출 때 그 안의 변경을 버림)
 * @param {string} patchName 갈래(duplicate-sum 등) 또는 사고(duplicate — 갈래를 모두 얹은 것)
 */
function prepareOld(patchName) {
  if (!existsSync(join(WT, ".git"))) {
    mkdirSync(dirname(WT), { recursive: true })
    git(["worktree", "prune"])
    const a = git(["worktree", "add", "--detach", WT, "HEAD"])
    if (a.code !== 0) return "worktree를 만들지 못함"
  }
  const head = git(["rev-parse", "HEAD"]).out.trim()
  for (const args of [
    ["checkout", "--detach", "--force", "-q", head],
    ["reset", "--hard", "-q", head],
    ["clean", "-fdq"],
  ])
    if (git(args, WT).code !== 0) return `worktree 맞추기 실패(git ${args[0]})`
  const diff = git(["diff", "HEAD", "--binary"]).out
  if (diff.trim() && git(["apply", "--whitespace=nowarn"], WT, diff).code !== 0)
    return "커밋 안 한 변경을 worktree에 옮기지 못함"
  const untracked = git(["ls-files", "-o", "--exclude-standard", "-z"])
    .out.split("\0")
    .filter(Boolean)
  for (const f of untracked) {
    mkdirSync(dirname(join(WT, f)), { recursive: true })
    writeFileSync(join(WT, f), readFileSync(join(ROOT, f)))
  }
  const inst = run(
    "의존성(옛 꼴)",
    "pnpm",
    ["install", "--frozen-lockfile", "--prefer-offline"],
    { cwd: WT },
  )
  if (inst.code !== 0) return "옛 꼴 의존성 설치 실패"
  const patch = join(ROOT, "scripts/repro/patches", `${patchName}.patch`)
  if (git(["apply", "--whitespace=nowarn", patch], WT).code !== 0)
    return `옛 꼴 패치가 지금 코드에 맞지 않음(${patch} — 막는 장치가 옮겨졌으면 패치를 다시 만든다)`
  return ""
}

/**
 * 그 사고의 시험을 돌려 결과(통과 · 실패한 시험 이름)를 얻음
 * @param {string} cwd @param {import("./incidents.mjs").TestRef} t @param {string} tag
 */
function vitest(cwd, t, tag) {
  const json = join(TMP, `vitest-${tag}.json`)
  const r = run(
    `시험 ${tag}`,
    "pnpm",
    [
      "exec",
      "vitest",
      "run",
      "--project",
      t.project,
      t.file,
      ...(t.grep ? ["-t", t.grep] : []),
      "--reporter=default",
      "--reporter=json",
      `--outputFile.json=${json}`,
    ],
    { cwd },
  )
  /** @type {{ name: string, status: string, message: string }[]} */
  const tests = []
  if (existsSync(json)) {
    const j = JSON.parse(readFileSync(json, "utf8"))
    for (const f of j.testResults ?? [])
      for (const a of f.assertionResults ?? [])
        if (a.status !== "skipped" && a.status !== "pending")
          tests.push({
            name: a.fullName,
            status: a.status,
            message: String(a.failureMessages?.[0] ?? "")
              .split("\n")[0]
              .slice(0, 200),
          })
  }
  return { code: r.code, sec: r.sec, tests }
}

/**
 * 장면 — scenario.mjs가 로그 · 데이터 줄을 찍고 판정을 JSON으로 남김
 * @param {string} cwd @param {string} name @param {"old" | "new"} label
 */
function scenario(cwd, name, label) {
  const json = join(TMP, `scenario-${name}-${label}.json`)
  const r = run(
    `장면 ${name} ${label}`,
    "node",
    ["scripts/repro/scenario.mjs", name, label, json, SHOTS],
    { cwd },
  )
  /** @type {{ incident: boolean, summary: string[], shots: string[] } | null} */
  const res = existsSync(json) ? JSON.parse(readFileSync(json, "utf8")) : null
  return { code: r.code, sec: r.sec, out: r.out, res }
}

const started = Date.now()
const head = git(["rev-parse", "--short", "HEAD"]).out.trim()
const dirty = git(["status", "--porcelain"]).out.trim() !== ""
say(
  `shop-sales-sync repro:${NAME} · ${new Date().toISOString()} · ${head}${dirty ? " + 커밋 안 한 변경" : ""}`,
)
/** @type {string[]} */
const verdicts = []
const up = run("로컬 DB(Docker)", "docker", [
  "compose",
  "-p",
  "shop-sales-sync",
  "up",
  "-d",
  "--wait",
])
if (up.code !== 0) {
  say("✗ 로컬 DB(Docker)를 띄우지 못함 — Docker Desktop을 켠 뒤 다시 돌리세요")
  verdicts.push("DB 없음")
} else {
  // 지금 코드는 한 번만 빌드(장면이 빌드한 앱을 모의 서버로 띄움)
  const build = run("빌드(지금 코드)", "pnpm", ["build"])
  if (build.code !== 0) say("✗ 지금 코드 빌드 실패")
  for (const name of names) {
    const inc = INCIDENTS[name]
    say(`\n## ${inc.id} ${inc.title} (repro:${name})`)
    say(`옛 꼴: ${inc.oldForm}`)
    /** @type {string[]} */
    const problems = []
    // ① 갈래마다: 그 장치 하나만 걷어낸 옛 꼴에서 그 갈래의 시험이 빨강
    for (const v of inc.variants) {
      say(`\n### 옛 꼴 ${v.key} — ${v.oldForm}`)
      say(`막는 장치: ${v.device}`)
      const prep = prepareOld(v.key)
      if (prep) {
        say(`✗ ${prep}`)
        problems.push(`${v.key} 준비 실패`)
        continue
      }
      if (v.tests.some((t) => t.project === "e2e")) {
        const b = run(`빌드(옛 꼴 ${v.key})`, "pnpm", ["build"], { cwd: WT })
        if (b.code !== 0) {
          say("✗ 옛 꼴 빌드 실패")
          problems.push(`${v.key} 빌드 실패`)
          continue
        }
      }
      for (const [i, t] of v.tests.entries()) {
        const r = vitest(WT, t, `${v.key}-old-${i}`)
        const failed = r.tests.filter((x) => x.status === "failed")
        const ok = r.code !== 0 && failed.length > 0
        say(
          `${ok ? "✓ 빨강" : "✗ 빨강이 아님"} ${t.file}${t.grep ? ` -t "${t.grep}"` : ""} · ${r.tests.length}건 중 실패 ${failed.length} · ${r.sec}초`,
        )
        for (const f of failed.slice(0, 6))
          say(`    × ${f.name}${f.message ? ` — ${f.message}` : ""}`)
        if (!ok) problems.push(`${v.key} 시험이 빨강이 아님(${t.file})`)
      }
    }
    // ② 갈래를 모두 얹은 옛 꼴과 지금 코드에서 장면 — 로그 · 데이터 · 화면
    for (const [label, cwd] of /** @type {const} */ ([
      ["old", WT],
      ["new", ROOT],
    ])) {
      const title = label === "old" ? "옛 꼴(갈래 모두)" : "지금 코드"
      say(`\n### ${title} 장면 — 로그 · 데이터 · 화면`)
      if (label === "old") {
        const prep = prepareOld(name)
        const b = prep
          ? { code: 1 }
          : run("빌드(옛 꼴 모두)", "pnpm", ["build"], { cwd: WT })
        if (prep || b.code !== 0) {
          say(`✗ ${prep || "옛 꼴 빌드 실패"}`)
          problems.push("옛 꼴 장면 준비 실패")
          continue
        }
      } else if (build.code !== 0) {
        problems.push("지금 코드 빌드 실패")
        continue
      }
      const s = scenario(cwd, name, label)
      for (const l of s.res?.summary ?? []) say(l)
      for (const p of s.res?.shots ?? []) say(`    화면 ${p}`)
      if (!s.res) {
        say(`✗ 장면이 끝나지 않음(종료 코드 ${s.code}) — 끝 몇 줄:`)
        for (const l of s.out.trim().split("\n").slice(-8)) say(`    ${l}`)
      }
      const ok =
        s.res !== null &&
        (label === "old" ? s.res.incident === true : s.res.incident === false)
      say(
        ok
          ? `✓ ${label === "old" ? "사고가 남" : "사고가 나지 않음"}`
          : `✗ ${label === "old" ? "옛 꼴에서 사고가 나지 않음" : "지금 코드에서 사고가 남"}`,
      )
      if (!ok)
        problems.push(
          label === "old"
            ? "옛 꼴 장면에서 사고가 나지 않음"
            : "지금 코드 장면에서 사고가 남",
        )
    }
    // ③ 지금 코드에서 모든 갈래의 시험이 초록
    say("\n### 지금 코드 — 시험이 초록이어야 함")
    const seen = new Set()
    for (const v of inc.variants)
      for (const t of v.tests) {
        const k = `${t.file}|${t.grep ?? ""}`
        if (seen.has(k)) continue
        seen.add(k)
        const r = vitest(ROOT, t, `${name}-new-${seen.size}`)
        const failed = r.tests.filter((x) => x.status === "failed")
        const ok = r.code === 0 && r.tests.length > 0
        say(
          `${ok ? "✓ 초록" : "✗ 초록이 아님"} ${t.file}${t.grep ? ` -t "${t.grep}"` : ""} · ${r.tests.length}건 중 실패 ${failed.length} · ${r.sec}초`,
        )
        for (const f of failed.slice(0, 6))
          say(`    × ${f.name}${f.message ? ` — ${f.message}` : ""}`)
        if (!ok) problems.push(`지금 코드 시험이 초록이 아님(${t.file})`)
      }
    verdicts.push(
      problems.length === 0
        ? `${inc.id} 재현됨`
        : `${inc.id} ✗ ${problems.join(" · ")}`,
    )
    say(
      `\n${problems.length === 0 ? "✓" : "✗"} ${inc.id}: ${problems.length === 0 ? "옛 꼴에서 사고 · 지금 코드에서 막힘" : problems.join(" · ")}`,
    )
  }
}
const pass = verdicts.length > 0 && verdicts.every((v) => v.endsWith("재현됨"))
const verdict = `판정: ${pass ? "통과" : "실패"} · ${verdicts.join(" · ")} · 모두 ${Math.round((Date.now() - started) / 1000)}초`
console.log(verdict)
writeFileSync(OUT, `${verdict}\n${lines.join("\n")}\n자세히 ${LOG}\n`)
process.exit(pass ? 0 : 1)
