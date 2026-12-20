#!/usr/bin/env node
// 재현 장면(먼저 순서 9 · D-037) — 사고 스위치를 켜고 수집한 뒤 로그(사건 줄 추적 칸) · 데이터(직접 쓴 SQL) · 화면(Puppeteer 캡처)을 남긴다.
// 이 파일이 놓인 트리(옛 꼴 worktree 또는 지금 코드)의 빌드한 앱을 모의 서버로 띄우고, 수집기도 그 트리의 코드로 돈다(scripts/demo/kit.mjs).
// 쓰는 법: node scripts/repro/scenario.mjs <duplicate|missing|late-amount|auth-stop> <old|new> <결과 JSON> <화면 폴더>
// 결과 JSON: { incident: 사고가 났는지, summary: 요약 줄, shots: 화면 파일 } — 판정은 run.mjs가 한다(옛 꼴은 사고가 나야 · 지금 코드는 나지 않아야)
import { createHmac, randomBytes } from "node:crypto"
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer"
import { enqueue } from "../../lib/collect/queue.mjs"
import {
  buildActions,
  callAction,
  login,
  startDemo,
  windowAgo,
} from "../demo/kit.mjs"
import { fullShot } from "../lib/full-shot.mjs"

const [NAME = "", LABEL = "", OUT = "", SHOT_DIR = ""] = process.argv.slice(2)
const SCENES = ["duplicate", "missing", "late-amount", "auth-stop"]
if (!SCENES.includes(NAME) || !["old", "new"].includes(LABEL) || !OUT) {
  console.error(
    `쓰는 법: scenario.mjs <${SCENES.join("|")}> <old|new> <결과 JSON> <화면 폴더>`,
  )
  process.exit(2)
}
const TAG = LABEL === "old" ? "옛꼴" : "지금"

/** @type {string[]} */
const summary = []
/** @type {string[]} */
const shots = []
const log = (/** @type {string} */ s) => console.log(s)
const note = (/** @type {string} */ s) => {
  log(s)
  summary.push(s)
}

const d = await startDemo(LABEL === "old" ? 3997 : 3998)
const browser = await puppeteer.launch({ headless: true })
const sid = (await login(d.base, "demo-a")).split("=").slice(1).join("=")

/** 화면 한 장(1280 폭 · 관리자) */
async function shot(/** @type {string} */ path, /** @type {string} */ what) {
  const page = await browser.newPage()
  try {
    await page.setViewport({ width: 1280, height: 900 })
    await page.setCookie({
      name: "__Host-sid",
      value: sid,
      domain: "127.0.0.1",
      path: "/",
      secure: true,
      httpOnly: true,
    })
    await page.goto(`${d.base}${path}`, { waitUntil: "networkidle0" })
    const file = join(SHOT_DIR, `${NAME}-${TAG}-${what}.png`)
    await fullShot(page, { path: file, type: "png" })
    shots.push(`docs/repro/${NAME}-${TAG}-${what}.png (${path})`)
  } finally {
    await page.close()
  }
}

/** 로그 — 작업 하나의 사건 줄(추적 칸 아홉). 전체는 기록 파일 · 요약에는 사건 차례만 */
async function trace(/** @type {string} */ jobId, /** @type {string} */ what) {
  const rows = await d.sql(
    `SELECT to_char(occurred_at AT TIME ZONE 'Asia/Seoul', 'HH24:MI:SS.MS') AS at, type::text AS type, request_id,
       tenant, left(job_id::text, 8) AS job, lease_no, error_type, attempts,
       to_char(recovered_at AT TIME ZONE 'Asia/Seoul', 'HH24:MI:SS') AS recovered,
       detail->>'deduped' AS deduped, detail->'notes' AS notes
     FROM job_event WHERE job_id = $1 ORDER BY occurred_at, id`,
    [jobId],
  )
  log(
    `  로그 ${what} (작업 ${jobId.slice(0, 8)}) — 발생 시각 · 사건 · 요청 ID · 고객사 · 작업 · 임대 번호 · 오류 유형 · 재시도 · 복구 시각:`,
  )
  for (const r of rows)
    log(
      `    ${r.at} ${r.type} ${r.request_id} ${r.tenant} ${r.job} 임대 ${r.lease_no} ${r.error_type ?? "-"} 재시도 ${r.attempts} 복구 ${r.recovered ?? "-"}${r.deduped ? ` 중복 ${r.deduped}` : ""}${r.notes && r.notes.length ? ` 표시 ${JSON.stringify(r.notes)}` : ""}`,
    )
  const seq = rows.map(
    (r) =>
      `${r.type}${r.error_type ? `(${r.error_type})` : ""}${Number(r.deduped) > 0 ? `[중복 ${r.deduped}]` : ""}`,
  )
  note(`  로그 ${what}: ${seq.join(" → ") || "(사건 없음)"}`)
}

