"use client"
// SC-6.5 파일 올리기 — W8 시안 UploadSian(FormPage one · wide · 가로 단계 셋 · 끌어 놓기 · 머리 확인 W8-12 1안 · 미리 보기 · 틀린 줄)
// 파일을 고르면 서버가 넣지 않고 읽어 머리 · 첫 다섯 줄 · 틀린 줄을 돌려준다 → 「넣기」는 틀린 줄이 없을 때만 켜짐
// 넣은 뒤: 「N줄을 넣었습니다(이미 넣은 줄 M건)」 · 같은 파일을 다시 올려도 한 번만(고유 제약)
// 조회자: 파일 칸 · 넣기 비활성 + 「관리자만 할 수 있습니다」
import { useState, useTransition } from "react"
import {
  Alert,
  DataTable,
  EmptyState,
  ErrorSummary,
  FileField,
  FormPage,
  SectionHead,
  Stack,
  StatusBadge,
  Stepper,
  TextLink,
  type Column,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import {
  FILE_FIELDS,
  type FileField as Field,
} from "@/lib/data/connections-query"
import type { FilePreview } from "@/lib/ops/files"
import { previewFile, uploadFile } from "../../actions"
import type { FileConn } from "../file-conn"
import { FileGate, FileLoading } from "../file-gate"

const C = COPY.screens.connections
const U = C.uploadFlow
const MAX_BYTES = 900_000

type Head = FilePreview["head"][number] & { id: string }
type Line = FilePreview["sample"][number] & { id: string }
type Bad = FilePreview["errors"][number] & { id: string }
type Done = { rows: number; inserted: number; deduped: number }

const why = (b: { field: string; code: string }) =>
  U.why[`${b.field}:${b.code}`] ?? U.whyOther

export function UploadView({
  viewer,
  conn,
}: {
  viewer: boolean
  conn: FileConn | null | { error: true }
}) {
  if (conn === null || "error" in conn || !conn.file)
    return <FileGate conn={conn} title={U.title(C.detail.title)} />
  return <UploadForm viewer={viewer} conn={conn} />
}

function UploadForm({ viewer, conn }: { viewer: boolean; conn: FileConn }) {
  const fields = FILE_FIELDS[conn.kind]
  const base = `/connections/${conn.id}`
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<FilePreview | null>(null)
  const [sheet, setSheet] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const [reading, startRead] = useTransition()
  const [saving, startSave] = useTransition()

  const form = (f: File) => {
    const fd = new FormData()
    fd.set("accountId", conn.id)
    fd.set("file", f)
    return fd
  }
  const pick = (files: File[]) => {
    const f = files[0] ?? null
    setFile(f)
    setPreview(null)
    setSheet(null)
    setFailed(null)
    setDone(null)
    if (!f) return
    startRead(async () => {
      const r = await previewFile(form(f))
      if (r.ok) {
        setPreview(r.data)
        if (r.data.sheet) setSheet(U.sheet[r.data.sheet])
        return
      }
      const x = r as { sheet?: string }
      setSheet(x.sheet ? (U.sheet[x.sheet] ?? r.message) : r.message)
    })
  }
  const ready =
    file !== null &&
    preview !== null &&
    preview.sheet === null &&
    preview.errors.length === 0 &&
    done === null
  const submit = () =>
    startSave(async () => {
      if (!ready || !file) return
      const r = await uploadFile(form(file))
      if (r.ok) {
        setDone(r.data)
        setFailed(null)
        return
      }
      const x = r as {
        sheet?: string
        errors?: { field: string; code: string; row?: number }[]
        lines?: number[]
      }
      if (x.sheet) return setSheet(U.sheet[x.sheet] ?? r.message)
      if (x.errors?.length && preview)
        return setPreview({
          ...preview,
          errors: x.errors.map((e, i) => ({
            line: x.lines?.[i] ?? 0,
            field: e.field === "amountWon" ? "amount" : e.field,
            code: e.code,
          })),
        })
      setFailed(r.message)
    })

  const headCols: Column<Head>[] = [
    {
      id: "header",
      label: U.headCols.header,
      cell: (r) => r.header,
      isRowHeader: true,
    },
    {
      id: "target",
      label: U.headCols.target,
      cell: (r) => (r.field ? U.fields[r.field] : C.dash),
    },
    {
      id: "ok",
      label: U.headCols.ok,
      cell: (r) =>
        r.field ? (
          <StatusBadge tone="success">{U.headOk}</StatusBadge>
        ) : (
          <StatusBadge tone="warning">{U.headSkip}</StatusBadge>
        ),
      isNowrap: true,
    },
  ]
  const lineCols: Column<Line>[] = [
    {
      id: "line",
      label: U.line,
      cell: (r) => r.line,
      isNumeric: true,
      isRowHeader: true,
    },
    ...fields.map((k: Field): Column<Line> => ({
      id: k,
      label: U.fields[k],
      cell: (r) => r.cells[k] ?? "",
      ...(k === "day" ? { isNowrap: true } : {}),
      ...(k === "key" ? {} : k === "day" ? {} : { isNumeric: true }),
    })),
  ]
  const badCols: Column<Bad>[] = [
    {
      id: "line",
      label: U.badCols.line,
      cell: (r) => r.line,
      isNumeric: true,
      isRowHeader: true,
    },
    {
      id: "field",
      label: U.badCols.field,
      cell: (r) => U.fields[r.field] ?? r.field,
    },
    { id: "reason", label: U.badCols.reason, cell: (r) => why(r) },
  ]
  const step = (i: number): "done" | "now" | "error" | "todo" =>
    done
      ? i < 2
        ? "done"
        : "now"
      : i === 0
        ? file
          ? "done"
          : "now"
        : i === 1
          ? !file
            ? "todo"
            : sheet || (preview?.errors.length ?? 0) > 0
              ? "error"
              : "now"
          : "todo"

  const notice = viewer ? (
    <Alert
      tone="info"
      title={C.viewer.title}
      description={C.viewer.description(C.detail.viewerWhatFile)}
    />
  ) : done ? (
    <Alert
      tone="success"
      title={U.done(done.inserted, done.deduped)}
      description={U.doneHelp}
      live="status"
    />
  ) : failed ? (
    <Alert
      tone="danger"
      title={U.error}
      description={U.errorHelp}
      live="alert"
    />
  ) : undefined

  return (
    <form
      aria-label={U.title(conn.name)}
      method="post"
      onSubmit={(e) => {
        e.preventDefault()
        if (!viewer) submit()
      }}
    >
      <FormPage
        layout="one"
        width="wide"
        header={{ title: U.title(conn.name), description: U.description }}
        {...(viewer
          ? {}
          : {
              primaryAction: done
                ? { label: U.back, href: base }
                : {
                    label: U.submit,
                    onPress: submit,
                    isPending: saving,
                    ...(ready
                      ? {}
                      : {
                          isDisabled: true,
                          disabledReason: file
                            ? U.bad(preview?.errors.length ?? 0)
                            : U.noFile,
                        }),
                  },
            })}
        secondaryActions={done ? [] : [{ label: U.back, href: base }]}
        notice={notice}
      >
        <Stepper
          label={U.steps.label}
          steps={[U.steps.pick, U.steps.check, U.steps.done].map(
            (label, i) => ({
              id: String(i),
              label,
              state: step(i),
            }),
          )}
        />
        <FileField
          label={U.file}
          description={U.fileHelp(fields.map((k) => U.fields[k]).join(" · "))}
          accept=".csv,.xlsx"
          acceptLabel={U.acceptLabel}
          maxSize={MAX_BYTES}
          acceptsDrop
          isDisabled={viewer}
          isPending={reading}
          onFilesChange={pick}
          {...(sheet ? { isInvalid: true, errorMessage: sheet } : {})}
        />
        <span>
          <TextLink href={`/api/sample/${conn.kind}?format=csv`}>
            {U.sample}
          </TextLink>{" "}
          ·{" "}
          <TextLink href={`/api/sample/${conn.kind}?format=xlsx`}>
            {U.sampleXlsx}
          </TextLink>
        </span>
        {!preview ? (
          <EmptyState variant="line" title={reading ? U.reading : U.empty} />
        ) : (
          <>
            <SectionHead title={U.head} level={2} description={U.headHelp} />
            <DataTable
              label={U.head}
              variant="flush"
              columns={headCols}
              rows={preview.head.map((h, i) => ({ ...h, id: `${i}` }))}
              minWidth={480}
            />
            {preview.sheet ? null : (
              <>
                <SectionHead
                  title={U.preview}
                  level={2}
                  description={U.previewHelp(preview.total)}
                />
                <DataTable
                  label={U.preview}
                  variant="flush"
                  columns={lineCols}
                  rows={preview.sample.map((l) => ({ ...l, id: `${l.line}` }))}
                  minWidth={560}
                />
                {preview.errors.length > 0 ? (
                  <Stack gap="item">
                    <ErrorSummary
                      title={U.bad(preview.errors.length)}
                      items={preview.errors.slice(0, 20).map((b, i) => ({
                        key: `${b.line}-${b.field}-${i}`,
                        label: `${b.line}${U.line} ${U.fields[b.field] ?? b.field}`,
                        message: why(b),
                        href: "#bad-lines",
                      }))}
                    />
                    <DataTable
                      id="bad-lines"
                      label={U.badCols.line}
                      variant="flush"
                      columns={badCols}
                      rows={preview.errors.map((b, i) => ({
                        ...b,
                        id: `${b.line}-${b.field}-${i}`,
                      }))}
                      minWidth={480}
                    />
                    <small>
                      {U.badNote(
                        preview.total,
                        new Set(preview.errors.map((b) => b.line)).size,
                      )}
                    </small>
                  </Stack>
                ) : done ? null : (
                  <Alert
                    tone="info"
                    title={U.ready(preview.total)}
                    description={U.readyHelp}
                  />
                )}
              </>
            )}
          </>
        )}
      </FormPage>
    </form>
  )
}

/** 불러오는 중(loading.tsx) */
export function UploadLoading() {
  return <FileLoading title={C.detail.title} label={C.detail.loading} />
}
