#!/usr/bin/env node
// 고객사마다 마이그레이션을 따로 적용한다(pnpm db:migrate).
// 고객사 목록은 TENANTS · DIRECT_URL_<X>(lib/db/tenants.mjs). 결과는 「어느 고객사」인지와 판정만 찍는다(주소는 찍지 않음).
// 종료 코드: 0 모두 적용 · 1 하나라도 실패 · 2 설정 오류
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { readTenants, TenantConfigError } from "../../lib/db/tenants.mjs"

const ROOT = join(import.meta.dirname, "../..")
const PRISMA = join(ROOT, "node_modules/.bin/prisma")

/**
 * 한 DB에 마이그레이션을 적용한다
 * @param {string} url 마이그레이션 연결(직접 또는 세션 풀러)
 * @returns {{ ok: boolean, applied: number, output: string }}
 */
export function migrateOne(url) {
  const r = spawnSync(PRISMA, ["migrate", "deploy"], {
    cwd: ROOT,
    env: {
      ...process.env,
      DATABASE_URL: url,
      DIRECT_URL: url,
      PRISMA_HIDE_UPDATE_MESSAGE: "1",
    },
    encoding: "utf8",
  })
  const output = `${r.stdout ?? ""}${r.stderr ?? ""}`
  // 적용한 마이그레이션마다 「Applying migration `이름`」 한 줄 · 없으면 「No pending migrations to apply.」
  const n = (output.match(/^Applying migration `/gm) ?? []).length
  const applied = n > 0 ? n : /No pending migrations/i.test(output) ? 0 : -1
  return { ok: r.status === 0, applied, output }
}

function main() {
  let tenants
  try {
    tenants = readTenants()
  } catch (e) {
    if (e instanceof TenantConfigError) {
      console.error(e.message)
      process.exit(2)
    }
    throw e
  }
  let failed = 0
  for (const t of tenants) {
    const r = migrateOne(t.directUrl)
    if (r.ok)
      console.log(`고객사 ${t.id}: 적용 ${r.applied < 0 ? "?" : r.applied}건`)
    else {
      failed++
      // 실패 내용은 prisma 오류 코드 줄만(주소가 섞일 수 있는 줄은 버린다)
      const code = /\bP\d{4}\b/.exec(r.output)?.[0] ?? "알 수 없음"
      console.error(`고객사 ${t.id}: 실패(${code})`)
    }
  }
  process.exit(failed ? 1 : 0)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main()