/** 데이터 — 쓴 SQL과 결과(기록 파일에 SQL · 요약에 결과) */
async function data(
  /** @type {string} */ what,
  /** @type {string} */ sql,
  /** @type {unknown[]} */ params = [],
) {
  const rows = await d.sql(sql, params)
  log(
    `  데이터 ${what}:\n    ${sql.replace(/\s+/g, " ")}${params.length ? ` -- ${JSON.stringify(params)}` : ""}`,
  )
  for (const r of rows) log(`    ${JSON.stringify(r)}`)
  note(
    `  데이터 ${what}: ${rows.map((r) => JSON.stringify(r)).join(" ") || "(0줄)"}`,
  )
  return rows
}

/** 작업 하나(브랜드 b1의 그 곳) — 기간을 주지 않으면 수집기의 기본 기간 */
async function jobOf(
  /** @type {string} */ source,
  /** @type {"manual" | "recollect"} */ kind,
  /** @type {{ from: Date, to: Date } | undefined} */ win = undefined,
) {
  const r = await enqueue(d.db, {
    kind,
    requestId: `repro-${NAME}-${kind}-${source}-${randomBytes(3).toString("hex")}`,
    accountIds: [await d.accountId(source)],
    ...(win ? { window: win } : {}),
  })
  // 지금 수집은 계정마다 하나만 돎 — 앞 장면의 작업이 남아 있으면 새 작업이 없다(장면을 잘못 짠 것이므로 멈춤)
  if (!r.jobIds[0])
    throw new Error(
      `${source} ${kind} 작업이 생기지 않음(돌고 있는 작업 ${r.runningIds.join(" · ") || "없음"} · 건너뜀 ${JSON.stringify(r.skipped)})`,
    )
  return /** @type {string} */ (r.jobIds[0])
}

/** 장면 한 걸음이 끝나지 않은 작업을 남겼으면(옛 꼴에서 흔함) 기록에 적고 닫는다 — 다음 걸음의 작업이 생기게 */
async function closeLeft(/** @type {string} */ id, /** @type {string} */ what) {
  const s = await job(id)
  if (["done", "failed_final", "cancelled"].includes(s.status)) return
  note(
    `  ${what}: 작업이 ${s.status}로 남음(시도 ${s.attempts}) → 다음 걸음을 위해 닫음`,
  )
  await d.sql(
    "UPDATE collect_job SET status = 'cancelled', finished_at = clock_timestamp(), lease_until = NULL, leased_by = NULL WHERE id = $1",
    [id],
  )
}
const job = async (/** @type {string} */ id) =>
  (
    await d.sql(
      "SELECT status::text, attempts, last_error_type, pages_done, fetched, inserted, deduped, stale, conflicts, cursor FROM collect_job WHERE id = $1",
      [id],
    )
  )[0]
const runAll = async () => {
  for (let i = 0; i < 20; i++) {
    const r = await d.run()
    if (
      !r ||
      (
        await d.sql(
          "SELECT 1 FROM collect_job WHERE status IN ('queued', 'running') AND next_run_at <= clock_timestamp()",
        )
      ).length === 0
    )
      return
  }
}
/** 따라잡기: 같은 기간을 다시 받아 새로 들어간 줄 수(0이어야 앞 작업이 빠짐없이 받음) */
async function catchUp(
  /** @type {string} */ source,
  /** @type {{ from: Date, to: Date }} */ win,
) {
  const id = await jobOf(source, "recollect", win)
  await runAll()
  return /** @type {number} */ ((await job(id)).inserted)
}

