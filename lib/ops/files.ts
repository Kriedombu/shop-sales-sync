// 파일로 넣는 곳(결정 8-6 ① · REQ-27 · T-59 · E36 · E37): 올린 파일 · 손 입력 줄을 수집과 **같은 페이지 트랜잭션 규칙**으로
// raw_record에 넣는다 — trigger_log(kind file) + collect_job(kind file) 한 벌을 그 트랜잭션에서 만들고 바로 done.
// 하나라도 틀리면 0줄(검사를 다 통과해야 트랜잭션을 연다) · 같은 줄을 다시 넣으면 고유 제약이 걸러 새 줄 0
import { createHash } from "node:crypto"
import { writeRows } from "../collect/queue.mjs"
import { orderGroups } from "../collect/sources.mjs"
import { addDays, isDay, kstDay, kstStart } from "../collect/time.mjs"
import { FILE_FIELDS, MANUAL_ROWS_LIMIT } from "../data/connections-query"
import type { FieldError } from "../settings/rules"
import { readGrid, text, valueOf, type Cell } from "../settings/sheet"
import {
  invalid,
  isUuid,
  jobEvent,
  logAction,
  notFound,
  ok,
  type OpsResult,
  type Who,
} from "./common"

/** 파일 머리(차례 자유 · 다른 열은 무시). 날짜 · 금액은 반드시 · 줄 키 · 주문 수 · 노출 · 클릭은 고름 */
export const FILE_HEADERS = {
  day: "날짜",
  key: "줄 키",
  amount: "금액",
  orders: "주문 수",
  impressions: "노출",
  clicks: "클릭",
} as const
export const FILE_ROWS_MAX = 2000
export const MANUAL_ROWS_MAX = MANUAL_ROWS_LIMIT
/** 넣을 수 있는 가장 옛날(오늘을 넣어 60일 — 수집 범위와 같음) */
export const FILE_MAX_AGE_DAYS = 60
export const KEY_MAX = 100

type Kind = "sales" | "ad"
export type FileRow = {
  day: string
  key: string
  amountWon: number
  orders?: number
  impressions?: number
  clicks?: number
}
type InRow = Record<string, unknown>
export type FileSheetError =
  "type" | "size" | "read" | "header" | "empty" | "rows"
export type Inserted = {
  triggerId: string
  rows: number
  inserted: number
  deduped: number
}
type Result = OpsResult<Inserted> & { sheet?: FileSheetError; lines?: number[] }

const isCount = (v: unknown) =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1e12

/** 줄 검사(손 입력 · 파일이 같은 규칙). row는 0부터 */
export function checkRows(
  rows: InRow[],
  kind: Kind,
  now = Date.now(),
): { rows: FileRow[] } | { errors: FieldError[] } {
  const today = kstDay(now)
  const oldest = addDays(today, -(FILE_MAX_AGE_DAYS - 1))
  const errors: FieldError[] = []
  const out: FileRow[] = []
  const seen = new Map<string, number>()
  rows.forEach((r, row) => {
    const day = r.day
    if (!isDay(day)) errors.push({ field: "day", code: "format", row })
    else if ((day as string) > today || (day as string) < oldest)
      errors.push({ field: "day", code: "range", row })
    const amount = r.amountWon
    if (typeof amount !== "number" || !Number.isFinite(amount))
      errors.push({ field: "amountWon", code: "format", row })
    else if (!isCount(amount))
      errors.push({ field: "amountWon", code: "range", row })
    const extra = kind === "sales" ? ["orders"] : ["impressions", "clicks"]
    for (const f of extra) {
      const v = r[f]
      if (v === undefined || v === null || v === "") continue
      if (!isCount(v)) errors.push({ field: f, code: "format", row })
    }
    const key = typeof r.key === "string" ? r.key.trim() : ""
    if (r.key !== undefined && r.key !== null && typeof r.key !== "string")
      errors.push({ field: "key", code: "format", row })
    else if ([...key].length > KEY_MAX)
      errors.push({ field: "key", code: "range", row })
    const f: FileRow = {
      day: day as string,
      key,
      amountWon: amount as number,
    }
    for (const x of extra) {
      const v = r[x]
      if (v !== undefined && v !== null && v !== "")
        (f as Record<string, unknown>)[x] = v
    }
    // 날짜 + 줄 키(없으면 날짜 + 줄 내용)로 — 같은 파일 안 같은 날 같은 키(같은 내용 줄 포함)는 두 번 넣지 않음(E36)
    const id = externalId(f)
    if (seen.has(id)) errors.push({ field: "key", code: "duplicate", row })
    else seen.set(id, row)
    out.push(f)
  })
  return errors.length ? { errors } : { rows: out }
}

