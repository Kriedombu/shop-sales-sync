// 함수 지역 = 고객사 DB 지역 검사(먼저 순서 11 · 결정 D-041 · 재현 기록 R-073)
// 2026-12-21 첫 배포에서 함수가 기본 지역(iad1)에 떠 DB 왕복이 바다를 건넜다 — 조회 하나에 약 1초,
// 통합 매출처럼 조회를 여럿 함께 내는 쪽은 연결 한도 1의 줄에서 10초를 넘겨 P2024(연결 기다림 초과)로 떨어졌다.
// 그래서 `vercel.json` `regions`를 DB 지역에 맞추고, 운영 환경 변수를 넣을 때(pnpm deploy:env)와
// 올릴 때(pnpm deploy:prod) 이 검사를 먼저 돌려 어긋나면 멈춘다.
// DB 지역은 Supabase 풀러 호스트(aws-<n>-<AWS 지역>.pooler.supabase.com)에서 읽는다 — 화면에는 지역 이름만 찍고
// 연결 문자열 · 호스트 · 프로젝트 ref는 찍지 않는다.
// CLI: node --env-file=<비밀 파일> scripts/deploy/region.mjs → 종료 코드 0 맞음 · 1 어긋남 · 모름
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { readTenants } from "../../lib/db/tenants.mjs"

/** AWS 지역 → 같은 도시의 Vercel 함수 지역(Vercel 문서 「Regions」 표) */
export const VERCEL_REGION_OF = /** @type {const} */ ({
  "ap-northeast-2": "icn1",
  "ap-northeast-1": "hnd1",
  "ap-northeast-3": "kix1",
  "ap-southeast-1": "sin1",
  "ap-southeast-2": "syd1",
  "ap-south-1": "bom1",
  "ap-east-1": "hkg1",
  "us-east-1": "iad1",
  "us-east-2": "cle1",
  "us-west-1": "sfo1",
  "us-west-2": "pdx1",
  "ca-central-1": "yul1",
  "eu-central-1": "fra1",
  "eu-west-1": "dub1",
  "eu-west-2": "lhr1",
  "eu-west-3": "cdg1",
  "eu-north-1": "arn1",
  "sa-east-1": "gru1",
  "af-south-1": "cpt1",
  "me-central-1": "dxb1",
})

const POOLER = /^aws-\d+-([a-z]+-[a-z]+-\d+)\.pooler\.supabase\.com$/

/**
 * 연결 문자열의 AWS 지역(풀러 호스트가 아니면 null)
 * @param {string} url
 */
export function dbRegionOf(url) {
  let host = ""
  try {
    host = new URL(url).hostname
  } catch {
    return null
  }
  return POOLER.exec(host)?.[1] ?? null
}

/**
 * 고객사 DB 지역과 vercel.json 함수 지역을 견준다
 * @param {{ id: string, databaseUrl: string }[]} tenants
 * @param {{ regions?: string[] }} vercelJson
 * @returns {{ ok: boolean, lines: string[] }}
 */
export function regionCheck(tenants, vercelJson) {
  /** @type {string[]} */
  const lines = []
  const fn = vercelJson.regions ?? []
  /** @type {Set<string>} */
  const want = new Set()
  let ok = true
  for (const t of tenants) {
    const aws = dbRegionOf(t.databaseUrl)
    const v = aws
      ? VERCEL_REGION_OF[/** @type {keyof typeof VERCEL_REGION_OF} */ (aws)]
      : undefined
    if (!aws) {
      ok = false
      lines.push(
        `✗ ${t.id} DB 지역 모름 — 연결 문자열이 Supabase 풀러 호스트(aws-<n>-<지역>.pooler.supabase.com)가 아님`,
      )
    } else if (!v) {
      ok = false
      lines.push(
        `✗ ${t.id} DB 지역 ${aws} — 같은 도시의 Vercel 함수 지역을 표에 넣어야 함(scripts/deploy/region.mjs)`,
      )
    } else {
      want.add(v)
      lines.push(`· ${t.id} DB 지역 ${aws} → Vercel ${v}`)
    }
  }
  if (want.size > 1) {
    ok = false
    lines.push(
      `✗ 고객사 DB 지역이 갈림(${[...want].join(" · ")}) — 함수 지역 하나로는 둘 다 가깝게 못 함`,
    )
  }
  if (want.size === 1) {
    const [v] = want
    if (fn.length !== 1 || fn[0] !== v) {
      ok = false
      lines.push(
        `✗ vercel.json regions ${JSON.stringify(fn)} ≠ ["${v}"] — regions를 ["${v}"]로 고치고 다시 올림`,
      )
    } else lines.push(`✓ vercel.json regions ["${v}"] = DB 지역`)
  }
  return { ok, lines }
}

/** vercel.json(레포 루트) */
export function readVercelJson(root = join(import.meta.dirname, "../..")) {
  return /** @type {{ regions?: string[] }} */ (
    JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"))
  )
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const r = regionCheck(readTenants(process.env), readVercelJson())
  for (const l of r.lines) console.log(l)
  console.log(
    r.ok
      ? "판정: 통과 — 함수 지역 = DB 지역"
      : "판정: 실패 — 함수 지역 · DB 지역이 어긋남(올리지 않음)",
  )
  process.exitCode = r.ok ? 0 : 1
}