/** 모의몰 O 목록을 HTTP로 끝까지(겹치지 않고 — 받은 뒤의 최종 목록을 보는 용도) */
async function mallOIds(/** @type {{ from: Date, to: Date }} */ win) {
  const acc = await d.accountId("mall-o")
  const cred = (
    await d.sql(
      "SELECT client_id, secret FROM source_credential WHERE account_id = $1",
      [acc],
    )
  )[0]
  const kst = (/** @type {Date} */ t) =>
    new Date(t.getTime() + 9 * 3600000).toISOString().slice(0, 10)
  const q = `date_from=${kst(win.from)}&date_to=${kst(new Date(win.to.getTime() - 86400000))}`
  /** @type {string[]} */
  const ids = []
  for (let offset = 0; ; offset += 100) {
    const query = `${q}&offset=${offset}&limit=100`
    const path = "/mock/mall-o/settlements"
    const ts = Math.floor(Date.now() / 1000)
    const sig = createHmac("sha256", cred.secret)
      .update(`${ts}\nGET\n${path}\n${query}`)
      .digest("hex")
    const r = await fetch(`${d.base}${path}?${query}`, {
      headers: {
        "X-Mo-Key": cred.client_id,
        "X-Mo-Timestamp": String(ts),
        "X-Mo-Signature": sig,
      },
    })
    if (r.status !== 200) throw new Error(`모의몰 O ${r.status}`)
    const b = /** @type {any} */ (await r.json())
    ids.push(...b.rows.map((/** @type {any} */ x) => String(x.settle_no)))
    if (offset + 100 >= b.total) return ids
  }
}

// ── 사고 넷 ──

async function duplicate() {
  const accs = [await d.accountId("mall-p"), await d.accountId("mall-c")]
  const w = windowAgo(6, 1)
  note(
    "1. 모의몰 P 끼어듦(F09) · 모의몰 C 같은 페이지 다시(F06)를 켜고 엿새치 받기 → 같은 기간 다시 수집(겹쳐 받기)",
  )
  await d.fault("mall-p", "shift_insert")
  await d.fault("mall-c", "repeat_page")
  const jp = await jobOf("mall-p", "manual", w)
  const jc = await jobOf("mall-c", "manual", w)
  await runAll()
  const jr = await jobOf("mall-p", "recollect", w)
  await runAll()
  await trace(jp, "P 첫 수집")
  await trace(jc, "C 첫 수집")
  await trace(jr, "P 다시 수집")
  const dup = await data(
    "같은 원본(외부 ID + 내용)이 두 번 이상 든 줄",
    `SELECT count(*)::int AS dup_groups, coalesce(sum(n - 1), 0)::int AS extra_rows FROM (
       SELECT count(*) AS n FROM raw_record WHERE account_id = ANY($1::uuid[])
       GROUP BY account_id, external_id, md5(body::text) HAVING count(*) > 1) x`,
    [accs],
  )
  const tot = await data(
    "집계 합계와 지금 판 합계(외부 ID마다 한 번)",
    `SELECT (SELECT coalesce(sum(amount_won), 0) FROM daily_total WHERE account_id = ANY($1::uuid[]))::bigint::text AS daily_total,
       (SELECT coalesce(sum(amount_won), 0) FROM current_version WHERE account_id = ANY($1::uuid[]))::bigint::text AS current_version`,
    [accs],
  )
  await shot("/collect", "collect")
  await shot("/", "sales")
  const extra = dup[0].extra_rows
  const over = BigInt(tot[0].daily_total) - BigInt(tot[0].current_version)
  note(
    `판정 재료: 두 번 든 원본 ${extra}줄 · 집계가 지금 판보다 ${over.toLocaleString("ko-KR")}원 많음`,
  )
  return extra > 0 || over !== 0n
}

