// e2e 시험마다(vitest setupFiles · R-361): 시작 때 두 고객사 DB의 사고 스위치(mock.fault)를 떠 두고, 그 시험이 실패하면 그 모양으로 되돌린다.
// 까닭: 사고 스위치를 켠 시험은 끝에서(성공 길) 끄는데, 중간에 끊기면(제한 시간 · 단언 실패) 켠 스위치가 남아 같은 파일의 다음 시험까지 틀렸다
// (2026-12-25 사고 스위치 e2e — 첫 시험이 늦음으로 끊김 → 다음 시험이 「1개 켜짐」 대신 「2개 켜짐」). 파일 머리(beforeAll)에서 켜
// 여러 시험이 함께 쓰는 스위치는 시작 때 모양에 들어 있으니 되돌려도 남는다 · 성공한 시험은 건드리지 않는다(그 시험의 정리 길 그대로)
// 멈추지 않음(R-362): 첫 판은 제한 없는 연결로 떠 두고 되돌려, 기계가 메모리를 다 쓴 때 실패 하나 뒤에 이 준비가 180초씩 멈춰 다음 시험까지
// 끌고 갔다(2026-12-26 내보내기 e2e). → 연결 · 문장 · 잠금에 몇 초 제한 · 바뀌지 않았으면 쓰지 않음 · 이 준비의 실패는 알리기만 하고 시험을 막지 않음
import pg from "pg"
import { beforeEach, inject } from "vitest"
import { withApp } from "../collect-kit.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URLS = [env.DATABASE_URL_A, env.DATABASE_URL_B]
/** 이 준비의 DB 일 하나가 쓸 수 있는 시간(ms) — 넘으면 포기(시험 제한 시간보다 훨씬 짧게) */
export const LIMIT_MS = 5000

/** 제한 있는 한 문장 @param {string} url @param {string} sql @param {unknown[]} [params] */
async function run(url, sql, params = []) {
  const c = new pg.Client({
    connectionString: withApp(url, "sss-e2e-each"),
    connectionTimeoutMillis: LIMIT_MS,
    statement_timeout: LIMIT_MS,
    lock_timeout: LIMIT_MS,
    query_timeout: LIMIT_MS + 1000,
  })
  await c.connect()
  try {
    return (await c.query(sql, params)).rows
  } finally {
    await c.end().catch(() => {})
  }
}

/** 사고 스위치 표 전부(칸 이름을 박지 않음 — 표가 바뀌어도 그대로) @param {string} url */
const snapshot = async (url) =>
  JSON.stringify(
    (
      await run(
        url,
        "SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.source_code, f.fault), '[]'::jsonb) AS rows FROM mock.fault f",
      )
    )[0].rows,
  )

/** 떠 둔 모양과 다를 때만 되돌림 · 되돌렸으면 true @param {string} url @param {string} before */
export async function restoreFaults(url, before) {
  if ((await snapshot(url)) === before) return false
  await run(url, "DELETE FROM mock.fault")
  await run(
    url,
    "INSERT INTO mock.fault SELECT * FROM jsonb_populate_recordset(NULL::mock.fault, $1::jsonb)",
    [before],
  )
  return true
}

/** @param {string} what @param {unknown} e */
const warn = (what, e) =>
  console.warn(
    `e2e-each: 사고 스위치 ${what}를 하지 못함(시험은 그대로) — ${e instanceof Error ? e.message : e}`,
  )

beforeEach(async (ctx) => {
  /** @type {string[] | null} */
  let before = null
  try {
    before = await Promise.all(URLS.map(snapshot))
  } catch (e) {
    warn("떠 두기", e)
  }
  ctx.onTestFailed(async () => {
    if (!before) return
    for (const [i, url] of URLS.entries())
      await restoreFaults(url, /** @type {string[]} */ (before)[i]).catch((e) =>
        warn("되돌리기", e),
      )
  })
}, 3 * LIMIT_MS)