/** 외부 ID = 날짜 + 줄 키(없으면 날짜 + 정규화한 줄 내용의 해시) */
export function externalId(r: FileRow) {
  // 줄 키는 날짜마다(D-031 — 칸 이름 「행사 이름」처럼 같은 키를 여러 날에 적어도 앞날 줄을 덮어쓰지 않음)
  if (r.key) return `k:${r.day}:${r.key}`
  const norm = JSON.stringify([
    r.day,
    r.amountWon,
    r.orders ?? null,
    r.impressions ?? null,
    r.clicks ?? null,
  ])
  return `d:${r.day}:${createHash("sha256").update(norm).digest("hex").slice(0, 24)}`
}

/** 줄 → 원본 한 줄(수집기와 같은 꼴 — 매출은 「상품 정보 없음」 묶음 하나 · 광고비는 묶음 없음) */
function toRaw(r: FileRow, kind: Kind) {
  const metrics =
    kind === "sales"
      ? r.orders !== undefined
        ? { orders: r.orders }
        : {}
      : { impressions: r.impressions ?? 0, clicks: r.clicks ?? 0 }
  return {
    external_id: externalId(r),
    revision: null,
    revised_at: null,
    settled_on: null,
    occurred_at: null,
    business_day: r.day,
    amount_won: r.amountWon,
    metrics,
    groups: kind === "sales" ? orderGroups(r.amountWon, false, []) : [],
    body: { ...r },
  }
}

/** 파일 → 줄(머리 · 칸). 줄 번호는 사람이 파일에서 보는 번호(머리가 1줄) */
export function fileRowsOf(
  grid: Cell[][],
):
  | { ok: true; rows: InRow[]; lines: number[] }
  | { ok: false; error: "header" | "empty" | "rows" } {
  const head = (grid[0] ?? []).map(text)
  const col = Object.fromEntries(
    Object.entries(FILE_HEADERS).map(([k, h]) => [k, head.indexOf(h)]),
  ) as Record<keyof typeof FILE_HEADERS, number>
  if (col.day < 0 || col.amount < 0) return { ok: false, error: "header" }
  const rows: InRow[] = []
  const lines: number[] = []
  grid.slice(1).forEach((r, i) => {
    if (r.every((c) => text(c) === "")) return
    const num = (k: keyof typeof FILE_HEADERS) => {
      if (col[k] < 0) return undefined
      const v = valueOf(r[col[k]])
      return v === "" ? undefined : v
    }
    rows.push({
      day: text(r[col.day]),
      key: col.key < 0 ? "" : text(r[col.key]),
      amountWon: num("amount"),
      orders: num("orders"),
      impressions: num("impressions"),
      clicks: num("clicks"),
    })
    lines.push(i + 2)
  })
  if (rows.length === 0) return { ok: false, error: "empty" }
  if (rows.length > FILE_ROWS_MAX) return { ok: false, error: "rows" }
  return { ok: true, rows, lines }
}

/** 파일 곳 계정(아니면 null) */
async function fileAccount(who: Who, accountId: unknown) {
  if (!isUuid(accountId)) return null
  const r: { kind: Kind; transport: string }[] = await who.db.$queryRaw`
    SELECT s.kind::text AS kind, s.transport::text AS transport
    FROM source_account a JOIN source s ON s.code = a.source_code WHERE a.id = ${accountId}::uuid`
  return r[0]?.transport === "file" ? { id: accountId, kind: r[0].kind } : null
}