async function missing() {
  const acc = await d.accountId("mall-o")
  note(
    "1. 모의몰 O 경계 밀림 5건(F10) — 첫 페이지 뒤 정산 5건이 빠져 목록이 당겨짐",
  )
  const w1 = windowAgo(42, 39)
  await d.fault("mall-o", "shift_remove")
  const j1 = await jobOf("mall-o", "manual", w1)
  await runAll()
  await trace(j1, "O 5건")
  const final1 = await mallOIds(w1)
  const miss1 = await data(
    "끝난 뒤 목록에 있는데 받지 못한 건(5건)",
    `SELECT count(*)::int AS missing FROM unnest($2::text[]) f(id)
     WHERE NOT EXISTS (SELECT 1 FROM raw_record r WHERE r.account_id = $1 AND r.external_id = f.id)`,
    [acc, final1],
  )
  note("2. 같은 사고 30건(F10 many) — 겹침 20으로는 못 막음 → 알렸나")
  const w2 = windowAgo(50, 47)
  await d.fault("mall-o", "shift_remove", "many")
  const j2 = await jobOf("mall-o", "manual", w2)
  await runAll()
  await trace(j2, "O 30건")
  const final2 = await mallOIds(w2)
  const miss2 = await data(
    "끝난 뒤 목록에 있는데 받지 못한 건(30건) · 「빠졌을 수 있음」 사건 수",
    `SELECT (SELECT count(*) FROM unnest($2::text[]) f(id)
       WHERE NOT EXISTS (SELECT 1 FROM raw_record r WHERE r.account_id = $1 AND r.external_id = f.id))::int AS missing,
       (SELECT count(*) FROM job_event WHERE job_id = $3 AND type = 'possible_gap')::int AS gap_events`,
    [acc, final2, j2],
  )
  note("3. 모의몰 P 일부 구간만 응답(F04) — 응답이 기간 가운데까지만 덮음")
  const w3 = windowAgo(6, 1)
  await d.fault("mall-p", "partial_range")
  const j3 = await jobOf("mall-p", "manual", w3)
  await runAll()
  await trace(j3, "P 일부 구간")
  const caught = await catchUp("mall-p", w3)
  note(
    `  데이터 같은 기간을 다시 받아 새로 들어간 줄(앞 작업이 놓친 것): ${caught}`,
  )
  await shot("/collect", "collect")
  await shot(`/collect/jobs/${j3}`, "events")
  const silent = miss2[0].missing > 0 && miss2[0].gap_events === 0
  note(
    `판정 재료: 5건 사고에서 빠짐 ${miss1[0].missing} · 30건 사고에서 알리지 않은 빠짐 ${silent ? miss2[0].missing : 0} · 일부 구간에서 놓친 줄 ${caught}`,
  )
  return miss1[0].missing > 0 || silent || caught > 0
}

