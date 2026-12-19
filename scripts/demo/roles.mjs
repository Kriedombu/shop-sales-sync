#!/usr/bin/env node
// 사람이 확인하는 「조회자는 보기만」(먼저 순서 7-I · T-79 · E26 · 결정 D-021):
// 조회자 세션으로 바꾸는 동작(Server Action) 모두를 **맞는 입력**으로 직접 부르고 → 모두 FORBIDDEN · 설정 · 수집 표 변경 0건.
// 허용 목록(지표 칸 고르기 saveTiles)은 조회자도 되고, 화면 읽기 · 내보내기도 된다. 관리자 세션으로 같은 입력을 부르면 된다(대조).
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

/** 조회자도 부를 수 있는 액션(test/roles-kit.mjs VIEWER_ACTIONS와 같음) */
const VIEWER_OK = ["saveTiles"]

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
  }

  const actions = buildActions()
  const missing = Object.keys(inputs).filter(
    (n) => !actions.some((a) => a.name === n),
  )
  if (missing.length) throw new Error(`빌드에 없는 액션: ${missing.join(", ")}`)
  const unknown = actions.filter((a) => !(a.name in inputs)).map((a) => a.name)
  if (unknown.length)
    throw new Error(`이 확인이 모르는 새 액션: ${unknown.join(", ")}`)

  const countsSql = `SELECT (SELECT count(*) FROM collect_job)::int AS jobs,
    (SELECT count(*) FROM trigger_log)::int AS triggers,
    (SELECT count(*) FROM invite)::int AS invites,
    (SELECT count(*) FROM invite WHERE revoked_at IS NOT NULL)::int AS revoked,
    (SELECT string_agg(encode(token_hash, 'hex'), ',' ORDER BY id) FROM invite) AS invite_hashes,
    (SELECT count(*) FROM cost_rate)::int AS costs,
    (SELECT count(*) FROM sales_target)::int AS targets,
    (SELECT count(*) FROM operator_action)::int AS logs,
    (SELECT string_agg(id || ':' || role || ':' || (removed_at IS NULL), ',' ORDER BY id) FROM operator) AS members`
  const before = (await d.sql(countsSql))[0]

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
  const after = (await d.sql(countsSql))[0]
  const same = JSON.stringify(before) === JSON.stringify(after)
  say(
    `\n3. 설정 · 수집 표(부르기 전 · 뒤가 같아야 함):\n    ${countsSql.replace(/\s+/g, " ")}`,
  )
  table([before, after])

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
