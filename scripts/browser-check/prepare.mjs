// 브라우저 점검 앞 데이터 — 점검용 DB(sss_bc_a)에 화면마다 볼 것이 있게 한다(빈 상태만 보면 목록 · 상세 점검을 못 함).
// e2e와 같은 도우미 · 같은 화면 흐름으로 만든다: 매출(seedSales) · 알림 23개 · 초대 링크 · 파일로 넣는 곳(화면 「만들기」) ·
// 수집 작업(화면 「지금 수집」) · 모의 수신함(화면 「모의 수신함 만들기」)
import { createHash, randomUUID } from "node:crypto"
import { newDb, q, until as untilDb } from "../../test/collect-kit.mjs"
import { seedSales } from "../../test/sales-seed.mjs"

/**
 * @param {{ url: string, browser: import("playwright").Browser, base: string, login: (ctx: import("playwright").BrowserContext, a?: string) => Promise<void> }} o
 * @returns {Promise<{ conn: string, file: string, job: string, invite: string, inbox: string }>}
 */
export async function prepareData({ url, browser, base, login }) {
  const db = newDb(url, "sss-bc-prepare")
  try {
    await seedSales(db, url)
  } finally {
    await db.$disconnect()
  }
  for (let i = 1; i <= 23; i++)
    await q(
      url,
      `INSERT INTO notification (kind, idem_key, subject, title, body, created_at)
       VALUES ('job_failed_final'::notification_kind, $1, '{}'::jsonb, $2, $3, clock_timestamp())`,
      [`bc:${randomUUID()}`, `점검 알림 ${i}`, `점검 알림 ${i} 본문`],
    )
  const token = Buffer.from(
    crypto.getRandomValues(new Uint8Array(32)),
  ).toString("base64url")
  await q(
    url,
    `insert into invite (token_hash, display_name, role, created_by, expires_at)
     values ($1, '점검 담당', 'viewer', 'demo-a', now() + interval '1 day')`,
    [createHash("sha256").update(token).digest()],
  )
  const [{ id: conn }] = await q(
    url,
    "SELECT id::text FROM source_account WHERE brand_id IS NOT NULL ORDER BY id LIMIT 1",
  )
  // 에이전트 기록 줄(점검 7 · 줄 링크로 여는 실행 서랍) — e2e T-88과 같은 꼴
  await q(
    url,
    `INSERT INTO agent_run (conversation_id, operator_id, mode, question, request_id, started_at, status, finished_at)
     VALUES (gen_random_uuid(), 'demo-a', 'mock', '점검 질문', 'bc-run', clock_timestamp(), 'done', clock_timestamp())`,
  )

  const ctx = await browser.newContext({
    baseURL: base,
    ignoreHTTPSErrors: true,
  })
  try {
    await login(ctx)
    const page = await ctx.newPage()
    // 파일로 넣는 곳 — 손 입력 · 파일 올리기 화면에 쓸 ID
    await page.goto("/connections/new?source=file-sales")
    await page.getByLabel("연결 이름").fill("점검 행사 매출")
    await page.getByRole("button", { name: "만들기", exact: true }).click()
    await page.waitForURL(/\/connections\/[0-9a-f-]{36}\?done=added/, {
      timeout: 30000,
    })
    const file = /** @type {RegExpMatchArray} */ (
      page.url().match(/\/connections\/([0-9a-f-]{36})/)
    )[1]
    // 수집 작업 — 사건 줄 화면에 쓸 ID
    await page.goto("/collect")
    await page
      .getByRole("button", { name: "지금 수집" })
      .filter({ visible: true })
      .first()
      .click()
    const jobRow = /** @type {{ id: string }} */ (
      await untilDb(
        async () => {
          const [r] = await q(
            url,
            "SELECT id::text FROM collect_job ORDER BY id DESC LIMIT 1",
          )
          return r
        },
        { timeoutMs: 30000, what: "수집 작업" },
      )
    )
    if (!jobRow) throw new Error("지금 수집 뒤 수집 작업이 생기지 않음")
    // 알림 줄이 수집 로그 작업 서랍(/collect?job=)으로 가게 — 스크롤 되살림 점검이 다른 화면으로 갔다 돌아옴
    await q(
      url,
      "UPDATE notification SET subject = jsonb_build_object('job', $1::text) WHERE idem_key LIKE 'bc:%'",
      [jobRow.id],
    )
    // 모의 수신함
    await page.goto("/settings/notify")
    await page.getByRole("button", { name: "모의 수신함 만들기" }).click()
    const hook = /** @type {{ url: string }} */ (
      await untilDb(
        async () => {
          const [r] = await q(url, "SELECT url FROM webhook_endpoint LIMIT 1")
          return r
        },
        { timeoutMs: 20000, what: "모의 수신함" },
      )
    )
    if (!hook) throw new Error("모의 수신함이 생기지 않음")
    return {
      conn,
      file,
      job: jobRow.id,
      invite: `a.${token}`,
      inbox: String(hook.url).split("/mock/inbox/")[1],
    }
  } finally {
    await ctx.close()
  }
}