async function lateAmount() {
  const accC = await d.accountId("mall-c")
  const accP = await d.accountId("mall-p")
  const wide = windowAgo(10, -1)
  note(
    "1. 열흘치를 받아 둔 뒤 모의몰 O 며칠 뒤 바뀌는 정산(F07 — 2-5일 전 3건) → 예약과 같은 기본 기간으로 수집",
  )
  for (const s of ["mall-o", "mall-c", "mall-p"]) await jobOf(s, "manual", wide)
  await runAll()
  await d.fault("mall-o", "revise_amounts")
  const j1 = await jobOf("mall-o", "manual")
  await runAll()
  await trace(j1, "O 기본 기간")
  await data(
    "기본 기간으로 넣은 작업의 기간(한국 날짜)",
    `SELECT to_char(window_from AT TIME ZONE 'Asia/Seoul', 'MM-DD') AS from_day,
       to_char(window_to AT TIME ZONE 'Asia/Seoul', 'MM-DD') AS to_day FROM collect_job WHERE id = $1`,
    [j1],
  )
  const missed = await catchUp("mall-o", windowAgo(6, -1))
  note(
    `  데이터 같은 이레를 다시 받아 새로 들어간 고친 정산(앞 수집이 놓친 것): ${missed}`,
  )

  note(
    "2. 모의몰 C 정산을 고친 뒤 받고(F07) → 고치기 전 판이 늦게 도착(F08 옛 응답)",
  )
  const w = windowAgo(6, 1)
  await d.fault("mall-c", "revise_amounts")
  await jobOf("mall-c", "recollect", w)
  await runAll()
  await d.sql(
    "CREATE TEMP TABLE IF NOT EXISTS repro_before AS SELECT external_id, amount_won FROM current_version WHERE account_id = $1",
    [accC],
  )
  await d.fault("mall-c", "stale_read")
  const j2 = await jobOf("mall-c", "recollect", w)
  await runAll()
  await trace(j2, "C 옛 응답")
  const back = await data(
    "옛 응답 뒤 지금 판 금액이 바뀐 줄(0이어야 함 — 옛 판은 원본에만) · 작업의 stale",
    `SELECT (SELECT count(*) FROM current_version cv JOIN repro_before b USING (external_id)
       WHERE cv.account_id = $1 AND cv.amount_won <> b.amount_won)::int AS reverted,
       (SELECT stale FROM collect_job WHERE id = $2) AS stale`,
    [accC, j2],
  )

  note("3. 모의몰 P 같은 수정 버전인데 금액이 다름(F11)")
  await d.sql(
    "CREATE TEMP TABLE IF NOT EXISTS repro_before_p AS SELECT external_id, amount_won FROM current_version WHERE account_id = $1",
    [accP],
  )
  await d.fault("mall-p", "same_rev_diff")
  const j3 = await jobOf("mall-p", "recollect", w)
  await runAll()
  await trace(j3, "P 같은 판 다른 내용")
  const silent = await data(
    "확인 없이 금액이 바뀐 줄 · 「확인 필요」 줄",
    `SELECT (SELECT count(*) FROM current_version cv JOIN repro_before_p b USING (external_id)
       WHERE cv.account_id = $1 AND cv.amount_won <> b.amount_won)::int AS silently_changed,
       (SELECT count(*) FROM version_conflict WHERE account_id = $1)::int AS checks`,
    [accP],
  )
  await shot("/collect", "collect")
  await shot("/", "sales")
  note(
    `판정 재료: 놓친 고친 정산 ${missed} · 옛 판으로 되돌아간 줄 ${back[0].reverted} · 확인 없이 덮인 줄 ${silent[0].silently_changed}`,
  )
  return missed > 0 || back[0].reverted > 0 || silent[0].silently_changed > 0
}

