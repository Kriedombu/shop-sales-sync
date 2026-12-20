#!/usr/bin/env node
// 사람이 확인하는 「조회자는 보기만」(먼저 순서 7-I · T-79 · E26 · 결정 D-021):
// 조회자 세션으로 바꾸는 동작(Server Action) 모두를 **맞는 입력**으로 직접 부르고 → 모두 FORBIDDEN · 설정 · 수집 표 변경 0건.
// 허용 목록(test/roles-kit.mjs VIEWER_ACTIONS — 지표 칸 고르기 · 알림 읽음)은 조회자도 되고, 화면 읽기 · 내보내기도 된다. 관리자 세션으로 같은 입력을 부르면 된다(대조).
// 변경 0건은 모든 표(public · mock)의 지문으로 본다(e2e D10 · D12와 같은 꼴 — 손으로 고른 표 목록은 새 표를 놓친다 · 2026-12-20 H-5).
// 허용 액션이 쓰는 표(operator_pref · notification_read)만 뺀다. 빌드에 이 확인이 모르는 액션이 있으면 멈춘다(빈 통과 막음)
// 쓰는 법: pnpm demo:roles
import { createHash, randomBytes } from "node:crypto"
import {
  buildActions,
  callAction,
  login,
  say,
  startDemo,
  table,
} from "./kit.mjs"
import { VIEWER_ACTIONS } from "../../test/roles-kit.mjs"

/** 조회자도 부를 수 있는 액션 — 시험과 한 목록(베껴 두었다가 markRead를 놓친 적이 있음 · 2026-12-20) */
const VIEWER_OK = VIEWER_ACTIONS
/** 허용 액션이 쓰는 표 — 지문에서 뺀다 */
const VIEWER_WRITES = ["operator_pref", "notification_read"]

