// e2e 시험마다(vitest setupFiles · R-361): 시작 때 두 고객사 DB의 사고 스위치(mock.fault)를 떠 두고, 그 시험이 실패하면 그 모양으로 되돌린다.
// 까닭: 사고 스위치를 켠 시험은 끝에서(성공 길) 끄는데, 중간에 끊기면(제한 시간 · 단언 실패) 켠 스위치가 남아 같은 파일의 다음 시험까지 틀렸다
// (2026-12-25 사고 스위치 e2e — 첫 시험이 늦음으로 끊김 → 다음 시험이 「1개 켜짐」 대신 「2개 켜짐」). 파일 머리(beforeAll)에서 켜
// 여러 시험이 함께 쓰는 스위치는 시작 때 모양에 들어 있으니 되돌려도 남는다 · 성공한 시험은 건드리지 않는다(그 시험의 정리 길 그대로)
import { beforeEach, inject } from "vitest"
import { q } from "../collect-kit.mjs"

/** @type {Record<string, string>} */
const env = inject("tenantEnv")
const URLS = [env.DATABASE_URL_A, env.DATABASE_URL_B]

/** 사고 스위치 표 전부(칸 이름을 박지 않음 — 표가 바뀌어도 그대로) @param {string} url */
const snapshot = async (url) =>
  (
    await q(
      url,
      "SELECT coalesce(jsonb_agg(to_jsonb(f)), '[]'::jsonb) AS rows FROM mock.fault f",
    )
  )[0].rows

/** @param {string} url @param {unknown[]} rows */
export async function restoreFaults(url, rows) {
  await q(url, "DELETE FROM mock.fault")
  await q(
    url,
    "INSERT INTO mock.fault SELECT * FROM jsonb_populate_recordset(NULL::mock.fault, $1::jsonb)",
    [JSON.stringify(rows)],
  )
}

beforeEach(async (ctx) => {
  const before = await Promise.all(URLS.map(snapshot))
  ctx.onTestFailed(async () => {
    for (const [i, url] of URLS.entries()) await restoreFaults(url, before[i])
  })
})