async function authStop() {
  const acc = await d.accountId("ad-m")
  const cred = (
    await d.sql(
      "SELECT client_id, secret FROM source_credential WHERE account_id = $1",
      [acc],
    )
  )[0]
  note("1. 모의 매체 M 인증 만료(F01) — 받는 중 토큰이 끝남")
  await d.fault("ad-m", "expire_token")
  const j1 = await jobOf("ad-m", "manual", windowAgo(3, 1))
  await d.run()
  await trace(j1, "M 만료")
  const s1 = await job(j1)
  note(
    `  데이터 작업: ${s1.status} · 시도 ${s1.attempts} · 마지막 오류 ${s1.last_error_type ?? "-"}`,
  )
  await closeLeft(j1, "M 만료")

  note(
    "2. 한 쪽 받은 뒤 연결 정보가 틀어짐(비밀이 다른 곳에서 바뀜) — 저절로 멈춤 기준 1번",
  )
  await d.sql(
    "UPDATE source_account SET auto_pause_threshold = 1 WHERE id = $1",
    [acc],
  )
  const wide = windowAgo(10, 1)
  const j2 = await jobOf("ad-m", "manual", wide)
  await d.run({ pages: 1 })
  const saved = (await job(j2)).cursor
  await d.sql(
    "UPDATE source_credential SET secret = 'rotated-elsewhere', access_token = NULL, access_expires_at = NULL WHERE account_id = $1",
    [acc],
  )
  // 재시도 대기를 기다리지 않고 바로 다시(끝내 실패가 될 때까지 — 옛 꼴은 다섯 번)
  for (let i = 0; i < 6; i++) {
    await d.sql(
      "UPDATE collect_job SET next_run_at = clock_timestamp() WHERE id = $1 AND status = 'retry_wait'",
      [j2],
    )
    await d.run()
    if ((await job(j2)).status === "failed_final") break
  }
  await trace(j2, "M 연결 정보 틀림")
  const failed = await job(j2)
  const alerts = await data(
    "끝내 실패 뒤: 작업 · 알림 · 연결 멈춤",
    `SELECT (SELECT status::text FROM collect_job WHERE id = $2) AS status,
       (SELECT attempts FROM collect_job WHERE id = $2) AS attempts,
       (SELECT count(*) FROM notification WHERE subject->>'job' = $2::text)::int AS alerts,
       (SELECT pause_reason::text FROM source_account WHERE id = $1) AS paused`,
    [acc, j2],
  )
  await shot(`/connections/${acc}`, "connection")
  await shot("/notifications", "notifications")

  note(
    "3. 맞는 비밀로 다시 연결(화면의 「다시 연결」과 같은 Server Action) → 이어 받기",
  )
  const actions = buildActions()
  const reconnect = actions.find((a) => a.name === "reconnect")
  if (!reconnect) throw new Error("빌드에 reconnect 액션이 없음")
  const res = await callAction(
    d.base,
    reconnect,
    [{ accountId: acc, clientId: cred.client_id, secret: cred.secret }],
    `__Host-sid=${sid}`,
  )
  log(`  다시 연결 응답: ${res.slice(0, 200).replace(/\s+/g, " ")}`)
  await runAll()
  await trace(j2, "M 다시 연결 뒤")
  const after = await job(j2)
  // 다시 돌리기(다시 연결) 사건 뒤 첫 페이지가 저장된 커서에서 시작했나
  const evs = await d.sql(
    "SELECT type::text AS type, detail->'before' AS before FROM job_event WHERE job_id = $1 ORDER BY occurred_at, id",
    [j2],
  )
  const rerunAt = evs.findIndex((e) => e.type === "rerun")
  const firstAfter =
    rerunAt < 0 ? null : evs.slice(rerunAt).find((e) => e.type === "page_done")
  const sameCursor =
    firstAfter !== null &&
    firstAfter !== undefined &&
    JSON.stringify(firstAfter.before) === JSON.stringify(saved)
  await data(
    "다시 연결 뒤 작업 · 연결",
    `SELECT (SELECT status::text FROM collect_job WHERE id = $2) AS status,
       (SELECT pages_done FROM collect_job WHERE id = $2) AS pages_done,
       (SELECT pause_reason::text FROM source_account WHERE id = $1) AS paused`,
    [acc, j2],
  )
  const caught = await catchUp("ad-m", wide)
  note(
    `  데이터 같은 기간을 다시 받아 새로 들어간 줄(멈춘 뒤 받지 못한 것): ${caught}`,
  )
  await shot(`/collect/jobs/${j2}`, "events")
  note(
    `판정 재료: 만료 작업 ${s1.status} · 틀린 연결 정보 시도 ${failed.attempts}번 · 알림 ${alerts[0].alerts} · 멈춤 ${alerts[0].paused ?? "없음"} · 다시 연결 뒤 ${after.status}(멈춘 커서에서 ${sameCursor ? "이어 받음" : "아님"}) · 빠진 줄 ${caught} · 앞서 저장된 커서 ${JSON.stringify(saved).slice(0, 60)}`,
  )
  return (
    s1.status !== "done" ||
    failed.attempts > 1 ||
    alerts[0].alerts === 0 ||
    alerts[0].paused === null ||
    after.status !== "done" ||
    caught > 0
  )
}

let incident = false
try {
  note(
    `장면 ${NAME} · ${LABEL === "old" ? "옛 꼴" : "지금 코드"} · 모의 서버 ${d.base} · DB sss_demo_a`,
  )
  incident =
    NAME === "duplicate"
      ? await duplicate()
      : NAME === "missing"
        ? await missing()
        : NAME === "late-amount"
          ? await lateAmount()
          : await authStop()
  note(`→ ${incident ? "사고가 남" : "사고가 나지 않음"}`)
  writeFileSync(OUT, JSON.stringify({ incident, summary, shots }, null, 2))
} finally {
  await browser.close()
  await d.stop()
}
process.exit(0)