/** 검사를 통과한 줄을 한 트랜잭션으로 넣는다 */
async function insertRows(
  who: Who,
  requestId: string,
  accountId: string,
  kind: Kind,
  rows: FileRow[],
  via: "file" | "manual",
  name: string | null,
): Promise<Inserted> {
  const days = rows.map((r) => r.day).sort()
  const from = new Date(kstStart(days[0]))
  const to = new Date(kstStart(addDays(days[days.length - 1], 1)))
  return who.db.$transaction(async (tx) => {
    const t: { id: string }[] = await tx.$queryRaw`
      INSERT INTO trigger_log (request_id, kind, operator_id, enqueued)
      VALUES (${requestId}, 'file', ${who.operatorId}, 1) RETURNING id::text`
    const triggerId = t[0].id
    const j: { id: string }[] = await tx.$queryRaw`
      INSERT INTO collect_job (account_id, trigger_id, kind, dedupe_key, window_from, window_to, status, lease_no,
        leased_by, started_at)
      VALUES (${accountId}::uuid, ${triggerId}::uuid, 'file', ${`file:${requestId}:${accountId}`}, ${from}, ${to},
        'running', 1, ${`file:${who.operatorId}`}, clock_timestamp())
      RETURNING id::text`
    const job = {
      id: j[0].id,
      account_id: accountId,
      lease_no: 1,
      attempts: 0,
      kind: "file",
      cursor: {},
      window_from: from,
      window_to: to,
    }
    const ctx = {
      tenant: who.tenant,
      requestId,
      workerId: `file:${who.operatorId}`,
    }
    const w = await writeRows(
      tx,
      ctx,
      job,
      0,
      rows.map((r) => toRaw(r, kind)),
    )
    await tx.$executeRaw`
      UPDATE collect_job SET status = 'done', finished_at = clock_timestamp(), lease_until = NULL, leased_by = NULL,
        pages_done = 1, fetched = ${w.data.length}, inserted = ${w.inserted}, deduped = ${w.deduped},
        stale = ${w.v.stale}, conflicts = ${w.v.conflicts}
      WHERE id = ${job.id}::uuid`
    await tx.$executeRaw`
      UPDATE source_account SET watermark = watermark || ${JSON.stringify({
        last_success_at: new Date().toISOString(),
        last_window_to: days[days.length - 1],
      })}::jsonb
      WHERE id = ${accountId}::uuid`
    const detail = {
      via,
      rows: rows.length,
      inserted: w.inserted,
      deduped: w.deduped,
    }
    await jobEvent(tx, who, requestId, job, "file_rows", detail)
    await jobEvent(tx, who, requestId, job, "done")
    await logAction(
      tx,
      who,
      requestId,
      via === "file" ? "file.upload" : "file.rows",
      { accountId, ...detail, ...(name ? { name } : {}) },
    )
    return {
      triggerId,
      rows: rows.length,
      inserted: w.inserted,
      deduped: w.deduped,
    }
  })
}

/** 손 입력(1-200줄 · 줄 번호는 0부터 errors[].row) */
export async function addManualRows(
  who: Who,
  requestId: string,
  input: unknown,
  now = Date.now(),
): Promise<Result> {
  const i = (input ?? {}) as { accountId?: unknown; rows?: unknown }
  const acc = await fileAccount(who, i.accountId)
  if (!acc) return notFound()
  if (
    !Array.isArray(i.rows) ||
    i.rows.length === 0 ||
    i.rows.length > MANUAL_ROWS_MAX ||
    !i.rows.every((r) => r && typeof r === "object")
  )
    return invalid([{ field: "rows", code: "range" }])
  const c = checkRows(i.rows as InRow[], acc.kind, now)
  if ("errors" in c) return invalid(c.errors)
  return ok(
    await insertRows(who, requestId, acc.id, acc.kind, c.rows, "manual", null),
  )
}

/** 파일 올리기(CSV UTF-8 · .xlsx 첫 시트 · 900KB) — 틀린 줄은 파일 줄 번호(lines)와 함께 */
export async function uploadSourceFile(
  who: Who,
  requestId: string,
  accountId: unknown,
  file: { name: string; bytes: Uint8Array },
  now = Date.now(),
): Promise<Result> {
  const acc = await fileAccount(who, accountId)
  if (!acc) return notFound()
  const g = await readGrid(file.name, file.bytes)
  if (!g.ok) return { ...invalid([]), sheet: g.error }
  const f = fileRowsOf(g.grid)
  if (!f.ok) return { ...invalid([]), sheet: f.error }
  const c = checkRows(f.rows, acc.kind, now)
  if ("errors" in c)
    return {
      ...invalid(c.errors),
      lines: c.errors.map((e) => f.lines[e.row ?? 0]),
    }
  return ok(
    await insertRows(
      who,
      requestId,
      acc.id,
      acc.kind,
      c.rows,
      "file",
      file.name,
    ),
  )
}

