"use client"
// SC-6.6 손 입력 — W8 시안 ManualSian(SC-7 비용 편집 표와 같은 꼴 — 줄 넣는 표 · 줄 더하기 · 틀린 칸은 그 칸 아래)
// 칸보다 좁으면 줄마다 작은 양식으로 쌓는다(S7-3 · 결정 D-023과 같은 규칙) · 줄 빼기는 줄 끝 단추
// 넣기: 하나라도 틀리면 0줄(쓰기 층 addManualRows) — 틀린 칸은 그 칸 아래 + 머리 아래 오류 요약
// 조회자: 표 읽기만 · 줄 더하기 · 넣기 비활성 + 「관리자만 할 수 있습니다」
import { useRef, useState, useTransition } from "react"
import {
  Alert,
  Button,
  EditableTable,
  EmptyState,
  ErrorSummary,
  Field,
  FormPage,
  FormSection,
  Stack,
  useWidth,
  type EditableColumn,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import {
  FILE_FIELDS,
  MANUAL_ROWS_LIMIT,
  type FileField,
} from "@/lib/data/connections-query"
import { addRows } from "../../actions"
import type { FileConn } from "../file-conn"
import { FileGate, FileLoading } from "../file-gate"

const C = COPY.screens.connections
const M = C.manual
const U = C.uploadFlow

type Row = { id: string } & Partial<Record<FileField, string>>
/** 칸 오류 — 줄 ID → 칸 → 글 */
type Errs = Record<string, Partial<Record<FileField, string>>>
type Done = { rows: number; inserted: number; deduped: number }

const MIN: Record<FileField, number> = {
  day: 140,
  key: 200,
  amount: 140,
  orders: 110,
  impressions: 110,
  clicks: 110,
}
const NUMERIC: FileField[] = ["amount", "orders", "impressions", "clicks"]
const OPTIONAL: FileField[] = ["key", "orders", "impressions", "clicks"]

let seq = 0
const newRow = (day: string): Row => ({ id: `n${++seq}`, day })

/** 숫자 칸 글 → 수(쉼표 · 띄어쓰기는 뺌) · 빈 고름 칸은 undefined · 숫자가 아니면 NaN */
const num = (v: string | undefined) => {
  const t = (v ?? "").replace(/[,\s]/g, "")
  if (t === "") return undefined
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN
}

export function ManualView({
  viewer,
  conn,
  today,
}: {
  viewer: boolean
  conn: FileConn | null | { error: true }
  today: string
}) {
  if (conn === null || "error" in conn || !conn.file)
    return <FileGate conn={conn} title={M.title(C.detail.title)} />
  return <ManualForm viewer={viewer} conn={conn} today={today} />
}

function ManualForm({
  viewer,
  conn,
  today,
}: {
  viewer: boolean
  conn: FileConn
  today: string
}) {
  const fields = FILE_FIELDS[conn.kind]
  const [rows, setRows] = useState<Row[]>(() => [newRow(today)])
  const [errs, setErrs] = useState<Errs>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const [saving, start] = useTransition()
  const box = useRef<HTMLDivElement>(null)
  const width = useWidth(box)
  const tableMin = fields.reduce((a, k) => a + MIN[k] + 16, 0) + 120
  const narrow = width > 0 && width < tableMin

  const columns: EditableColumn[] = fields.map((k) => ({
    id: k,
    label: M.cols[k],
    kind: NUMERIC.includes(k) ? "number" : "text",
    minWidth: MIN[k],
    ...(NUMERIC.includes(k) ? { isNumeric: true } : {}),
  }))
  const set = (id: string, k: FileField, v: string) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)))
    setErrs((e) =>
      e[id]?.[k] ? { ...e, [id]: { ...e[id], [k]: undefined } } : e,
    )
    setDone(null)
  }
  const remove = (id: string) => {
    setRows((rs) => rs.filter((r) => r.id !== id))
    setErrs((e) => {
      const { [id]: _drop, ...rest } = e
      void _drop
      return rest
    })
  }
  const add = () => {
    setRows((rs) => [...rs, newRow(rs[rs.length - 1]?.day ?? today)])
    setDone(null)
  }

  const submit = () =>
    start(async () => {
      setFormError(null)
      if (rows.length === 0) return setFormError(M.none)
      // 숫자 칸은 화면에서 먼저 — 「2백만」처럼 숫자가 아니면 그 칸 아래
      const local: Errs = {}
      const input = rows.map((r) => {
        const out: Record<string, unknown> = {
          day: (r.day ?? "").trim(),
          key: (r.key ?? "").trim(),
        }
        for (const k of NUMERIC) {
          if (!fields.includes(k as never)) continue
          const n = num(r[k])
          if (Number.isNaN(n)) local[r.id] = { ...local[r.id], [k]: M.number }
          out[k === "amount" ? "amountWon" : k] =
            k === "amount" && n === undefined ? null : n
        }
        return out
      })
      if (Object.keys(local).length > 0) return setErrs(local)
      const r = await addRows({ accountId: conn.id, rows: input })
      if (r.ok) {
        setDone(r.data)
        setErrs({})
        setRows([newRow(today)])
        return
      }
      const list = (
        r as { errors?: { field: string; code: string; row?: number }[] }
      ).errors
      if (r.code === "INVALID" && list?.length) {
        const by: Errs = {}
        for (const e of list) {
          if (e.row === undefined) continue
          const row = rows[e.row]
          if (!row) continue
          const k = (e.field === "amountWon" ? "amount" : e.field) as FileField
          by[row.id] = {
            ...by[row.id],
            [k]: U.why[`${k}:${e.code}`] ?? U.whyOther,
          }
        }
        if (Object.keys(by).length > 0) return setErrs(by)
      }
      setFormError(r.message)
    })

  const bad = rows.flatMap((r, i) =>
    fields
      .filter((k) => errs[r.id]?.[k])
      .map((k) => ({
        key: `${r.id}-${k}`,
        label: M.cell(i + 1, U.fields[k]),
        message: errs[r.id]?.[k] as string,
        href: "#manual-rows",
      })),
  )
  const full = rows.length >= MANUAL_ROWS_LIMIT

  const notice = viewer ? (
    <Alert
      tone="info"
      title={C.viewer.title}
      description={C.viewer.description(C.detail.viewerWhatFile)}
    />
  ) : bad.length > 0 ? (
    <ErrorSummary title={M.bad(bad.length)} items={bad} />
  ) : formError ? (
    <Alert
      tone="danger"
      title={M.error}
      description={formError === M.none ? M.none : M.errorHelp}
      live="alert"
    />
  ) : done ? (
    <Alert
      tone="success"
      title={M.done(done.inserted, done.deduped)}
      description={M.doneHelp}
      live="status"
    />
  ) : undefined

  return (
    <form
      aria-label={M.title(conn.name)}
      method="post"
      onSubmit={(e) => {
        e.preventDefault()
        if (!viewer) submit()
      }}
    >
      <FormPage
        layout="one"
        width="wide"
        header={{ title: M.title(conn.name), description: M.description }}
        {...(viewer
          ? {}
          : {
              primaryAction: {
                label: M.submit,
                type: "submit" as const,
                isPending: saving,
              },
            })}
        secondaryActions={[{ label: U.back, href: `/connections/${conn.id}` }]}
        notice={notice}
      >
        <div ref={box} id="manual-rows">
          {narrow ? (
            rows.length === 0 ? (
              <EmptyState variant="line" title={M.empty} />
            ) : (
              <Stack gap="section">
                {rows.map((r, i) => (
                  <FormSection
                    key={r.id}
                    title={M.rowName(i + 1)}
                    headingLevel={3}
                  >
                    {fields.map((k) => (
                      <Field
                        key={k}
                        label={M.cols[k]}
                        value={r[k] ?? ""}
                        onChange={(v) => set(r.id, k, v)}
                        isDisabled={viewer}
                        isRequired={!OPTIONAL.includes(k)}
                        width="half"
                        {...(NUMERIC.includes(k)
                          ? { inputMode: "numeric" as const }
                          : {})}
                        {...(errs[r.id]?.[k]
                          ? { isInvalid: true, errorMessage: errs[r.id]?.[k] }
                          : {})}
                      />
                    ))}
                    <span>
                      <Button
                        variant="outline"
                        isDisabled={viewer}
                        onPress={() => remove(r.id)}
                      >
                        {M.removeName(i + 1)}
                      </Button>
                    </span>
                  </FormSection>
                ))}
              </Stack>
            )
          ) : (
            <EditableTable
              label={M.table}
              columns={columns}
              rows={rows.map((r, i) => ({
                id: r.id,
                name: M.rowName(i + 1),
                cells: Object.fromEntries(
                  fields.map((k) => [
                    k,
                    {
                      value: r[k] ?? "",
                      ...(errs[r.id]?.[k]
                        ? {
                            status: "danger" as const,
                            message: errs[r.id]?.[k],
                          }
                        : {}),
                    },
                  ]),
                ),
              }))}
              onChange={(id, col, v) => set(id, col as FileField, v)}
              {...(viewer
                ? { isReadOnly: true }
                : { rowAction: { label: M.remove }, onSubmitRow: remove })}
              empty={<EmptyState variant="line" title={M.empty} />}
            />
          )}
        </div>
        <span>
          <Button variant="outline" isDisabled={viewer || full} onPress={add}>
            {M.add}
          </Button>
        </span>
        {full ? <small>{M.max(MANUAL_ROWS_LIMIT)}</small> : null}
      </FormPage>
    </form>
  )
}

/** 불러오는 중(loading.tsx) */
export function ManualLoading() {
  return <FileLoading title={C.detail.title} label={C.detail.loading} />
}