const d = await startDemo(3995)
let ok = false
try {
  say(
    `조회자 거절 확인 · ${new Date().toISOString()} · DB sss_demo_a(로컬 Docker) · 앱 ${d.base}`,
  )
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
  // 거두기 · 새 링크의 대상이 될 대기 중 초대 하나(토큰은 이 실행에서만 쓰는 난수)
  const token = randomBytes(32).toString("base64url")
  const [inv] = await d.sql(
    `INSERT INTO invite (token_hash, display_name, role, created_by, expires_at)
     VALUES ($1, '확인용 초대', 'viewer', 'demo-a', now() + interval '7 days') RETURNING id::text`,
    [createHash("sha256").update(token).digest()],
  )
  // 순서 8 액션의 대상 — API 계정 하나 · 파일 곳 하나 · 끝내 실패한 작업 하나(그 실행)
  const [api] = await d.sql(
    `SELECT a.id::text FROM source_account a JOIN source s ON s.code = a.source_code
     WHERE s.transport = 'api' ORDER BY a.id LIMIT 1`,
  )
  const [fileAcc] = await d.sql(
    `INSERT INTO source_account (brand_id, source_code, display_name)
     VALUES ('b1', 'file-sales', '확인용 파일 곳') RETURNING id::text`,
  )
  const [trig] = await d.sql(
    `INSERT INTO trigger_log (request_id, kind, operator_id, enqueued)
     VALUES ('demo-roles', 'manual', 'demo-a', 1) RETURNING id::text`,
  )
  const [job] = await d.sql(
    `INSERT INTO collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to, status, finished_at)
     VALUES ($1::uuid, $2::uuid, 'manual', 'demo-roles', now() - interval '1 day', now(), 'failed_final', now())
     RETURNING id::text`,
    [api.id, trig.id],
  )
  const yesterday = new Date(Date.now() + 9 * 3600000 - 86400000)
    .toISOString()
    .slice(0, 10)

  /** 바꾸는 동작마다 맞는 입력(관리자라면 성공하는 값) */
  /** @type {Record<string, unknown[]>} */
  const inputs = {
    setCosts: [
      {
        kind: "fee_rate",
        via: "table",
        rows: [{ target: "mall-p", value: 9.9, effectiveFrom: today }],
      },
    ],
    setTargets: [
      {
        brand: "b1",
        month: today.slice(0, 7),
        values: { sales: 100000000, ad_cost: null, roas: null },
      },
    ],
    inviteMember: [{ name: "새 조회자", role: "viewer" }],
    setMemberRole: [{ operatorId: "demo-a-viewer", role: "admin" }],
    removeMember: [{ operatorId: "demo-a-viewer" }],
    renewInvite: [{ inviteId: inv.id }],
    revokeInvite: [{ inviteId: inv.id }],
    collectNow: [],
    importCosts: [], // 파일(FormData)을 받는 액션 — 역할 확인이 입력보다 먼저인지만 본다
    saveTiles: [{ tiles: [{ id: "sales", pinned: false }] }],
    // 순서 8 — 수집 로그 · 작업 상세
    rerun: [{ jobId: job.id }],
    ack: [{ jobId: job.id }],
    cancelRun: [{ triggerId: trig.id }],
    recollect: [{ sources: "all", from: yesterday, to: yesterday }],
    resync: [{ sources: "all" }],
    // 사고 스위치
    setFault: [{ source: "mall-p", fault: "F01", on: true }],
    clearFaults: [],
    // 연결
    pause: [{ accountId: api.id }],
    resume: [{ accountId: api.id }],
    saveThreshold: [{ accountId: api.id, threshold: 3 }],
    // 자격 증명 두 칸은 꼴만 맞춤(모의 곳의 진짜 비밀이 없어도 역할 확인이 먼저여야 함)
    testConn: [
      { accountId: api.id, clientId: "demo-roles", secret: "demo-roles" },
    ],
    reconnect: [
      { accountId: api.id, clientId: "demo-roles", secret: "demo-roles" },
    ],
    newSecret: [{ accountId: api.id }],
    addFile: [{ kind: "sales", brand: "b2", name: "확인용 새 파일 곳" }],
    addRows: [
      {
        accountId: fileAcc.id,
        rows: [{ day: yesterday, key: "확인", amountWon: 1000, orders: 1 }],
      },
    ],
    previewFile: [], // 파일(FormData)을 받는 액션 — 역할 확인이 입력보다 먼저인지만 본다
    uploadFile: [],
    // 알림 · 보고
    markRead: [{ all: true }],
    saveNotify: [
      {
        failure: false,
        autoPaused: true,
        anomaly: { enabled: true, metric: "sales", pct: 30 },
        daily: { enabled: true, hour: 8 },
        weekly: { enabled: false, hour: 7 },
        webhook: { enabled: false },
      },
    ],
    makeInbox: [],
  }

  const actions = buildActions()
  const missing = Object.keys(inputs).filter(
    (n) => !actions.some((a) => a.name === n),
  )
  if (missing.length) throw new Error(`빌드에 없는 액션: ${missing.join(", ")}`)
  const unknown = actions.filter((a) => !(a.name in inputs)).map((a) => a.name)
  if (unknown.length)
    throw new Error(`이 확인이 모르는 새 액션: ${unknown.join(", ")}`)

  // 모든 표(public · mock)의 줄 수와 내용 지문 — 허용 액션이 쓰는 표 · 세션 · 이주 기록은 뺌
  const tables = await d.sql(
    `SELECT table_schema AS s, table_name AS t FROM information_schema.tables
     WHERE table_schema IN ('public', 'mock') AND table_type = 'BASE TABLE'
       AND table_name NOT IN ('session', '_prisma_migrations', ${VIEWER_WRITES.map((t) => `'${t}'`).join(", ")})
     ORDER BY 1, 2`,
  )
  if (tables.length < 10) throw new Error(`표가 너무 적음(${tables.length})`)
  const countsSql = tables
    .map(
      (x) =>
        `SELECT '${x.s}.${x.t}' AS "표", count(*)::int AS "줄", coalesce(md5(string_agg((to_jsonb(r) - 'last_seen_at')::text, ',' ORDER BY (to_jsonb(r) - 'last_seen_at')::text)), '') AS "지문" FROM "${x.s}"."${x.t}" r`,
    )
    .join(" UNION ALL ")
  const before = await d.sql(countsSql)
  const viewer = await login(d.base, "demo-a-viewer")
  say(
    `\n1. 조회자(demo-a-viewer)로 로그인 · 세션 ${viewer ? "받음" : "못 받음"}`,
  )
  say("2. 바꾸는 동작을 맞는 입력으로 직접 부름(화면 단추를 거치지 않음):")
  let refused = 0
  let wrong = 0
  for (const a of actions) {
    const reply = await callAction(d.base, a, inputs[a.name], viewer)
    const code = /"code":"([A-Z_]+)"/.exec(reply)?.[1] ?? "성공"
    const allowed = VIEWER_OK.includes(a.name)
    const good = allowed ? code === "성공" : code === "FORBIDDEN"
    if (!good) wrong++
    if (!allowed && code === "FORBIDDEN") refused++
    say(
      `    ${good ? "맞음" : "틀림"} · ${a.name} → ${code}${allowed ? "(조회자 허용)" : ""}`,
    )
  }
  const after = await d.sql(countsSql)
  const changed = after.filter(
    (x, i) => JSON.stringify(x) !== JSON.stringify(before[i]),
  )
  const same = before.length === after.length && changed.length === 0
  say(
    `\n3. 모든 표 ${tables.length}개의 줄 수 · 내용 지문(부르기 전 · 뒤가 같아야 함 — 뺀 표: 세션 · 이주 기록 · ${VIEWER_WRITES.join(" · ")}):`,
  )
  say(
    `    바뀐 표 ${changed.length}개${changed.length ? ` — ${changed.map((x) => x["표"]).join(", ")}` : ""}`,
  )
  if (changed.length)
    table(
      changed.flatMap((x) => [
        before.find((b) => b["표"] === x["표"]) ?? {},
        x,
      ]),
    )

  const page = await fetch(`${d.base}/settings/costs`, {
    headers: { Cookie: viewer },
  })
  const file = await fetch(
    `${d.base}/api/export/costs?kind=fee_rate&format=csv`,
    { headers: { Cookie: viewer } },
  )
  say(
    `\n4. 조회자의 읽기: 비용 화면 ${page.status} · 비용 CSV 내려받기 ${file.status}(둘 다 200이어야 함)`,
  )

  // 대조: 관리자는 같은 입력으로 된다(바꾸기 한 가지 — 표를 흐리지 않게 비용만)
  const admin = await login(d.base, "demo-a")
  const setCosts = actions.find((a) => a.name === "setCosts")
  const adminReply = setCosts
    ? await callAction(d.base, setCosts, inputs.setCosts, admin)
    : ""
  const adminOk = adminReply.includes('"ok":true')
  say(
    `5. 대조 — 관리자(demo-a)가 같은 setCosts 입력을 부르면: ${adminOk ? "성공" : "실패"}(성공이어야 함)`,
  )

  ok =
    Boolean(viewer) &&
    wrong === 0 &&
    refused === actions.length - VIEWER_OK.length &&
    same &&
    page.status === 200 &&
    file.status === 200 &&
    adminOk
  say(
    `\n판정: ${ok ? "통과" : "실패"} — 조회자 거절 ${refused}/${actions.length - VIEWER_OK.length} · 틀림 ${wrong} · 표 변경 ${same ? "0건" : "있음"} · 읽기 ${page.status}/${file.status} · 관리자 대조 ${adminOk ? "성공" : "실패"}`,
  )
} catch (e) {
  say(`오류: ${/** @type {Error} */ (e).message}`)
} finally {
  await d.stop()
}
process.exit(ok ? 0 : 1)