/** 종류마다 읽는 머리(그 밖의 머리는 「넣지 않음」) */
const FIELDS: Record<Kind, readonly (keyof typeof FILE_HEADERS)[]> = FILE_FIELDS

/** 미리 보기 첫 줄 수 */
export const PREVIEW_LINES = 5

export type FilePreview = {
  /** 파일 머리마다 넣을 칸(없으면 넣지 않음) */
  head: { header: string; field: keyof typeof FILE_HEADERS | null }[]
  /** 머리 · 줄 수 문제(있으면 넣을 수 없음) */
  sheet: "header" | "empty" | "rows" | null
  /** 넣을 줄(빈 줄 뺌) */
  total: number
  /** 첫 다섯 줄 — 파일 줄 번호 · 칸 글 그대로 */
  sample: {
    line: number
    cells: Partial<Record<keyof typeof FILE_HEADERS, string>>
  }[]
  /** 틀린 줄(E36 · E37) — 파일 줄 번호 · 칸 · 까닭 코드 */
  errors: { line: number; field: string; code: string }[]
}

/**
 * 파일 미리 보기(SC-6.5 ② 머리 확인 · 미리 보기 — 넣지 않음 · 기록 0): uploadSourceFile과 같은 읽기 · 검사.
 * 읽지 못함(꼴 · 크기 · 읽기)은 INVALID + sheet · 머리 · 줄 수 문제는 preview.sheet
 */
export async function previewSourceFile(
  who: Who,
  accountId: unknown,
  file: { name: string; bytes: Uint8Array },
  now = Date.now(),
): Promise<OpsResult<FilePreview> & { sheet?: FileSheetError }> {
  const acc = await fileAccount(who, accountId)
  if (!acc) return notFound()
  const g = await readGrid(file.name, file.bytes)
  if (!g.ok) return { ...invalid([]), sheet: g.error }
  const fields = FIELDS[acc.kind]
  const head = (g.grid[0] ?? []).map(text).map((header) => {
    const hit = fields.find((k) => FILE_HEADERS[k] === header)
    return { header, field: hit ?? null }
  })
  const f = fileRowsOf(g.grid)
  if (!f.ok)
    return ok({
      head,
      sheet: f.error,
      total: 0,
      sample: [],
      errors: [],
    })
  const sample = f.rows.slice(0, PREVIEW_LINES).map((r, i) => ({
    line: f.lines[i],
    cells: Object.fromEntries(
      fields.map((k) => {
        const v = r[k === "amount" ? "amountWon" : k]
        return [k, v === undefined || v === null ? "" : String(v)]
      }),
    ),
  }))
  const c = checkRows(f.rows, acc.kind, now)
  return ok({
    head,
    sheet: null,
    total: f.rows.length,
    sample,
    errors:
      "errors" in c
        ? c.errors.map((e) => ({
            line: f.lines[e.row ?? 0],
            field: e.field === "amountWon" ? "amount" : e.field,
            code: e.code,
          }))
        : [],
  })
}

/** 견본 파일(SC-6.5 「견본 파일 내려받기」) — 머리는 종류의 칸 그대로 · 줄은 어제 · 그제(오늘 기준 60일 안이라 그대로 올려도 들어감) */
export function fileSample(kind: Kind, today: string) {
  const d1 = addDays(today, -1)
  const d2 = addDays(today, -2)
  const fields = FIELDS[kind]
  const rows =
    kind === "sales"
      ? [
          [d2, "매장-성수", 1250000, 42],
          [d1, "매장-성수", 980000, 35],
          [d1, "팝업-판교", 430000, 12],
        ]
      : [
          [d2, "전단-12월", 150000, 12000, 340],
          [d1, "전단-12월", 120000, 9800, 290],
        ]
  return {
    sheet: kind === "sales" ? "매출" : "광고비",
    headers: fields.map((k) => FILE_HEADERS[k]),
    rows,
  }
}
