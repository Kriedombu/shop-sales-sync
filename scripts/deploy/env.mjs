// pnpm deploy:env의 본체(먼저 순서 11 · 결정 D-041) — scripts/deploy/run.sh가 `node --env-file=<비밀 파일>`로 부른다.
// Vercel 운영(production) 환경 변수를 넣는다. 값은 `vercel env add`의 표준 입력으로만 넘기고 화면 · 결과 파일에는 이름과 결과만 찍는다.
// - 고객사 연결: TENANTS · DATABASE_URL_<X> · DIRECT_URL_<X>(비밀 파일에서 — lib/db/tenants.mjs readTenants가 둘 다 요구)
// - 예약 비밀 CRON_SECRET · 모의 관리 키 MOCK_ADMIN_KEY: 실행마다 무작위로 새로 만듦(어디에도 남기지 않음 — Vercel 예약이 프로젝트의 CRON_SECRET을 스스로 붙임)
// - 앱 출처 APP_ORIGIN · 모의 서버 주소 MOCK_BASE_URL: 공개 주소(같은 앱의 /mock/* — 결정 D-012)
// 새 값은 다음 배포부터 걸린다 → 이 실행 뒤 다시 배포한다
import { spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { join } from "node:path"
import { readTenants } from "../../lib/db/tenants.mjs"
import { readVercelJson, regionCheck } from "./region.mjs"
import { PROD_URL } from "./target.mjs"

const ROOT = join(import.meta.dirname, "../..")
const tenants = readTenants(process.env)

// 함수 지역 = DB 지역이 아니면 넣지 않는다(scripts/deploy/region.mjs · R-073 — 2026-12-21 iad1 ↔ DB 왕복으로 P2024)
const region = regionCheck(tenants, readVercelJson(ROOT))
for (const l of region.lines) console.log(l)
if (!region.ok) {
  console.log(
    "판정: 실패 — 함수 지역 · DB 지역이 어긋남(환경 변수를 넣지 않음)",
  )
  process.exit(1)
}

/** @type {{ name: string, value: string, secret: boolean }[]} */
const vars = [
  { name: "TENANTS", value: tenants.map((t) => t.id).join(","), secret: false },
  ...tenants.flatMap((t) => [
    {
      name: `DATABASE_URL_${t.id.toUpperCase()}`,
      value: t.databaseUrl,
      secret: true,
    },
    {
      name: `DIRECT_URL_${t.id.toUpperCase()}`,
      value: t.directUrl,
      secret: true,
    },
  ]),
  {
    name: "CRON_SECRET",
    value: randomBytes(32).toString("hex"),
    secret: true,
  },
  {
    name: "MOCK_ADMIN_KEY",
    value: randomBytes(24).toString("hex"),
    secret: true,
  },
  { name: "APP_ORIGIN", value: PROD_URL, secret: false },
  { name: "MOCK_BASE_URL", value: PROD_URL, secret: false },
]

let bad = 0
for (const v of vars) {
  const r = spawnSync(
    "vercel",
    [
      "env",
      "add",
      v.name,
      "-e",
      "production",
      "--force",
      v.secret ? "--sensitive" : "--no-sensitive",
      "-y",
    ],
    { cwd: ROOT, input: v.value, encoding: "utf8" },
  )
  // 실패해도 값이 섞일 수 있는 출력은 찍지 않는다 — 종료 코드와 오류 첫 줄에서 값 자리를 지운 것만
  const first = `${r.stderr ?? ""}${r.stdout ?? ""}`
    .split("\n")
    .map((l) => l.replaceAll(v.value, "…").trim())
    .find((l) => /error|fail|오류|실패/i.test(l))
  console.log(
    `${r.status === 0 ? "✓" : "✗"} ${v.name}${v.secret ? "(비밀)" : ""}${r.status === 0 ? "" : ` — 종료 코드 ${r.status}${first ? ` · ${first.slice(0, 160)}` : ""}`}`,
  )
  if (r.status !== 0) bad++
}
console.log(
  bad === 0
    ? `판정: 통과 — 운영 환경 변수 ${vars.length}개(값은 찍지 않음) · 다음 배포부터 걸림`
    : `판정: 실패 — ${bad}개를 넣지 못함`,
)
process.exitCode = bad === 0 ? 0 : 1
